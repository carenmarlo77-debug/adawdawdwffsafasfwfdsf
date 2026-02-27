'use strict';
const { bot, Markup } = require('../config');
const DB   = require('../db');
const { mention, fmt } = require('../utils');
const https = require('https');

// ─── КУРСЫ (кэш, обновляется каждые 15 часов) ────────────────────
let _rates = { TON: 0, USDT: 0, BTC: 0 };
let _lastFetch = 0;
const CACHE_TTL = 15 * 3600 * 1000;

function fetchRates() {
  return new Promise((resolve) => {
    const url = 'https://api.coingecko.com/api/v3/simple/price?ids=the-open-network,tether,bitcoin&vs_currencies=rub';
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => {
        try {
          const j = JSON.parse(data);
          _rates = {
            TON:  j['the-open-network']?.rub || _rates.TON,
            USDT: j['tether']?.rub            || _rates.USDT,
            BTC:  j['bitcoin']?.rub           || _rates.BTC,
          };
          _lastFetch = Date.now();
        } catch {}
        resolve(_rates);
      });
    }).on('error', () => resolve(_rates));
  });
}

async function getRates() {
  if (!_lastFetch || Date.now() - _lastFetch > CACHE_TTL) await fetchRates();
  return _rates;
}

// Запускаем сразу при старте
getRates().catch(() => {});

// ─── КРИПТО ФАЙЛ ─────────────────────────────────────────────────
const fs   = require('fs');
const path = require('path');
const CRYPTO_FILE = path.join(__dirname, '../data/crypto.json');

const _crypto = (() => {
  if (!fs.existsSync(CRYPTO_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(CRYPTO_FILE, 'utf8')); } catch { return {}; }
})();

function _saveCrypto() {
  fs.writeFileSync(CRYPTO_FILE, JSON.stringify(_crypto, null, 2));
}

function getCryptoWallet(userId) {
  const key = String(userId);
  if (!_crypto[key]) {
    _crypto[key] = { TON: 0, USDT: 0, BTC: 0 };
    _saveCrypto();
  }
  return _crypto[key];
}

function saveCryptoWallet(userId, wallet) {
  _crypto[String(userId)] = wallet;
  _saveCrypto();
}

// ─── НОРМАЛИЗАЦИЯ НАЗВАНИЯ КРИПТЫ ────────────────────────────────
function normalizeCrypto(input) {
  const s = input.toLowerCase().trim();
  if (['ton','тон','тонн','тоны','toncoin'].includes(s))      return 'TON';
  if (['usdt','юсдт','usdt','тезер','tether'].includes(s))    return 'USDT';
  if (['btc','bitcoin','биткоин','биткойн','битки','битка'].includes(s)) return 'BTC';
  return null;
}

const CRYPTO_EMOJI = { TON: '💎', USDT: '💵', BTC: '₿' };

// ─── МОЯ КРИПТА ──────────────────────────────────────────────────
bot.hears(/^\/?((моя\s+крипта)|(крипто[\s-]?кошелек)|(кошелек[\s-]?крипто))(@\w+)?$/i, async (ctx) => {
  const uid    = ctx.from.id;
  const rates  = await getRates();
  const wallet = getCryptoWallet(uid);

  let lines = '';
  for (const coin of ['TON','USDT','BTC']) {
    const amt   = wallet[coin] || 0;
    const total = amt * rates[coin];
    lines += `${CRYPTO_EMOJI[coin]} <b>${coin}</b> — ${amt} шт. — <b>${fmt(total)}₽</b>\n`;
  }

  await ctx.reply(
    `👛 ${mention(ctx.from)}, ваш крипто-кошелёк:\n\n` + lines,
    { parse_mode: 'HTML' }
  );
});

// ─── КУРС КРИПТЫ ─────────────────────────────────────────────────
bot.hears(/^\/?курс\s+(.+)$/i, async (ctx) => {
  const input = ctx.message.text.replace(/^\/?курс\s+/i, '').trim();
  const coin  = normalizeCrypto(input);
  if (!coin) return ctx.reply('❌ Укажи валюту: TON, USDT или BTC');

  const rates = await getRates();
  const rate  = rates[coin];

  await ctx.reply(
    `${CRYPTO_EMOJI[coin]} ${mention(ctx.from)}, актуальный курс <b>${coin}</b>:\n\n` +
    `<b>1 ${coin} = ${fmt(rate)}₽</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── КУПИТЬ КРИПТУ ───────────────────────────────────────────────
bot.hears(/^\/?купить\s+(\S+)\s+(\S+)$/i, async (ctx) => {
  const parts    = ctx.message.text.trim().split(/\s+/);
  const coinRaw  = parts[1];
  const amtRaw   = parts[2];
  const coin     = normalizeCrypto(coinRaw);

  if (!coin) return ctx.reply('❌ Неизвестная криптовалюта. Доступно: TON, USDT, BTC');

  const cleaned = amtRaw.toLowerCase()
    .replace('млн','000000').replace('тыс','000')
    .replace('к','000').replace('k','000');
  const amount = parseFloat(cleaned);

  if (!amount || isNaN(amount) || amount <= 0)
    return ctx.reply('❌ Укажи корректное количество.');

  const rates  = await getRates();
  const rate   = rates[coin];
  if (!rate || rate <= 0) return ctx.reply('❌ Не удалось получить курс. Попробуй позже.');

  const cost   = Math.ceil(amount * rate);
  const uid    = ctx.from.id;
  const bal    = DB.getBalance(uid);

  if (bal < cost)
    return ctx.reply(
      `❌ Недостаточно средств.\n` +
      `💵 Стоимость: <b>${fmt(cost)}₽</b>\n` +
      `💰 Твой баланс: <b>${fmt(bal)}₽</b>`,
      { parse_mode: 'HTML' }
    );

  DB.addBalance(uid, -cost);
  const wallet = getCryptoWallet(uid);
  wallet[coin] = (wallet[coin] || 0) + amount;
  saveCryptoWallet(uid, wallet);

  await ctx.reply(
    `✅ ${mention(ctx.from)}, вы успешно купили <b>${amount} ${coin}</b>!\n\n` +
    `💸 Потрачено: <b>${fmt(cost)}₽</b>\n` +
    `💰 Баланс: <b>${fmt(DB.getBalance(uid))}₽</b>\n` +
    `${CRYPTO_EMOJI[coin]} <b>${coin}</b> в кошельке: <b>${wallet[coin]}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── ПРОДАТЬ КРИПТУ ──────────────────────────────────────────────
bot.hears(/^\/?продать\s+(\S+)\s+(\S+)$/i, async (ctx) => {
  const parts   = ctx.message.text.trim().split(/\s+/);
  const coinRaw = parts[1];
  const amtRaw  = parts[2];
  const coin    = normalizeCrypto(coinRaw);

  if (!coin) return ctx.reply('❌ Неизвестная криптовалюта. Доступно: TON, USDT, BTC');

  const uid    = ctx.from.id;
  const wallet = getCryptoWallet(uid);
  let amount;

  if (['все','всё','all'].includes(amtRaw.toLowerCase())) {
    amount = wallet[coin] || 0;
  } else {
    amount = parseFloat(amtRaw);
  }

  if (!amount || isNaN(amount) || amount <= 0)
    return ctx.reply('❌ Укажи корректное количество.');
  if ((wallet[coin] || 0) < amount)
    return ctx.reply(`❌ У тебя только <b>${wallet[coin] || 0} ${coin}</b>.`, { parse_mode: 'HTML' });

  const rates  = await getRates();
  const rate   = rates[coin];
  if (!rate || rate <= 0) return ctx.reply('❌ Не удалось получить курс. Попробуй позже.');

  const earned = Math.floor(amount * rate);
  wallet[coin] -= amount;
  saveCryptoWallet(uid, wallet);
  DB.addBalance(uid, earned);

  await ctx.reply(
    `✅ ${mention(ctx.from)}, продано <b>${amount} ${coin}</b>!\n\n` +
    `💰 Получено: <b>+${fmt(earned)}₽</b>\n` +
    `💳 Баланс: <b>${fmt(DB.getBalance(uid))}₽</b>\n` +
    `${CRYPTO_EMOJI[coin]} Осталось: <b>${wallet[coin]}</b>`,
    { parse_mode: 'HTML' }
  );
});

module.exports = { getCryptoWallet };
