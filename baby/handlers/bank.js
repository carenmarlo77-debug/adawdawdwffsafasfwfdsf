'use strict';
const { bot, Markup } = require('../config');
const DB = require('../db');
const { mention, fmt } = require('../utils');

const MAX_BUSINESS_TAX = 10_000_000; // лимит налогов, после которого бизнес замораживается

// ─── БАЛАНС ──────────────────────────────────────────────────────
bot.hears(/^\/?(б|баланс)(@\w+)?$/i, async (ctx) => {
  if (!ctx.chat) return;
  const uid  = ctx.from.id;
  const bal  = DB.getBalance(uid);
  const bank = DB.getBankBalance(uid);

  let cryptoText = '';
  try {
    const { getCryptoWallet } = require('./crypto');
    const wallet    = getCryptoWallet(uid);
    const hasCrypto = ['TON','USDT','BTC'].some(c => (wallet[c] || 0) > 0);
    if (hasCrypto) {
      cryptoText = '\n\n👛 <b>Крипто-кошелёк:</b>\n' +
        ['TON','USDT','BTC']
          .filter(c => (wallet[c] || 0) > 0)
          .map(c => `  ${c}: <b>${wallet[c]}</b>`)
          .join('\n');
    }
  } catch {}

  await ctx.reply(
    `💳 <b>Кошелёк</b> — ${mention(ctx.from)}\n\n` +
    `💰 <b>Баланс:</b> ${fmt(bal)}₽\n` +
    `🏦 <b>В банке:</b> ${fmt(bank)}₽` +
    cryptoText,
    { parse_mode: 'HTML' }
  );
});

// ─── БАНК ПОЛОЖИТЬ ───────────────────────────────────────────────
bot.hears(/^\/?(банк\s+положить)(@\w+)?(\s+(.+))?$/i, async (ctx) => {
  const parts = ctx.message.text.trim().split(/\s+/);
  const raw   = parts[2];
  if (!raw) return ctx.reply('❌ Укажи сумму: банк положить 1000 или банк положить все');

  const uid = ctx.from.id;
  const bal = DB.getBalance(uid);
  let amount;

  if (['все','всё','all'].includes(raw.toLowerCase())) {
    amount = bal;
  } else {
    const cleaned = raw.toLowerCase()
      .replace('млн','000000').replace('тыс','000')
      .replace('к','000').replace('k','000');
    amount = parseInt(cleaned);
  }

  if (!amount || isNaN(amount) || amount <= 0)
    return ctx.reply('❌ Укажи корректную сумму.');
  if (amount > bal)
    return ctx.reply(
      `❌ Недостаточно средств.\n💰 Баланс: <b>${fmt(bal)}₽</b>`,
      { parse_mode: 'HTML' }
    );

  DB.depositBank(uid, amount);
  await ctx.reply(
    `🏦 <b>Пополнение банка</b>\n\n` +
    `💸 Внесено: <b>+${fmt(amount)}₽</b>\n` +
    `💰 Баланс: <b>${fmt(DB.getBalance(uid))}₽</b>\n` +
    `🏦 В банке: <b>${fmt(DB.getBankBalance(uid))}₽</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── БАНК СНЯТЬ ──────────────────────────────────────────────────
bot.hears(/^\/?(банк\s+снять)(@\w+)?(\s+(.+))?$/i, async (ctx) => {
  const parts = ctx.message.text.trim().split(/\s+/);
  const raw   = parts[2];
  if (!raw) return ctx.reply('❌ Укажи сумму: банк снять 1000 или банк снять все');

  const uid  = ctx.from.id;
  const bank = DB.getBankBalance(uid);
  let amount;

  if (['все','всё','all'].includes(raw.toLowerCase())) {
    amount = bank;
  } else {
    const cleaned = raw.toLowerCase()
      .replace('млн','000000').replace('тыс','000')
      .replace('к','000').replace('k','000');
    amount = parseInt(cleaned);
  }

  if (!amount || isNaN(amount) || amount <= 0)
    return ctx.reply('❌ Укажи корректную сумму.');
  if (amount > bank)
    return ctx.reply(
      `❌ В банке недостаточно средств.\n🏦 В банке: <b>${fmt(bank)}₽</b>`,
      { parse_mode: 'HTML' }
    );

  DB.withdrawBank(uid, amount);
  await ctx.reply(
    `🏦 <b>Снятие из банка</b>\n\n` +
    `💸 Снято: <b>${fmt(amount)}₽</b>\n` +
    `💰 Баланс: <b>${fmt(DB.getBalance(uid))}₽</b>\n` +
    `🏦 В банке: <b>${fmt(DB.getBankBalance(uid))}₽</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── РЕНДЕР БИЗНЕСА ──────────────────────────────────────────────
function buildBizText(ctx, biz) {
  const tax       = DB.getCurrentTax(biz);
  const taxFull   = tax >= MAX_BUSINESS_TAX;
  const profit    = taxFull ? 0 : DB.getAccumulatedProfit(biz);
  const income    = DB.getBusinessIncome(biz);
  const profitPH  = DB.getBusinessProfit(biz);
  const terrPrice = DB.upgradeTerritoryPrice(biz);
  const lvlPrice  = DB.upgradeLevelPrice(biz);

  return (
    `🏢 <b>Бизнес</b> — ${mention(ctx.from)}\n\n` +
    `🧱 Территория: <b>${biz.territory}</b>\n` +
    `🆙 Для следующего повышения: <b>${fmt(terrPrice)}₽</b>\n` +
    `🏢 Уровень бизнеса: <b>${biz.level}</b>\n` +
    `🆙 Для следующего повышения: <b>${fmt(lvlPrice)}₽</b>\n\n` +
    `💷 Доход: <b>${fmt(income)}₽/час</b>\n` +
    `💸 Налоги: <b>${fmt(tax)}₽ / ${fmt(MAX_BUSINESS_TAX)}₽</b>${taxFull ? ' ⛔ <b>ЗАМОРОЖЕНО</b>' : ''}\n` +
    `💰 Прибыль: <b>${fmt(profitPH)}₽/час</b>\n\n` +
    `📦 Накоплено: <b>${fmt(profit)}₽</b>` +
    (taxFull ? '\n\n⚠️ Оплати налоги чтобы возобновить прибыль!' : '')
  );
}

const bizKeyboard = () => Markup.inlineKeyboard([
  [
    Markup.button.callback('💰 Собрать прибыль',       'biz_collect'),
    Markup.button.callback('📃 Оплатить налоги',       'biz_tax'),
  ],
  [
    Markup.button.callback('⬆️ Увеличить территорию', 'biz_upg_terr'),
    Markup.button.callback('🏢 Увеличить бизнес',      'biz_upg_level'),
  ],
]);

async function sendBusiness(ctx) {
  const uid = ctx.from.id;
  const biz = DB.getBusiness(uid);
  if (!biz) {
    return ctx.reply(
      `🏢 У вас ещё нет своего личного бизнеса!\n\n` +
      `Создать бизнес: <code>построить бизнес</code>\n` +
      `💵 Стоимость: <b>50.000₽</b>`,
      { parse_mode: 'HTML' }
    );
  }
  await ctx.reply(buildBizText(ctx, biz), {
    parse_mode: 'HTML',
    ...bizKeyboard(),
  });
}

async function editBusiness(ctx, biz) {
  await ctx.editMessageText(buildBizText(ctx, biz), {
    parse_mode: 'HTML',
    ...bizKeyboard(),
  }).catch(() => {});
}

bot.hears(/^\/?(мой\s+бизнес)(@\w+)?$/i, sendBusiness);

// ─── ПОСТРОИТЬ БИЗНЕС ────────────────────────────────────────────
bot.hears(/^\/?(построить\s+бизнес)(@\w+)?$/i, async (ctx) => {
  const uid = ctx.from.id;
  if (DB.getBusiness(uid))
    return ctx.reply('❌ У тебя уже есть бизнес! Напиши: мой бизнес');

  const bal = DB.getBalance(uid);
  if (bal < 50000)
    return ctx.reply(
      `❌ Бизнес можно создать только за <b>50.000₽</b>!\n💰 Твой баланс: <b>${fmt(bal)}₽</b>`,
      { parse_mode: 'HTML' }
    );

  DB.createBusiness(uid);
  await ctx.reply(
    `🎉 <b>Бизнес открыт!</b>\n\n` +
    `💵 Потрачено: <b>50.000₽</b>\n` +
    `💰 Баланс: <b>${fmt(DB.getBalance(uid))}₽</b>\n\n` +
    `Напиши <code>мой бизнес</code> чтобы управлять им.`,
    { parse_mode: 'HTML' }
  );
});

// ─── ИНЛАЙН КНОПКИ ───────────────────────────────────────────────
bot.action('biz_collect', async (ctx) => {
  const uid = ctx.from.id;
  const biz = DB.getBusiness(uid);
  if (!biz) return ctx.answerCbQuery('❌ Нет бизнеса.', { show_alert: true }).catch(() => {});

  const taxFull = DB.getCurrentTax(biz) >= MAX_BUSINESS_TAX;
  if (taxFull)
    return ctx.answerCbQuery('⛔ Прибыль заморожена! Сначала оплати налоги.', { show_alert: true }).catch(() => {});

  const profit = DB.getAccumulatedProfit(biz);
  if (profit <= 0)
    return ctx.answerCbQuery('⏳ Прибыль ещё не накопилась.', { show_alert: true }).catch(() => {});

  biz.lastCollect = Date.now();
  DB.saveBusiness(uid, biz);
  DB.addBalance(uid, profit);

  await editBusiness(ctx, DB.getBusiness(uid));
  ctx.answerCbQuery(`✅ Собрано ${fmt(profit)}₽`).catch(() => {});
});

bot.action('biz_tax', async (ctx) => {
  const uid = ctx.from.id;
  const biz = DB.getBusiness(uid);
  if (!biz) return ctx.answerCbQuery('❌ Нет бизнеса.', { show_alert: true }).catch(() => {});

  const tax = DB.getCurrentTax(biz);
  if (tax <= 0) return ctx.answerCbQuery('✅ Налоги уже оплачены.').catch(() => {});

  const bal = DB.getBalance(uid);
  if (bal < tax)
    return ctx.answerCbQuery(`❌ Не хватает ${fmt(tax - bal)}₽`, { show_alert: true }).catch(() => {});

  DB.addBalance(uid, -tax);
  biz.taxStart    = Date.now();
  biz.lastCollect = Date.now();
  DB.saveBusiness(uid, biz);

  await editBusiness(ctx, DB.getBusiness(uid));
  ctx.answerCbQuery(`✅ Налоги оплачены: ${fmt(tax)}₽`).catch(() => {});
});

bot.action('biz_upg_terr', async (ctx) => {
  const uid = ctx.from.id;
  const biz = DB.getBusiness(uid);
  if (!biz) return ctx.answerCbQuery('❌ Нет бизнеса.', { show_alert: true }).catch(() => {});

  const price = DB.upgradeTerritoryPrice(biz);
  const bal   = DB.getBalance(uid);
  if (bal < price)
    return ctx.answerCbQuery(`❌ Нужно ${fmt(price)}₽, у тебя ${fmt(bal)}₽`, { show_alert: true }).catch(() => {});

  DB.addBalance(uid, -price);
  biz.territory++;
  DB.saveBusiness(uid, biz);

  await editBusiness(ctx, biz);
  ctx.answerCbQuery(`⬆️ Территория: ${biz.territory}`).catch(() => {});
});

bot.action('biz_upg_level', async (ctx) => {
  const uid = ctx.from.id;
  const biz = DB.getBusiness(uid);
  if (!biz) return ctx.answerCbQuery('❌ Нет бизнеса.', { show_alert: true }).catch(() => {});

  if (biz.level >= biz.territory)
    return ctx.answerCbQuery(
      `❌ Сначала улучши территорию! Терр: ${biz.territory}, Бизнес: ${biz.level}`,
      { show_alert: true }
    ).catch(() => {});

  const price = DB.upgradeLevelPrice(biz);
  const bal   = DB.getBalance(uid);
  if (bal < price)
    return ctx.answerCbQuery(`❌ Нужно ${fmt(price)}₽, у тебя ${fmt(bal)}₽`, { show_alert: true }).catch(() => {});

  DB.addBalance(uid, -price);
  biz.level++;
  DB.saveBusiness(uid, biz);

  await editBusiness(ctx, biz);
  ctx.answerCbQuery(`🏢 Бизнес: уровень ${biz.level}`).catch(() => {});
});

module.exports = {};
