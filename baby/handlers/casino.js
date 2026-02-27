'use strict';
const { bot } = require('../config');
const DB      = require('../db');
const { mention, fmt } = require('../utils');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// /казино [сумма] или /казино всё
bot.command('казино', async (ctx) => {
  const parts  = ctx.message.text.trim().split(/\s+/);
  const rawBet = parts[1];
  const bal    = DB.getBalance(ctx.from.id);

  if (!rawBet)
    return ctx.reply('❌ Укажи ставку: /казино 1000 или /казино всё');

  let bet;
  if (['всё','все','all'].includes(rawBet.toLowerCase())) {
    bet = bal;
  } else {
    const cleaned = rawBet.toLowerCase()
      .replace('млн','000000').replace('тыс','000')
      .replace('к','000').replace('k','000')
      .replace('m','000000').replace('.','');
    bet = parseInt(cleaned);
  }

  if (!bet || isNaN(bet) || bet <= 0)
    return ctx.reply('❌ Неверная ставка. Примеры: /казино 1000 | /казино 5к | /казино всё');
  if (bet < 10)
    return ctx.reply('❌ Минимальная ставка: 10₽');
  if (bet > bal)
    return ctx.reply(
      `❌ Недостаточно средств.\n💰 Баланс: <b>${fmt(bal)}₽</b>`,
      { parse_mode: 'HTML' }
    );

  DB.addBalance(ctx.from.id, -bet);

  const loadMsg = await ctx.reply('🎰 Крутим барабан...');
  await sleep(1500 + Math.floor(Math.random() * 1500));

  const roll = Math.random();
  let multiplier, resultLine;

  // Шансы: 40% проигрыш, 60% выигрыш разной степени
  if (roll < 0.40) {
    multiplier = 0;   resultLine = `💀 <b>Проигрыш!</b> Потерял(а) <b>${fmt(bet)}₽</b>`;
  } else if (roll < 0.64) {
    multiplier = 1.5; resultLine = `🎲 <b>x1.5</b> Выигрыш: <b>+${fmt(Math.floor(bet * 1.5))}₽</b>`;
  } else if (roll < 0.82) {
    multiplier = 2;   resultLine = `🎉 <b>x2</b> Выигрыш: <b>+${fmt(bet * 2)}₽</b>`;
  } else if (roll < 0.92) {
    multiplier = 3;   resultLine = `🔥 <b>x3</b> Выигрыш: <b>+${fmt(bet * 3)}₽</b>`;
  } else if (roll < 0.96) {
    multiplier = 5;   resultLine = `💎 <b>x5 ДЖЕКПОТ!</b> Выигрыш: <b>+${fmt(bet * 5)}₽</b>`;
  } else if (roll < 0.99) {
    multiplier = 10;  resultLine = `👑 <b>x10 МЕГА ДЖЕКПОТ!</b> Выигрыш: <b>+${fmt(bet * 10)}₽</b>`;
  } else {
    multiplier = 50;  resultLine = `🌟 <b>x50 ЛЕГЕНДА!</b> Выигрыш: <b>+${fmt(bet * 50)}₽</b>`;
  }

  const win    = Math.floor(bet * multiplier);
  const newBal = DB.addBalance(ctx.from.id, win);

  await ctx.telegram.editMessageText(
    ctx.chat.id, loadMsg.message_id, null,
    `🎰 <b>Казино</b>\n\n` +
    `👤 ${mention(ctx.from)}\n` +
    `💵 Ставка: <b>${fmt(bet)}₽</b>\n\n` +
    `${resultLine}\n\n` +
    `💰 Баланс: <b>${fmt(newBal)}₽</b>`,
    { parse_mode: 'HTML' }
  ).catch(() => ctx.reply(
    `🎰\n\n${resultLine}\n\n💰 Баланс: <b>${fmt(newBal)}₽</b>`,
    { parse_mode: 'HTML' }
  ));
});
