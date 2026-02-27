'use strict';
const { bot, Markup } = require('../config');
const DB              = require('../db');
const { mention, mentionId, esc, fmt } = require('../utils');
const { isAdmin, getEffectiveRank } = require('../ranks');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const BOT_OWNER_ID = 8493792041;

// ─── ОБЩИЙ СБОР ──────────────────────────────────────────────────
bot.command('сбор', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  if (!(await isAdmin(ctx, ctx.from.id)))
    return ctx.reply('🚫 Только для администраторов.', { parse_mode: 'HTML' });

  let members = [];
  try {
    const chat = DB.getChat(ctx.chat.id);
    const uids = Object.keys(chat.userStats || {});

    for (const uid of uids) {
      try {
        const m = await ctx.telegram.getChatMember(ctx.chat.id, parseInt(uid));
        if (['member','administrator','creator','restricted'].includes(m.status) && !m.user.is_bot) {
          members.push(m.user);
        }
      } catch {}
    }
  } catch (e) {
    return ctx.reply(`❌ Ошибка: ${e.message}`);
  }

  if (!members.length)
    return ctx.reply('❌ Нет участников в базе. Участники появляются после того как напишут хоть одно сообщение.');

  await ctx.reply(
    `📣 <b>ОБЩИЙ СБОР!</b>\n` +
    `👮 Инициатор: ${mention(ctx.from)}\n` +
    `👥 Отмечаю: <b>${members.length}</b> участников...`,
    { parse_mode: 'HTML' }
  );

  await sleep(1000);

  const chunkSize = 5;
  for (let i = 0; i < members.length; i += chunkSize) {
    const chunk = members.slice(i, i + chunkSize);
    const text  = chunk.map(u => mention(u)).join(' ');
    await ctx.reply(`👥 ${text}`, { parse_mode: 'HTML' }).catch(() => {});
    await sleep(500);
  }

  await ctx.reply(`✅ <b>Сбор завершён!</b> Отмечено: <b>${members.length}</b> чел.`, { parse_mode: 'HTML' });
});

// ─── ДАТЬ ДЕНЬГИ ──────────────────────────────────────────────────
bot.hears(/^\/?(дать)(@\w+)?(\s+(.+))?$/i, async (ctx) => {
  const text  = ctx.message.text.trim();
  const parts = text.replace(/^\//, '').split(/\s+/); // убираем слеш если есть
  const reply = ctx.message?.reply_to_message;
  let targetUser = null;
  let rawAmount  = null;

  // parts[0] = "дать", parts[1] = @user или сумма, parts[2] = сумма
  const arg1 = parts[1];
  const isUserMention = arg1?.startsWith('@') &&
    arg1.toLowerCase() !== `@${ctx.botInfo?.username?.toLowerCase()}`;

  if (reply?.from && !reply.from.is_bot) {
    targetUser = reply.from;
    rawAmount  = isUserMention ? parts[2] : parts[1];
  } else if (isUserMention) {
    rawAmount = parts[2];
    try {
      const m = await ctx.telegram.getChatMember(ctx.chat.id, arg1.replace('@', ''));
      targetUser = m.user;
    } catch {
      return ctx.reply('❌ Пользователь не найден.');
    }
  } else {
    return ctx.reply(
      '❌ Использование:\n/дать @user 1000\nили ответь на сообщение: /дать 1000'
    );
  }

  if (!targetUser) return ctx.reply('❌ Укажи получателя.');
  if (targetUser.id === ctx.from.id) return ctx.reply('❌ Нельзя давать деньги себе.');
  if (targetUser.is_bot) return ctx.reply('❌ Нельзя давать деньги ботам.');

  const cleaned = (rawAmount || '').toLowerCase()
    .replace('млн', '000000').replace('тыс', '000')
    .replace('к', '000').replace('k', '000')
    .replace('m', '000000').replace('.', '');
  const amount = parseInt(cleaned);

  if (!amount || isNaN(amount) || amount <= 0)
    return ctx.reply('❌ Укажи сумму: /дать @user 1000');
  if (amount < 10)
    return ctx.reply('❌ Минимальная сумма: 10₽');

  const senderBal = DB.getBalance(ctx.from.id);
  if (senderBal < amount) {
    
    return ctx.reply(
      `❌ Недостаточно средств.\n💰 Твой баланс: <b>${fmt(senderBal)}₽</b>`,
      { parse_mode: 'HTML' }
    );
  }

  
  DB.addBalance(ctx.from.id, -amount);
  const newBal = DB.addBalance(targetUser.id, amount);
  const myBal  = DB.getBalance(ctx.from.id);

  await ctx.reply(
    `💸 <b>Перевод!</b>\n\n` +
    `👤 От: ${mention(ctx.from)}\n` +
    `👤 Кому: ${mention(targetUser)}\n` +
    `💰 Сумма: <b>${fmt(amount)}₽</b>\n\n` +
    `💳 Твой баланс: <b>${fmt(myBal)}₽</b>`,
    { parse_mode: 'HTML' }
  );

  try {
    await ctx.telegram.sendMessage(
      targetUser.id,
      `💸 <b>Тебе перевели деньги!</b>\n\n` +
      `👤 От: ${mention(ctx.from)}\n` +
      `💰 Сумма: <b>+${fmt(amount)}₽</b>\n` +
      `💳 Твой баланс: <b>${fmt(newBal)}₽</b>`,
      { parse_mode: 'HTML' }
    );
  } catch {}
});

// ─── ПРОМОКОДЫ ────────────────────────────────────────────────────
const promoCodes = {};

bot.command('промо', async (ctx) => {
  if (ctx.chat.type !== 'private')
    return ctx.reply('⚙️ Управление промокодами — только в личных сообщениях.');
  if (ctx.from.id !== BOT_OWNER_ID)
    return ctx.reply('🚫 Нет доступа.');

  const parts = ctx.message.text.trim().split(/\s+/);
  if (parts.length < 4)
    return ctx.reply(
      '❌ Формат: /промо КОД АКТИВАЦИИ СУММА\n\n' +
      'Пример: /промо MARLOTEST 10 5000\n' +
      '(10 активаций, даёт 5000₽)'
    );

  const code   = parts[1].toUpperCase();
  const uses   = parseInt(parts[2]);
  const amount = parseInt(parts[3]);

  if (isNaN(uses)   || uses   <= 0) return ctx.reply('❌ Кол-во активаций должно быть больше 0.');
  if (isNaN(amount) || amount <= 0) return ctx.reply('❌ Сумма должна быть больше 0.');

  promoCodes[code] = { uses, usesLeft: uses, amount, usedBy: [] };

  await ctx.reply(
    `✅ <b>Промокод создан!</b>\n\n` +
    `🔑 Код: <code>${code}</code>\n` +
    `🔄 Активаций: <b>${uses}</b>\n` +
    `💰 Даёт: <b>${amount.toLocaleString('ru-RU')}₽</b>`,
    { parse_mode: 'HTML' }
  );
});

bot.command('промокоды', async (ctx) => {
  if (ctx.chat.type !== 'private') return;
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.reply('🚫 Нет доступа.');

  const keys = Object.keys(promoCodes);
  if (!keys.length) return ctx.reply('ℹ️ Промокодов нет. Создай: /промо КОД АКТИВАЦИИ СУММА');

  const lines = keys.map(code => {
    const p = promoCodes[code];
    return (
      `🔑 <code>${code}</code>\n` +
      `   💰 ${p.amount.toLocaleString('ru-RU')}₽ | ` +
      `🔄 ${p.usesLeft}/${p.uses} осталось`
    );
  });

  await ctx.reply(`📋 <b>Промокоды:</b>\n\n${lines.join('\n\n')}`, { parse_mode: 'HTML' });
});

bot.command('удалитьпромо', async (ctx) => {
  if (ctx.chat.type !== 'private') return;
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.reply('🚫 Нет доступа.');

  const code = ctx.message.text.trim().split(/\s+/)[1]?.toUpperCase();
  if (!code) return ctx.reply('❌ Укажи код: /удалитьпромо КОД');
  if (!promoCodes[code]) return ctx.reply(`❌ Промокод <code>${code}</code> не найден.`, { parse_mode: 'HTML' });

  delete promoCodes[code];
  await ctx.reply(`✅ Промокод <code>${code}</code> удалён.`, { parse_mode: 'HTML' });
});

bot.command('активировать', async (ctx) => {
  const code = ctx.message.text.trim().split(/\s+/)[1]?.toUpperCase();
  if (!code) return ctx.reply('❌ Укажи код: /активировать КОД');

  const promo = promoCodes[code];
  if (!promo)
    return ctx.reply('❌ Промокод не найден или уже не действует.', { parse_mode: 'HTML' });

  if (promo.usesLeft <= 0)
    return ctx.reply('❌ Промокод исчерпан.', { parse_mode: 'HTML' });

  if (promo.usedBy.includes(ctx.from.id))
    return ctx.reply('❌ Ты уже активировал(а) этот промокод.', { parse_mode: 'HTML' });

  promo.usesLeft--;
  promo.usedBy.push(ctx.from.id);

  const newBal = DB.getBalance(ctx.from.id) + promo.amount;
  DB.setBalance(ctx.from.id, newBal);

  await ctx.reply(
    `🎉 <b>Промокод активирован!</b>\n\n` +
    `🔑 Код: <code>${code}</code>\n` +
    `💰 Начислено: <b>+${promo.amount.toLocaleString('ru-RU')}₽</b>\n` +
    `💳 Твой баланс: <b>${newBal.toLocaleString('ru-RU')}₽</b>\n` +
    `🔄 Осталось активаций: <b>${promo.usesLeft}</b>`,
    { parse_mode: 'HTML' }
  );

  try {
    await ctx.telegram.sendMessage(
      BOT_OWNER_ID,
      `📊 Промокод <code>${code}</code> активирован!\n` +
      `👤 Пользователь: ${mention(ctx.from)}\n` +
      `🔄 Осталось: ${promo.usesLeft}/${promo.uses}`,
      { parse_mode: 'HTML' }
    );
  } catch {}
});

module.exports = { promoCodes };
