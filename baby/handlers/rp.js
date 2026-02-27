'use strict';
const { bot } = require('../config');
const { mention, getTarget } = require('../utils');

const rpAction = (verb, emoji) => async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  const from   = mention(ctx.from);

  if (!target || target.id === ctx.from.id) {
    return ctx.reply(`${emoji} ${from} ${verb} сам(а) себя... 🤡`, { parse_mode: 'HTML' });
  }

  const to = mention(target);
  await ctx.reply(`${emoji} ${from} ${verb} ${to}`, { parse_mode: 'HTML' });
};

// РП команды
bot.command('выебать',  rpAction('выебал(а)',     '🍆'));
bot.command('трахнуть', rpAction('трахнул(а)',     '💦'));
bot.command('отсосать', rpAction('отсосал(а) у',  '👅'));
bot.command('полизать', rpAction('полизал(а)',     '👅'));
bot.command('шлёпнуть', rpAction('шлёпнул(а)',    '👋'));
bot.command('поцеловать', rpAction('поцеловал(а)', '💋'));
bot.command('обнять',   rpAction('обнял(а)',       '🤗'));
bot.command('ударить',  rpAction('ударил(а)',      '👊'));
bot.command('укусить',  rpAction('укусил(а)',      '🦷'));
bot.command('погладить', rpAction('погладил(а)',   '🖐'));

// Русские триггеры
const { bot: b } = require('../config');
b.hears(/^выебать\s+(.+)/i, async (ctx) => {
  ctx.message.text = `/выебать ${ctx.match[1]}`;
  ctx.message.entities = [{ type: 'bot_command', offset: 0, length: 8 }];
  const target = await getTarget(ctx);
  const from   = mention(ctx.from);
  if (!target || target.id === ctx.from.id) return ctx.reply(`🍆 ${from} выебал(а) сам(а) себя... 🤡`, { parse_mode: 'HTML' });
  await ctx.reply(`🍆 ${from} выебал(а) ${mention(target)}`, { parse_mode: 'HTML' });
});
