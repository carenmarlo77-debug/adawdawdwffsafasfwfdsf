'use strict';
const { bot }    = require('../config');
const DB         = require('../db');
const { mention, esc } = require('../utils');
const { isAdmin }      = require('../ranks');

const spamMap     = {};
const pendingEdit = {};

const ruCmd = {
  'бан':'ban','разбан':'unban','кик':'kick','мут':'mute','размут':'unmute',
  'дать':'дать','варн':'warn','снять варн':'unwarn','варны':'warns',
  'дать админку':'addadmin','убрать админку':'rmadmin','список ботадминов':'botadmins',
  'заблокировать чат':'lock','разблокировать чат':'unlock',
  'медленный режим':'slowmode','антиссылки':'antilinks','капча':'captcha',
  'профиль':'profile','мой профиль':'profile','кто я':'profile',
  'репутация':'rep','топ':'top','заметки':'notes','правила':'rules',
  'статистика':'chatinfo','моя статистика':'mystats','мой статус':'mystats',
  'кто админ':'whoadmin','администраторы':'whoadmin','инфо':'info',
  'удалить':'del','очистить':'purge','закрепить':'pin','открепить':'unpin',
  'помощь':'help','команды':'help','настройки':'settings','настройки чата':'settings',
  'сохранить заметку':'save','добавить в блэклист':'addblacklist','убрать из блэклиста':'rmblacklist',
  'создать опрос':'poll','напоминание':'remind','мой ид':'id','мой id':'id',
  'повысить':'promote','понизить':'demote','ник':'nickname','никнейм':'nickname',
  'баланс':'б','казино':'казино',
};

// Счётчик сообщений
bot.use(async (ctx, next) => {
  if (ctx.chat && ctx.from && ctx.message) {
    const chatId = ctx.chat.id;
    const uid    = ctx.from.id;
    const chat   = DB.getChat(chatId);
    chat.stats.messages++;
    if (!chat.userStats[uid])
      chat.userStats[uid] = { messages: 0, warns: 0, rep: 0, firstName: '', username: '' };
    chat.userStats[uid].messages++;
    chat.userStats[uid].firstName = ctx.from.first_name || '';
    chat.userStats[uid].username  = ctx.from.username   || '';
    DB.saveChat(chatId, chat);
  }
  return next();
});

// Русские команды
bot.use(async (ctx, next) => {
  if (!ctx.message?.text) return next();
  const original  = ctx.message.text;
  const firstLine = original.split('\n')[0];
  const lower     = firstLine.toLowerCase().trim();
  const sorted    = Object.keys(ruCmd).sort((a, b) => b.length - a.length);
  for (const ru of sorted) {
    if (lower === ru || lower.startsWith(ru + ' ')) {
      const rest = original.slice(ru.length).trim();
      ctx.message.text = `/${ruCmd[ru]}${rest ? ' ' + rest : ''}`;
      ctx.message.entities = [{ type: 'bot_command', offset: 0, length: ruCmd[ru].length + 1 }];
      break;
    }
  }
  return next();
});

// Антиспам/флуд
bot.use(async (ctx, next) => {
  if (!ctx.message || !ctx.chat || ctx.chat.type === 'private') return next();
  const chatId = ctx.chat.id;
  const uid    = ctx.from.id;
  if (await isAdmin(ctx, uid)) return next();
  const now = Date.now();
  if (!spamMap[chatId]) spamMap[chatId] = {};
  spamMap[chatId][uid] = (spamMap[chatId][uid] || []).filter(t => now - t < 4000);
  spamMap[chatId][uid].push(now);
  if (spamMap[chatId][uid].length >= 6) {
    spamMap[chatId][uid] = [];
    const chat = DB.getChat(chatId);
    try {
      await ctx.deleteMessage();
      await ctx.telegram.restrictChatMember(chatId, uid, {
        permissions: { can_send_messages: false },
        until_date: Math.floor(now / 1000) + 120,
      });
      await ctx.reply(`⚡ ${mention(ctx.from, chat)} замучен на 2 мин за флуд.`, { parse_mode: 'HTML' });
    } catch {}
    return;
  }
  return next();
});

// Антиссылки
bot.use(async (ctx, next) => {
  if (!ctx.message?.text || !ctx.chat || ctx.chat.type === 'private') return next();
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.settings.antiLinks || await isAdmin(ctx, ctx.from.id)) return next();
  if (/(https?:\/\/|t\.me\/|@\w{5,})/i.test(ctx.message.text)) {
    try {
      await ctx.deleteMessage();
      await ctx.reply(`🔗 ${mention(ctx.from, chat)}, ссылки запрещены!`, { parse_mode: 'HTML' });
    } catch {}
    return;
  }
  return next();
});

// Блэклист
bot.use(async (ctx, next) => {
  if (!ctx.message?.text || !ctx.chat || ctx.chat.type === 'private') return next();
  const chat  = DB.getChat(ctx.chat.id);
  if (!chat.blacklist.length || await isAdmin(ctx, ctx.from.id)) return next();
  const lower = ctx.message.text.toLowerCase();
  for (const w of chat.blacklist) {
    if (lower.includes(w)) {
      try {
        await ctx.deleteMessage();
        await ctx.reply(`🚫 ${mention(ctx.from, chat)}, сообщение удалено — запрещённое слово.`, { parse_mode: 'HTML' });
      } catch {}
      return;
    }
  }
  return next();
});

// Фильтры
bot.use(async (ctx, next) => {
  if (!ctx.message?.text || !ctx.chat || ctx.chat.type === 'private') return next();
  const chat  = DB.getChat(ctx.chat.id);
  const lower = ctx.message.text.toLowerCase();
  for (const [trigger, response] of Object.entries(chat.filters)) {
    if (lower.includes(trigger)) {
      await ctx.reply(response, { parse_mode: 'HTML' }).catch(() => {});
      break;
    }
  }
 return next();
});

// Ожидание ввода (setbio и т.д.)
bot.use(async (ctx, next) => {
  if (!ctx.message?.text || !ctx.from) return next();
  const uid = ctx.from.id;
  if (!pendingEdit[uid]) return next();
  const text = ctx.message.text.trim();
  if (text.startsWith('/cancel') || text === 'отмена') {
    delete pendingEdit[uid];
    await ctx.reply('❌ Отменено.').catch(() => {});
    return;
  }
  const { field } = pendingEdit[uid];
  delete pendingEdit[uid];
  const DB2 = require('../db');
  DB2.setProfile(uid, { [field]: esc(text.slice(0, 200)) });
  await ctx.reply(`✅ ${field === 'bio' ? 'Описание' : 'Поле'} обновлено!`).catch(() => {});
  return;
});

module.exports = { spamMap, pendingEdit };
