'use strict';

const { Telegraf, Markup } = require('telegraf');
const { TelegramClient }   = require('telegram');
const { StringSession }    = require('telegram/sessions');
const input                = require('input');
const DB                   = require('./db');

const BOT_TOKEN   = '8443408022:AAFOr4DeE7iECfeleD33nUK9xNf3JAe2Pgw';
const BOT_NAME    = 'marjehelper';
const API_ID      = 37680552;
const API_HASH    = '3309c230cd72e804431bd3d525027b16';
const SESSION_STR = '1AQAOMTQ5LjE1NC4xNzUuNTUBuwWs9Wq3ehcxHA6BYumBEoJLTy/qA5COjtKdYDJuXY/JK2oTSSRig74PgC5hfgkYG1KOupG1qPMlGdTP7DX2tRrWgJfnbAFnEN20CQhtNCrLKFQ7mZJy5OTGFjtRVq4dSxu2dw2pNkmI15asO2zLwkg+49+VGhX8KzXqoWovKWs0ScudJNgXMUHJNCiUGJ9V+d+kVb8x3wDsICol4Eel8rf4B8wvq7hOZiN4fhk/6WRYfbLDKepMab+8Qk+0OisKwkCspMr0voBHfkod7n//vPjyn37meXTCygdod+M4JA2l86tdv9t1LZhG950AAIifPXs9X7KMQgjRa9LNEIjEQpg=';

const bot = new Telegraf(BOT_TOKEN);

const tgClient = new TelegramClient(
  new StringSession(SESSION_STR),
  API_ID, API_HASH,
  { connectionRetries: 5 }
);

let clientReady = false;
(async () => {
  try {
    await tgClient.start({
      phoneNumber: async () => await input.text('Номер телефона: '),
      password:    async () => await input.text('2FA пароль: '),
      phoneCode:   async () => await input.text('Код из Telegram: '),
      onError:     (err)   => console.error('MTProto:', err),
    });
    clientReady = true;
    console.log('✅ MTProto клиент подключён');
    console.log(tgClient.session.save());
  } catch (e) {
    console.error('❌ MTProto не подключён:', e.message);
  }
})();

const resolveUsername = async (username) => {
  if (!clientReady) return null;
  try {
    username = username.replace(/^@/, '');
    const result = await tgClient.invoke(
      new (require('telegram/tl').Api.contacts.ResolveUsername)({ username })
    );
    if (result.users && result.users.length > 0) return result.users[0];
    return null;
  } catch { return null; }
};

// ════════════════════════════════════════════════
//  РАНГИ
//  0 = нет ранга
//  1 = Младший модератор
//  2 = Старший модератор
//  3 = Младший админ
//  4 = Главный админ
//  5 = Владелец
// ════════════════════════════════════════════════
const RANK_NAMES = {
  0: null,
  1: 'Младший модератор',
  2: 'Старший модератор',
  3: 'Младший админ',
  4: 'Главный админ',
  5: 'Владелец',
};

const RANK_EMOJI = {
  0: '',
  1: '🔵',
  2: '🟢',
  3: '🟡',
  4: '🟠',
  5: '👑',
};

const RANK_PERMS = {
  0: [],
  1: ['warn'],
  2: ['warn', 'mute', 'kick', 'unmute'],
  3: ['warn', 'mute', 'kick', 'unmute', 'ban', 'unban', 'unwarn', 'warns', 'del', 'purge', 'pin', 'unpin'],
  4: ['warn', 'mute', 'kick', 'unmute', 'ban', 'unban', 'unwarn', 'warns', 'del', 'purge', 'pin', 'unpin',
      'addadmin', 'rmadmin', 'nickname', 'promote', 'demote'],
  5: ['warn', 'mute', 'kick', 'unmute', 'ban', 'unban', 'unwarn', 'warns', 'del', 'purge', 'pin', 'unpin',
      'addadmin', 'rmadmin', 'nickname', 'promote', 'demote',
      'settings', 'setwelcome', 'setgoodbye', 'setrules', 'lock', 'unlock',
      'slowmode', 'antilinks', 'captcha'],
};

// ════════════════════════════════════════════════
//  УТИЛИТЫ
// ════════════════════════════════════════════════
const esc = (s) =>
  String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

const getNickname = (chat, userId) =>
  (chat.nicknames && chat.nicknames[String(userId)]) || null;

const mention = (u, chat = null) => {
  const nick        = chat ? getNickname(chat, u.id) : null;
  const displayName = nick || esc([u.first_name, u.last_name].filter(Boolean).join(' '));
  return `<a href="tg://user?id=${u.id}">${displayName}</a>`;
};

const mentionId = (id, name, chat = null) => {
  const nick = chat ? getNickname(chat, id) : null;
  return `<a href="tg://user?id=${id}">${nick || esc(name)}</a>`;
};

const fmtTime = (sec) => {
  if (!sec || sec <= 0) return '0с';
  let s = sec;
  const parts = [];
  const y  = Math.floor(s/31536000); if(y)  {parts.push(`${y}г`);    s%=31536000;}
  const mo = Math.floor(s/2592000);  if(mo) {parts.push(`${mo}мес`); s%=2592000;}
  const w  = Math.floor(s/604800);   if(w)  {parts.push(`${w}нед`);  s%=604800;}
  const d  = Math.floor(s/86400);    if(d)  {parts.push(`${d}д`);    s%=86400;}
  const h  = Math.floor(s/3600);     if(h)  {parts.push(`${h}ч`);    s%=3600;}
  const m  = Math.floor(s/60);       if(m)  {parts.push(`${m}м`);    s%=60;}
  if(s) parts.push(`${s}с`);
  return parts.join(' ');
};

// ════════════════════════════════════════════════
//  ПАРСЕР ВРЕМЕНИ
// ════════════════════════════════════════════════
const TIME_UNITS = [
  { rx: /(\d+)\s*(?:лет|год(?:а|у|ом|е)?|г(?:\b|$))/i,                        mul: 31536000 },
  { rx: /(\d+)\s*(?:месяц(?:а|ев|е)?|мес(?:\b|$))/i,                          mul: 2592000  },
  { rx: /(\d+)\s*(?:недел(?:ю|и|е|ь)?|нед(?:\b|$))/i,                         mul: 604800   },
  { rx: /(\d+)\s*(?:дн(?:ей|я|и|е)?|день|сутки?|д(?:\b|$))/i,                 mul: 86400    },
  { rx: /(\d+)\s*(?:час(?:а|ов|е)?|ч(?:\b|$))/i,                              mul: 3600     },
  { rx: /(\d+)\s*(?:минут(?:а|ы|е)?|мин(?:\b|$)|m(?:in(?:utes?)?)?)(?!\w)/i,  mul: 60       },
  { rx: /(\d+)\s*(?:секунд(?:а|ы|е)?|сек(?:\b|$)|s(?:ec(?:onds?)?)?)(?!\w)/i, mul: 1        },
];

const parseDurFromString = (str) => {
  if (!str) return 0;
  let total = 0, work = str.toLowerCase();
  for (const { rx, mul } of TIME_UNITS) {
    const m = work.match(rx);
    if (m) { total += parseInt(m[1]) * mul; work = work.replace(m[0], ''); }
  }
  if (total === 0) {
    const bare = str.trim().match(/^(\d+)$/);
    if (bare) return parseInt(bare[1]);
  }
  return total;
};

const extractDurAndReason = (argsText) => {
  if (!argsText) return { duration: 0, reason: 'Не указана' };
  const lines    = argsText.split('\n');
  const timeLine = lines[0].trim();
  const reason   = lines.slice(1).join('\n').trim() || 'Не указана';
  return { duration: parseDurFromString(timeLine), reason };
};

const safeEdit = (ctx, text, extra) =>
  ctx.editMessageText(text, extra).catch(() => ctx.reply(text, extra));

// ════════════════════════════════════════════════
//  СИСТЕМА РАНГОВ — ХЕЛПЕРЫ
// ════════════════════════════════════════════════
const getUserRank = (chat, userId) =>
  (chat.ranks && chat.ranks[String(userId)]) || 0;

const setUserRank = (chat, userId, rank) => {
  if (!chat.ranks) chat.ranks = {};
  if (rank === 0) delete chat.ranks[String(userId)];
  else chat.ranks[String(userId)] = rank;
};

const isTgCreator = async (ctx, userId) => {
  try {
    const m = await ctx.telegram.getChatMember(ctx.chat.id, userId);
    return m.status === 'creator';
  } catch { return false; }
};

// Эффективный ранг: Tg creator = 5, остальные Tg-admin = только если выдан ранг вручную
const getEffectiveRank = async (ctx, userId, chatId) => {
  const chat = DB.getChat(chatId);
  try {
    const m = await ctx.telegram.getChatMember(chatId, userId);
    if (m.status === 'creator') return 5;
    if (m.status === 'administrator') return getUserRank(chat, userId);
  } catch {}
  return getUserRank(chat, userId);
};

const hasPermission = async (ctx, userId, perm) => {
  const chatId = ctx.chat?.id;
  if (!chatId) return false;
  const rank = await getEffectiveRank(ctx, userId, chatId);
  return RANK_PERMS[rank]?.includes(perm) || false;
};

const guardPerm = (perm) => async (ctx, next) => {
  if (!ctx.from || !ctx.chat) return;
  if (ctx.chat.type === 'private') return next();
  if (!(await hasPermission(ctx, ctx.from.id, perm))) {
    const rank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    const rankName = RANK_NAMES[rank] || 'нет ранга';
    return ctx.reply(
      `🚫 <b>Недостаточно прав.</b>\nТвой ранг: <b>${rankName || 'нет'}</b>`,
      { parse_mode: 'HTML' }
    ).catch(() => {});
  }
  return next();
};

const guardOwner = async (ctx, next) => {
  if (!ctx.from || !ctx.chat) return;
  if (ctx.chat.type === 'private') return next();
  const rank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (rank < 5)
    return ctx.reply('🚫 <b>Только для Владельца чата.</b>', { parse_mode: 'HTML' }).catch(() => {});
  return next();
};

const isAdmin = async (ctx, userId) => {
  const chatId = ctx.chat?.id;
  if (!chatId) return false;
  return (await getEffectiveRank(ctx, userId, chatId)) >= 1;
};

const guardAdmin = async (ctx, next) => {
  if (!ctx.from || !ctx.chat) return;
  if (ctx.chat.type === 'private') return next();
  if (!(await isAdmin(ctx, ctx.from.id)))
    return ctx.reply('🚫 <b>Нет доступа.</b>', { parse_mode: 'HTML' }).catch(() => {});
  return next();
};

const guardAdminCb = async (ctx) => {
  if (!(await isAdmin(ctx, ctx.from.id))) {
    await ctx.answerCbQuery('🚫 Только для администраторов!', { show_alert: true });
    return false;
  }
  return true;
};

const ownerStgGuard = async (ctx) => {
  const chatId = parseInt(ctx.match[1]);
  const rank   = await getEffectiveRank(ctx, ctx.from.id, chatId);
  if (rank < 5) {
    await ctx.answerCbQuery('🚫 Только для Владельца!', { show_alert: true });
    return false;
  }
  return true;
};

// ════════════════════════════════════════════════
//  ПОИСК ЦЕЛИ
// ════════════════════════════════════════════════
const getTarget = async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (reply?.from && !reply.from.is_bot) return reply.from;

  const text  = ctx.message?.text || '';
  const first = text.split('\n')[0];
  const parts = first.trim().split(/\s+/);
  const raw   = parts[1];
  if (!raw) return null;

  const cleaned = raw.replace(/^@/, '');
  const numId   = parseInt(cleaned);

  if (!isNaN(numId) && String(numId) === cleaned) {
    try { const m = await ctx.telegram.getChatMember(ctx.chat.id, numId); return m.user; } catch {}
    return { id: numId, first_name: `ID:${numId}`, username: null };
  }

  try { const m = await ctx.telegram.getChatMember(ctx.chat.id, cleaned); return m.user; } catch {}

  if (clientReady) {
    const resolved = await resolveUsername(cleaned);
    if (resolved) return {
      id:         resolved.id.toJSNumber ? resolved.id.toJSNumber() : Number(resolved.id),
      first_name: resolved.firstName || cleaned,
      last_name:  resolved.lastName  || '',
      username:   resolved.username  || cleaned,
    };
  }
  return null;
};

const getArgsAfterTarget = (ctx) => {
  const text       = ctx.message?.text || '';
  const lines      = text.split('\n');
  const firstParts = lines[0].trim().split(/\s+/);
  const hasReply   = !!ctx.message?.reply_to_message?.from;
  const firstRest  = hasReply ? firstParts.slice(1).join(' ') : firstParts.slice(2).join(' ');
  const rest       = lines.slice(1).join('\n');
  return [firstRest, rest].filter(Boolean).join('\n').trim();
};

// ════════════════════════════════════════════════
//  АНТИСПАМ
// ════════════════════════════════════════════════
const spamMap     = {};
const pendingEdit = {};

const btnGuard = async (ctx, key, type = 'once', sec = 0) => {
  const uid     = ctx.from.id;
  const chatId  = ctx.chat?.id || 'private';
  const fullKey = `btn_${chatId}_${uid}_${key}`;
  if (type === 'once') {
    if (spamMap[fullKey]) {
      await ctx.answerCbQuery('⚠️ Ты уже нажал(а) эту кнопку!', { show_alert: true });
      return false;
    }
    spamMap[fullKey] = Date.now();
    return true;
  }
  if (type === 'cooldown') {
    const last = spamMap[fullKey] || 0;
    const left = sec - Math.floor((Date.now() - last) / 1000);
    if (last && left > 0) {
      await ctx.answerCbQuery(`⏱ Подожди ещё ${fmtTime(left)}`, { show_alert: true });
      return false;
    }
    spamMap[fullKey] = Date.now();
    return true;
  }
  return true;
};

// ════════════════════════════════════════════════
//  РУССКИЕ КОМАНДЫ
// ════════════════════════════════════════════════
const ruCmd = {
  'бан':                  'ban',
  'разбан':               'unban',
  'кик':                  'kick',
  'мут':                  'mute',
  'размут':               'unmute',
  'варн':                 'warn',
  'снять варн':           'unwarn',
  'варны':                'warns',
  'дать админку':         'addadmin',
  'убрать админку':       'rmadmin',
  'список ботадминов':    'botadmins',
  'заблокировать чат':    'lock',
  'разблокировать чат':   'unlock',
  'медленный режим':      'slowmode',
  'антиссылки':           'antilinks',
  'капча':                'captcha',
  'профиль':              'profile',
  'мой профиль':          'profile',
  'кто я':                'profile',
  'репутация':            'rep',
  'топ':                  'top',
  'заметки':              'notes',
  'правила':              'rules',
  'статистика':           'chatinfo',
  'моя статистика':       'mystats',
  'мой статус':           'mystats',
  'кто админ':            'whoadmin',
  'администраторы':       'whoadmin',
  'инфо':                 'info',
  'удалить':              'del',
  'очистить':             'purge',
  'закрепить':            'pin',
  'открепить':            'unpin',
  'помощь':               'help',
  'команды':              'help',
  'настройки':            'settings',
  'настройки чата':       'settings',
  'сохранить заметку':    'save',
  'добавить в блэклист':  'addblacklist',
  'убрать из блэклиста':  'rmblacklist',
  'создать опрос':        'poll',
  'напоминание':          'remind',
  'мой ид':               'id',
  'мой id':               'id',
  'повысить':             'promote',
  'понизить':             'demote',
  'ник':                  'nickname',
  'никнейм':              'nickname',
};

// ════════════════════════════════════════════════
//  МИДЛВАРЫ
// ════════════════════════════════════════════════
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
  DB.setProfile(uid, { [field]: esc(text.slice(0, 200)) });
  const labels = { bio: 'Описание' };
  await ctx.reply(`✅ ${labels[field] || 'Поле'} обновлено!`).catch(() => {});
  return;
});

// ════════════════════════════════════════════════
//  ПРОФИЛЬ — renderProfile (ранг + никнейм в имени, без дубля)
// ════════════════════════════════════════════════
const renderProfile = async (ctx, userId, chatId) => {
  const chat    = DB.getChat(chatId);
  const profile = DB.getProfile(userId);
  const u       = chat.userStats[String(userId)];
  const nick    = getNickname(chat, userId);

  // Имя: если есть никнейм — показываем никнейм, иначе имя из tg
  const displayName = nick
    || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${userId}`));

  const rank     = await getEffectiveRank(ctx, userId, chatId);
  const rankLine = rank > 0
    ? `\n${RANK_EMOJI[rank]} <b>Ранг:</b> ${RANK_NAMES[rank]}`
    : '';

  const warns   = chat.warns?.[String(userId)] || 0;
  const warnMax = chat.settings.warnMax || 3;
  const rep     = chat.reputation?.[String(userId)] || 0;
  const msgs    = u?.messages || 0;

  // Никнейм НЕ дублируется отдельной строкой — он уже в имени
  let text =
    `👤 <b>Профиль</b>\n\n` +
    `📛 <b>Имя:</b> <a href="tg://user?id=${userId}">${esc(displayName)}</a>${rankLine}\n`;

  if (profile.bio) text += `📝 <b>О себе:</b> ${profile.bio}\n`;

  text +=
    `💬 <b>Сообщений:</b> ${msgs}\n` +
    `⭐ <b>Репутация:</b> ${rep}\n` +
    `⚠️ <b>Варны:</b> ${warns}/${warnMax}`;

  await ctx.reply(text, { parse_mode: 'HTML' });
};

bot.command('profile', async (ctx) => {
  if (!ctx.chat) return;
  const target = await getTarget(ctx) || ctx.from;
  await renderProfile(ctx, target.id, ctx.chat.id);
});

bot.command('mystats', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  await renderProfile(ctx, ctx.from.id, ctx.chat.id);
});

// ════════════════════════════════════════════════
//  SETBIO
// ════════════════════════════════════════════════
bot.command('setbio', async (ctx) => {
  const val = ctx.message.text.replace('/setbio', '').trim();
  if (!val) {
    pendingEdit[ctx.from.id] = { field: 'bio' };
    return ctx.reply('✏️ Введи описание профиля (или /cancel):');
  }
  DB.setProfile(ctx.from.id, { bio: esc(val.slice(0, 200)) });
  await ctx.reply('✅ Описание обновлено!');
});

bot.command('setlink', async (ctx) => {
  const val = ctx.message.text.replace('/setlink', '').trim();
  if (!val) return ctx.reply('❌ Укажи ссылку: /setlink https://...');
  DB.setProfile(ctx.from.id, { link: esc(val.slice(0, 100)) });
  await ctx.reply('✅ Ссылка обновлена!');
});

// ════════════════════════════════════════════════
//  +НИК / /nickname
// ════════════════════════════════════════════════
bot.hears(/^\+ник\s+(.+)/i, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const args = ctx.message.text.replace(/^\+ник\s+/i, '').trim().split(/\s+/);
  let targetUser = ctx.message.reply_to_message?.from || null;
  let nickValue;

  if (!targetUser && args[0]?.startsWith('@')) {
    const resolved = await resolveUsername(args[0]);
    if (resolved) targetUser = {
      id: resolved.id.toJSNumber ? resolved.id.toJSNumber() : Number(resolved.id),
      first_name: resolved.firstName || args[0],
      username: resolved.username || args[0],
    };
    nickValue = args.slice(1).join(' ').trim();
  } else if (targetUser) {
    nickValue = args.join(' ').trim();
  } else {
    targetUser = ctx.from;
    nickValue  = args.join(' ').trim();
  }

  if (!nickValue) return ctx.reply('❌ Укажи никнейм. Пример: +ник чурка');

  const chat   = DB.getChat(ctx.chat.id);
  const isSelf = targetUser.id === ctx.from.id;

  if (!isSelf) {
    const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    if (myRank < 4)
      return ctx.reply('🚫 Ставить ник другим — только <b>Главный админ</b> и выше.', { parse_mode: 'HTML' });
  }

  if (!chat.nicknames) chat.nicknames = {};

  if (['убрать','удалить'].includes(nickValue.toLowerCase())) {
    delete chat.nicknames[String(targetUser.id)];
    DB.saveChat(ctx.chat.id, chat);
    return ctx.reply(`✅ Никнейм удалён у ${mentionId(targetUser.id, targetUser.first_name)}.`, { parse_mode: 'HTML' });
  }

  const safeNick = esc(nickValue.slice(0, 32));
  chat.nicknames[String(targetUser.id)] = safeNick;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(
    `✅ Никнейм установлен!\n👤 ${mentionId(targetUser.id, targetUser.first_name, chat)} → <b>${safeNick}</b>`,
    { parse_mode: 'HTML' }
  );
});

bot.command('nickname', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const parts = ctx.message.text.split(/\s+/);
  let targetUser = ctx.message.reply_to_message?.from || null;
  let nickValue;

  if (!targetUser && parts[1]?.startsWith('@')) {
    const resolved = await resolveUsername(parts[1]);
    if (resolved) targetUser = {
      id: resolved.id.toJSNumber ? resolved.id.toJSNumber() : Number(resolved.id),
      first_name: resolved.firstName || parts[1],
    };
    nickValue = parts.slice(2).join(' ').trim();
  } else if (targetUser) {
    nickValue = parts.slice(1).join(' ').trim();
  } else {
    targetUser = ctx.from;
    nickValue  = parts.slice(1).join(' ').trim();
  }

  if (!nickValue) return ctx.reply('❌ Укажи никнейм: /nickname чурка');

  const chat   = DB.getChat(ctx.chat.id);
  const isSelf = targetUser.id === ctx.from.id;

  if (!isSelf) {
    const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    if (myRank < 4)
      return ctx.reply('🚫 Только <b>Главный админ</b> и выше.', { parse_mode: 'HTML' });
  }

  if (!chat.nicknames) chat.nicknames = {};

  if (['убрать','удалить'].includes(nickValue.toLowerCase())) {
    delete chat.nicknames[String(targetUser.id)];
    DB.saveChat(ctx.chat.id, chat);
    return ctx.reply('✅ Никнейм удалён.');
  }

  const safeNick = esc(nickValue.slice(0, 32));
  chat.nicknames[String(targetUser.id)] = safeNick;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(
    `✅ ${mentionId(targetUser.id, targetUser.first_name, chat)} → <b>${safeNick}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  КТО АДМИН / /whoadmin
// ════════════════════════════════════════════════
bot.command('whoadmin', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return ctx.reply('ℹ️ Только для групп.');
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);

  let tgAdmins = [];
  try { tgAdmins = await ctx.telegram.getChatAdministrators(chatId); } catch {}

  const byRank = { 5: [], 4: [], 3: [], 2: [], 1: [] };

  for (const a of tgAdmins) {
    if (a.user.is_bot) continue;
    if (a.status === 'creator') {
      const nick = getNickname(chat, a.user.id);
      const name = nick || (a.user.username ? `@${a.user.username}` : a.user.first_name);
      byRank[5].push(`<a href="tg://user?id=${a.user.id}">${esc(name)}</a>`);
    }
  }

  if (chat.ranks) {
    for (const [uid, rank] of Object.entries(chat.ranks)) {
      if (rank < 1 || rank > 5) continue;
      const u    = chat.userStats[uid];
      const nick = getNickname(chat, uid);
      const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
      if (rank < 5) byRank[rank].push(`<a href="tg://user?id=${uid}">${esc(name)}</a>`);
    }
  }

  const lines = [`👮 <b>Администраторы ${esc(ctx.chat.title)}:</b>\n`];
  if (byRank[5].length) lines.push(`👑 <b>Владелец:</b>\n${byRank[5].join('\n')}`);
  if (byRank[4].length) lines.push(`🟠 <b>Главный админ:</b>\n${byRank[4].join('\n')}`);
  if (byRank[3].length) lines.push(`🟡 <b>Младший админ:</b>\n${byRank[3].join('\n')}`);
  if (byRank[2].length) lines.push(`🟢 <b>Старший модератор:</b>\n${byRank[2].join('\n')}`);
  if (byRank[1].length) lines.push(`🔵 <b>Младший модератор:</b>\n${byRank[1].join('\n')}`);
  if (lines.length === 1) lines.push('<i>Назначенных рангов нет.</i>');

  const kb = Markup.inlineKeyboard([[Markup.button.callback('❌ Закрыть', 'close_menu')]]);
  await ctx.reply(lines.join('\n\n'), { parse_mode: 'HTML', ...kb });
});
// ════════════════════════════════════════════════
//  ПОВЫСИТЬ /promote
//  /promote @user [1-5]  или без цифры — +1 ступень
//  Ранг 5 = Владелец (со всеми правами)
// ════════════════════════════════════════════════
bot.command('promote', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;

  const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (myRank < 4)
    return ctx.reply('🚫 <b>Повышать может только Главный админ или Владелец.</b>', { parse_mode: 'HTML' });

  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /promote @user [1-5]');
  if (target.id === ctx.from.id) return ctx.reply('❌ Нельзя повышать самого себя.');

  // Telegram creator — трогать нельзя (у него ранг 5 автоматически)
  if (await isTgCreator(ctx, target.id))
    return ctx.reply('❌ Это Telegram-владелец чата, его ранг менять нельзя.');

  const chat        = DB.getChat(ctx.chat.id);
  const currentRank = getUserRank(chat, target.id);
  const argsText    = getArgsAfterTarget(ctx);
  const levelArg    = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;

  let newRank;
  if (!isNaN(levelArg) && levelArg >= 1 && levelArg <= 5) {
    newRank = levelArg;
  } else {
    newRank = Math.min(currentRank + 1, 5);
  }

  // Нельзя выдать ранг выше своего (кроме случая myRank=5)
  if (myRank < 5 && newRank >= myRank)
    return ctx.reply(
      `🚫 Нельзя выдать ранг <b>${RANK_NAMES[newRank]}</b> — он равен или выше твоего.`,
      { parse_mode: 'HTML' }
    );

  if (newRank === currentRank)
    return ctx.reply(`ℹ️ Пользователь уже имеет ранг <b>${RANK_NAMES[currentRank]}</b>.`, { parse_mode: 'HTML' });

  setUserRank(chat, target.id, newRank);
  if (!chat.userStats[String(target.id)])
    chat.userStats[String(target.id)] = { messages: 0, warns: 0, rep: 0, firstName: target.first_name || '', username: target.username || '' };
  DB.saveChat(ctx.chat.id, chat);

  await ctx.reply(
    `${RANK_EMOJI[newRank]} <b>Ранг присвоен!</b>\n\n` +
    `👤 Пользователь: ${mention(target, chat)}\n` +
    `📊 Новый ранг: <b>${RANK_NAMES[newRank]}</b>\n` +
    `📋 Предыдущий ранг: <b>${RANK_NAMES[currentRank] || 'нет'}</b>\n` +
    `👮 Выдал: ${mention(ctx.from, chat)}`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  ПОНИЗИТЬ /demote
// ════════════════════════════════════════════════
bot.command('demote', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;

  const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (myRank < 4)
    return ctx.reply('🚫 <b>Понижать может только Главный админ или Владелец.</b>', { parse_mode: 'HTML' });

  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /demote @user [0-4]');
  if (target.id === ctx.from.id) return ctx.reply('❌ Нельзя понижать самого себя.');

  if (await isTgCreator(ctx, target.id))
    return ctx.reply('❌ Это Telegram-владелец чата, его ранг менять нельзя.');

  const chat        = DB.getChat(ctx.chat.id);
  const currentRank = getUserRank(chat, target.id);
  const argsText    = getArgsAfterTarget(ctx);
  const levelArg    = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;

  let newRank;
  if (!isNaN(levelArg) && levelArg >= 0 && levelArg <= 4) {
    newRank = levelArg;
  } else {
    newRank = Math.max(currentRank - 1, 0);
  }

  if (myRank < 5 && currentRank >= myRank)
    return ctx.reply(
      `🚫 Нельзя понизить пользователя с рангом <b>${RANK_NAMES[currentRank]}</b>.`,
      { parse_mode: 'HTML' }
    );

  if (newRank === currentRank)
    return ctx.reply(`ℹ️ Ранг не изменился: <b>${RANK_NAMES[currentRank] || 'нет'}</b>.`, { parse_mode: 'HTML' });

  setUserRank(chat, target.id, newRank);
  DB.saveChat(ctx.chat.id, chat);

  await ctx.reply(
    `🔻 <b>Ранг снижен!</b>\n\n` +
    `👤 Пользователь: ${mention(target, chat)}\n` +
    `📊 Новый ранг: <b>${RANK_NAMES[newRank] || 'нет'}</b>\n` +
    `📋 Предыдущий ранг: <b>${RANK_NAMES[currentRank] || 'нет'}</b>\n` +
    `👮 Понизил: ${mention(ctx.from, chat)}`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  ADDADMIN / RMADMIN / BOTADMINS
// ════════════════════════════════════════════════
bot.command('addadmin', guardPerm('addadmin'), async (ctx) => {
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /addadmin @user [1-5]');

  const myRank   = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const argsText = getArgsAfterTarget(ctx);
  const levelArg = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;
  let newRank    = (!isNaN(levelArg) && levelArg >= 1 && levelArg <= 5) ? levelArg : 1;

  if (myRank < 5 && newRank >= myRank)
    return ctx.reply('🚫 Нельзя выдать ранг выше своего.');

  const chat = DB.getChat(ctx.chat.id);
  setUserRank(chat, target.id, newRank);
  if (!chat.userStats[String(target.id)])
    chat.userStats[String(target.id)] = { messages: 0, warns: 0, rep: 0, firstName: target.first_name || '', username: target.username || '' };
  DB.saveChat(ctx.chat.id, chat);

  await ctx.reply(
    `${RANK_EMOJI[newRank]} <b>Ранг выдан!</b>\n👤 ${mention(target, chat)}\n📊 Ранг: <b>${RANK_NAMES[newRank]}</b>`,
    { parse_mode: 'HTML' }
  );
});

bot.command('rmadmin', guardPerm('rmadmin'), async (ctx) => {
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /rmadmin @user');

  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const chat       = DB.getChat(ctx.chat.id);
  const targetRank = getUserRank(chat, target.id);

  if (myRank < 5 && targetRank >= myRank)
    return ctx.reply('🚫 Нельзя снять ранг у пользователя с рангом не ниже твоего.');

  setUserRank(chat, target.id, 0);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ <b>Ранг снят:</b> ${mention(target, chat)}`, { parse_mode: 'HTML' });
});

bot.command('botadmins', guardAdmin, async (ctx) => {
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  if (!chat.ranks || !Object.keys(chat.ranks).length)
    return ctx.reply('ℹ️ Нет назначенных рангов.');

  const lines = [];
  for (const [uid, rank] of Object.entries(chat.ranks)) {
    if (rank < 1) continue;
    const u    = chat.userStats[uid];
    const nick = getNickname(chat, uid);
    const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
    lines.push(`${RANK_EMOJI[rank]} ${mentionId(uid, name)} — <b>${RANK_NAMES[rank]}</b>`);
  }
  if (!lines.length) return ctx.reply('ℹ️ Нет назначенных рангов.');
  await ctx.reply(`👮 <b>Ранги в боте:</b>\n\n${lines.join('\n')}`, { parse_mode: 'HTML' });
});

// ════════════════════════════════════════════════
//  БАН
// ════════════════════════════════════════════════
bot.command('ban', guardPerm('ban'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /ban @user [время]\n<причина>');

  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank)
    return ctx.reply('🚫 Нельзя банить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });

  const { duration, reason } = extractDurAndReason(getArgsAfterTarget(ctx));
  const chat = DB.getChat(ctx.chat.id);

  try {
    const opts = { revoke_messages: false };
    if (duration > 0) opts.until_date = Math.floor(Date.now() / 1000) + duration;
    await ctx.telegram.banChatMember(ctx.chat.id, target.id, opts);
    chat.stats.bans = (chat.stats.bans || 0) + 1;
    DB.saveChat(ctx.chat.id, chat);
    await ctx.reply(
      `🔨 <b>Бан</b>\n\n` +
      `👤 Пользователь: ${mention(target, chat)}\n` +
      `⏳ Срок: <b>${duration > 0 ? fmtTime(duration) : 'навсегда'}</b>\n` +
      `📋 Причина: ${esc(reason)}\n` +
      `👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ Не удалось забанить: ${e.message}`); }
});

// ════════════════════════════════════════════════
//  РАЗБАН
// ════════════════════════════════════════════════
bot.command('unban', guardPerm('unban'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /unban @user');
  const chat = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.unbanChatMember(ctx.chat.id, target.id, { only_if_banned: true });
    await ctx.reply(
      `✅ <b>Разбан</b>\n\n👤 ${mention(target, chat)}\n👮 ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ════════════════════════════════════════════════
//  КИК
// ════════════════════════════════════════════════
bot.command('kick', guardPerm('kick'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /kick @user');

  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank)
    return ctx.reply('🚫 Нельзя кикнуть пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });

  const reason = getArgsAfterTarget(ctx) || 'Не указана';
  const chat   = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.banChatMember(ctx.chat.id, target.id);
    await ctx.telegram.unbanChatMember(ctx.chat.id, target.id);
    await ctx.reply(
      `👟 <b>Кик</b>\n\n` +
      `👤 Пользователь: ${mention(target, chat)}\n` +
      `📋 Причина: ${esc(reason)}\n` +
      `👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ════════════════════════════════════════════════
//  МУТ
// ════════════════════════════════════════════════
bot.command('mute', guardPerm('mute'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /mute @user [время]\n<причина>');

  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank)
    return ctx.reply('🚫 Нельзя мутить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });

  const { duration, reason } = extractDurAndReason(getArgsAfterTarget(ctx));
  const chat = DB.getChat(ctx.chat.id);

  try {
    const opts = { permissions: { can_send_messages: false } };
    if (duration > 0) opts.until_date = Math.floor(Date.now() / 1000) + duration;
    await ctx.telegram.restrictChatMember(ctx.chat.id, target.id, opts);
    chat.stats.mutes = (chat.stats.mutes || 0) + 1;
    DB.saveChat(ctx.chat.id, chat);
    await ctx.reply(
      `🔇 <b>Мут</b>\n\n` +
      `👤 Пользователь: ${mention(target, chat)}\n` +
      `⏳ Срок: <b>${duration > 0 ? fmtTime(duration) : 'навсегда'}</b>\n` +
      `📋 Причина: ${esc(reason)}\n` +
      `👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ════════════════════════════════════════════════
//  РАЗМУТ
// ════════════════════════════════════════════════
bot.command('unmute', guardPerm('unmute'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /unmute @user');
  const chat = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.restrictChatMember(ctx.chat.id, target.id, {
      permissions: {
        can_send_messages:         true,
        can_send_media_messages:   true,
        can_send_other_messages:   true,
        can_add_web_page_previews: true,
      },
    });
    await ctx.reply(
      `🔊 <b>Размут</b>\n\n👤 ${mention(target, chat)}\n👮 ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ════════════════════════════════════════════════
//  ВАРН
// ════════════════════════════════════════════════
bot.command('warn', guardPerm('warn'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /warn @user\n<причина>');

  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank)
    return ctx.reply('🚫 Нельзя варнить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });

  const reason  = getArgsAfterTarget(ctx) || 'Не указана';
  const chatId  = ctx.chat.id;
  const chat    = DB.getChat(chatId);
  if (!chat.warns) chat.warns = {};
  const uid = String(target.id);
  chat.warns[uid] = (chat.warns[uid] || 0) + 1;
  if (!chat.userStats[uid])
    chat.userStats[uid] = { messages: 0, warns: 0, rep: 0, firstName: target.first_name || '', username: target.username || '' };
  chat.userStats[uid].warns = chat.warns[uid];
  chat.stats.warns = (chat.stats.warns || 0) + 1;
  const warnCount = chat.warns[uid];
  const warnMax   = chat.settings.warnMax || 3;
  DB.saveChat(chatId, chat);

  let extra = '';
  if (warnCount >= warnMax) {
    try {
      await ctx.telegram.banChatMember(chatId, target.id);
      extra = `\n\n🔨 Достигнут лимит (${warnMax}) — <b>забанен!</b>`;
      chat.stats.bans = (chat.stats.bans || 0) + 1;
      chat.warns[uid] = 0;
      DB.saveChat(chatId, chat);
    } catch {}
  }

  await ctx.reply(
    `⚠️ <b>Варн</b> [${warnCount}/${warnMax}]\n\n` +
    `👤 Пользователь: ${mention(target, chat)}\n` +
    `📋 Причина: ${esc(reason)}\n` +
    `👮 Администратор: ${mention(ctx.from, chat)}${extra}`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  СНЯТЬ ВАРН / ВАРНЫ
// ════════════════════════════════════════════════
bot.command('unwarn', guardPerm('unwarn'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя.');
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  if (!chat.warns) chat.warns = {};
  const uid = String(target.id);
  if (!chat.warns[uid] || chat.warns[uid] <= 0)
    return ctx.reply(`ℹ️ У ${mention(target, chat)} нет варнов.`, { parse_mode: 'HTML' });
  chat.warns[uid]--;
  if (chat.userStats[uid]) chat.userStats[uid].warns = chat.warns[uid];
  DB.saveChat(chatId, chat);
  const warnMax = chat.settings.warnMax || 3;
  await ctx.reply(
    `✅ <b>Варн снят</b>\n\n👤 ${mention(target, chat)}\n📊 Варны: <b>${chat.warns[uid]}/${warnMax}</b>`,
    { parse_mode: 'HTML' }
  );
});

bot.command('warns', guardPerm('warns'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target  = await getTarget(ctx) || ctx.from;
  const chat    = DB.getChat(ctx.chat.id);
  const uid     = String(target.id);
  const count   = chat.warns?.[uid] || 0;
  const warnMax = chat.settings.warnMax || 3;
  await ctx.reply(
    `⚠️ <b>Варны</b>\n\n👤 ${mention(target, chat)}\n📊 <b>${count}/${warnMax}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  DEL / PURGE / PIN / UNPIN
// ════════════════════════════════════════════════
bot.command('del', guardPerm('del'), async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (!reply) return ctx.reply('❌ Ответь на сообщение которое нужно удалить.');
  try { await ctx.telegram.deleteMessage(ctx.chat.id, reply.message_id); } catch {}
  try { await ctx.deleteMessage(); } catch {}
});

bot.hears(/^-смс$/i, guardAdmin, async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (!reply) return ctx.reply('❌ Ответь на сообщение.').then(m => {
    setTimeout(() => ctx.telegram.deleteMessage(ctx.chat.id, m.message_id).catch(() => {}), 3000);
  });
  try { await ctx.telegram.deleteMessage(ctx.chat.id, reply.message_id); } catch {}
  try { await ctx.deleteMessage(); } catch {}
});

bot.command('purge', guardPerm('purge'), async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (!reply) return ctx.reply('❌ Ответь на сообщение с которого начать.');
  let deleted = 0;
  for (let id = reply.message_id; id <= ctx.message.message_id; id++) {
    try { await ctx.telegram.deleteMessage(ctx.chat.id, id); deleted++; } catch {}
  }
  const info = await ctx.reply(`🗑 Удалено <b>${deleted}</b> сообщений.`, { parse_mode: 'HTML' });
  setTimeout(() => ctx.telegram.deleteMessage(ctx.chat.id, info.message_id).catch(() => {}), 3000);
});

bot.command('pin', guardPerm('pin'), async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (!reply) return ctx.reply('❌ Ответь на сообщение.');
  try {
    await ctx.telegram.pinChatMessage(ctx.chat.id, reply.message_id);
    await ctx.reply('📌 Сообщение закреплено.');
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('unpin', guardPerm('unpin'), async (ctx) => {
  try {
    await ctx.telegram.unpinChatMessage(ctx.chat.id);
    await ctx.reply('📌 Сообщение откреплено.');
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ════════════════════════════════════════════════
//  РЕПУТАЦИЯ
// ════════════════════════════════════════════════
bot.command('rep', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const reply = ctx.message?.reply_to_message;
  if (!reply?.from) return ctx.reply('❌ Ответь на сообщение пользователя.');
  if (reply.from.id === ctx.from.id) return ctx.reply('❌ Нельзя давать репутацию себе.');
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  const key    = `rep_${chatId}_${ctx.from.id}`;
  const last   = spamMap[key] || 0;
  if (last && Date.now() - last < 3600000) {
    const left = 3600 - Math.floor((Date.now() - last) / 1000);
    return ctx.reply(`⏱ Следующую репутацию через ${fmtTime(left)}.`);
  }
  spamMap[key] = Date.now();
  if (!chat.reputation) chat.reputation = {};
  const tuid = String(reply.from.id);
  chat.reputation[tuid] = (chat.reputation[tuid] || 0) + 1;
  if (chat.userStats[tuid]) chat.userStats[tuid].rep = chat.reputation[tuid];
  DB.saveChat(chatId, chat);
  await ctx.reply(
    `⭐ ${mention(ctx.from, chat)} дал(а) репутацию ${mention(reply.from, chat)}!\n📊 Репутация: <b>${chat.reputation[tuid]}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ════════════════════════════════════════════════
//  НАСТРОЙКИ ЧАТА — команда /settings (только Владелец)
// ════════════════════════════════════════════════
bot.command('settings', guardOwner, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private')
    return ctx.reply('ℹ️ Только для групп.');
  await sendSettingsMenu(ctx, ctx.chat.id, false);
});

// Все команды настроек — только Владелец
bot.command('lock',       guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.locked = true;
  DB.saveChat(ctx.chat.id, chat);
  try { await ctx.telegram.setChatPermissions(ctx.chat.id, { can_send_messages: false, can_send_media_messages: false, can_send_other_messages: false, can_add_web_page_previews: false }); } catch {}
  await ctx.reply('🔒 <b>Чат заблокирован.</b>', { parse_mode: 'HTML' });
});

bot.command('unlock',     guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.locked = false;
  DB.saveChat(ctx.chat.id, chat);
  try { await ctx.telegram.setChatPermissions(ctx.chat.id, { can_send_messages: true, can_send_media_messages: true, can_send_other_messages: true, can_add_web_page_previews: true }); } catch {}
  await ctx.reply('🔓 <b>Чат разблокирован.</b>', { parse_mode: 'HTML' });
});

bot.command('antilinks',  guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.antiLinks = !chat.settings.antiLinks;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`🔗 Антиссылки: ${chat.settings.antiLinks ? '✅ вкл' : '❌ выкл'}`);
});

bot.command('captcha',    guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.captcha = !chat.settings.captcha;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`🤖 Капча: ${chat.settings.captcha ? '✅ вкл' : '❌ выкл'}`);
});

bot.command('slowmode',   guardOwner, async (ctx) => {
  const sec  = parseInt(ctx.message.text.split(/\s+/)[1]) || 0;
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.slowMode = sec;
  DB.saveChat(ctx.chat.id, chat);
  try { await ctx.telegram.callApi('setChatSlowModeDelay', { chat_id: ctx.chat.id, slow_mode_delay: sec }); } catch {}
  await ctx.reply(sec === 0 ? '🐌 Slowmode выключен.' : `🐌 Slowmode: ${fmtTime(sec)}.`);
});

bot.command('setwelcome', guardOwner, async (ctx) => {
  const val = ctx.message.text.replace('/setwelcome', '').trim();
  if (!val) return ctx.reply('❌ Укажи текст: /setwelcome Привет {mention}!');
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.welcome = val;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Приветствие:\n\n${val}`, { parse_mode: 'HTML' });
});

bot.command('setgoodbye', guardOwner, async (ctx) => {
  const val = ctx.message.text.replace('/setgoodbye', '').trim();
  if (!val) return ctx.reply('❌ Укажи текст: /setgoodbye {name} покинул чат.');
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.goodbye = val;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Прощание:\n\n${val}`, { parse_mode: 'HTML' });
});

bot.command('setrules',   guardOwner, async (ctx) => {
  const val = ctx.message.text.replace('/setrules', '').trim();
  if (!val) return ctx.reply('❌ Укажи текст правил.');
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.rules = val;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply('✅ Правила установлены.');
});

// ════════════════════════════════════════════════
//  МЕНЮ НАСТРОЕК (инлайн-кнопки) — только Владелец
// ════════════════════════════════════════════════
const sendSettingsMenu = async (ctx, chatId, edit = true) => {
  const rank = await getEffectiveRank(ctx, ctx.from.id, chatId);
  if (rank < 5) {
    const msg = '🚫 <b>Настройки доступны только Владельцу.</b>';
    return edit ? safeEdit(ctx, msg, { parse_mode: 'HTML' }) : ctx.reply(msg, { parse_mode: 'HTML' });
  }
  const chat = DB.getChat(chatId);
  const s    = chat.settings;
  const kb   = Markup.inlineKeyboard([
    [
      Markup.button.callback(`🔗 Антиссылки: ${s.antiLinks ? '✅' : '❌'}`, `stg_links_${chatId}`),
      Markup.button.callback(`🤖 Капча: ${s.captcha ? '✅' : '❌'}`,        `stg_captcha_${chatId}`),
    ],
    [
      Markup.button.callback(`🔒 Чат: ${s.locked ? 'закрыт 🔒' : 'открыт 🔓'}`, `stg_lock_${chatId}`),
      Markup.button.callback(`🐌 Slowmode: ${s.slowMode ? fmtTime(s.slowMode) : 'выкл'}`, `stg_slowmenu_${chatId}`),
    ],
    [
      Markup.button.callback(`⚠️ Варн-лимит: ${s.warnMax || 3}`, `stg_warnmax_${chatId}`),
      Markup.button.callback(`✏️ Приветствие`,                    `stg_welcome_${chatId}`),
    ],
    [
      Markup.button.callback(`👋 Прощание`, `stg_goodbye_${chatId}`),
      Markup.button.callback(`📜 Правила`,  `stg_rules_${chatId}`),
    ],
    [
      Markup.button.callback(`🚫 Блэклист`, `menu_blacklist_${chatId}`),
      Markup.button.callback(`🔍 Фильтры`,  `menu_filters_${chatId}`),
    ],
    [Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
     Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);
  const text =
    `⚙️ <b>Настройки чата</b>\n\n` +
    `🔗 Антиссылки: ${s.antiLinks ? '✅' : '❌'}\n` +
    `🤖 Капча: ${s.captcha ? '✅' : '❌'}\n` +
    `🔒 Чат: ${s.locked ? 'закрыт 🔒' : 'открыт 🔓'}\n` +
    `🐌 Slowmode: ${s.slowMode ? fmtTime(s.slowMode) : 'выкл'}\n` +
    `⚠️ Варн-лимит: ${s.warnMax || 3}`;
  if (edit) await safeEdit(ctx, text, { parse_mode: 'HTML', ...kb });
  else      await ctx.reply(text, { parse_mode: 'HTML', ...kb });
};

bot.action(/^menu_settings_(-?\d+)$/, async (ctx) => {
  const rank = await getEffectiveRank(ctx, ctx.from.id, parseInt(ctx.match[1]));
  if (rank < 5) return ctx.answerCbQuery('🚫 Только для Владельца!', { show_alert: true });
  await ctx.answerCbQuery('⚙️ Настройки');
  await sendSettingsMenu(ctx, parseInt(ctx.match[1]), false);
});

bot.action(/^stg_links_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  chat.settings.antiLinks = !chat.settings.antiLinks;
  DB.saveChat(chatId, chat);
  await ctx.answerCbQuery(`🔗 ${chat.settings.antiLinks ? 'Антиссылки ✅' : 'Антиссылки ❌'}`, { show_alert: true });
  await sendSettingsMenu(ctx, chatId, true);
});

bot.action(/^stg_captcha_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  chat.settings.captcha = !chat.settings.captcha;
  DB.saveChat(chatId, chat);
  await ctx.answerCbQuery(`🤖 ${chat.settings.captcha ? 'Капча ✅' : 'Капча ❌'}`, { show_alert: true });
  await sendSettingsMenu(ctx, chatId, true);
});

bot.action(/^stg_lock_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  chat.settings.locked = !chat.settings.locked;
  DB.saveChat(chatId, chat);
  try {
    await ctx.telegram.setChatPermissions(chatId, {
      can_send_messages:         !chat.settings.locked,
      can_send_media_messages:   !chat.settings.locked,
      can_send_other_messages:   !chat.settings.locked,
      can_add_web_page_previews: !chat.settings.locked,
    });
  } catch {}
  await ctx.answerCbQuery(chat.settings.locked ? '🔒 Закрыт' : '🔓 Открыт', { show_alert: true });
  await sendSettingsMenu(ctx, chatId, true);
});

bot.action(/^stg_slowmenu_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('🐌 Slowmode');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('❌ выкл', `stg_slm_${chatId}_0`),
      Markup.button.callback('5с',      `stg_slm_${chatId}_5`),
      Markup.button.callback('10с',     `stg_slm_${chatId}_10`),
      Markup.button.callback('30с',     `stg_slm_${chatId}_30`),
    ],
    [
      Markup.button.callback('1м',  `stg_slm_${chatId}_60`),
      Markup.button.callback('5м',  `stg_slm_${chatId}_300`),
      Markup.button.callback('15м', `stg_slm_${chatId}_900`),
      Markup.button.callback('1ч',  `stg_slm_${chatId}_3600`),
    ],
    [Markup.button.callback('🔙 Назад', `menu_settings_${chatId}`)],
  ]);
  await safeEdit(ctx, '🐌 <b>Выбери задержку Slowmode:</b>', { parse_mode: 'HTML', ...kb });
});

bot.action(/^stg_slm_(-?\d+)_(\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  const chatId = parseInt(ctx.match[1]);
  const sec    = parseInt(ctx.match[2]);
  const chat   = DB.getChat(chatId);
  chat.settings.slowMode = sec;
  DB.saveChat(chatId, chat);
  try { await ctx.telegram.callApi('setChatSlowModeDelay', { chat_id: chatId, slow_mode_delay: sec }); } catch {}
  await ctx.answerCbQuery(`Slowmode: ${sec ? fmtTime(sec) : 'выкл'}`, { show_alert: true });
  await sendSettingsMenu(ctx, chatId, true);
});

bot.action(/^stg_warnmax_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  chat.settings.warnMax = (chat.settings.warnMax || 3) >= 10 ? 1 : (chat.settings.warnMax || 3) + 1;
  DB.saveChat(chatId, chat);
  await ctx.answerCbQuery(`⚠️ Лимит варнов: ${chat.settings.warnMax}`, { show_alert: true });
  await sendSettingsMenu(ctx, chatId, true);
});

bot.action(/^stg_welcome_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('✏️');
  const chat = DB.getChat(parseInt(ctx.match[1]));
  await ctx.reply(
    `✏️ <b>Приветствие:</b>\n\n${chat.settings.welcome || '<i>не установлено</i>'}\n\nИзменить: /setwelcome [текст]\nПеременные: {mention} {name} {chat}`,
    { parse_mode: 'HTML' }
  );
});

bot.action(/^stg_goodbye_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('👋');
  const chat = DB.getChat(parseInt(ctx.match[1]));
  await ctx.reply(
    `👋 <b>Прощание:</b>\n\n${chat.settings.goodbye || '<i>не установлено</i>'}\n\nИзменить: /setgoodbye [текст]`,
    { parse_mode: 'HTML' }
  );
});

bot.action(/^stg_rules_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('📜');
  const chat = DB.getChat(parseInt(ctx.match[1]));
  await ctx.reply(
    `📜 <b>Правила:</b>\n\n${chat.settings.rules || '<i>не установлены</i>'}\n\nИзменить: /setrules [текст]`,
    { parse_mode: 'HTML' }
  );
});

bot.action(/^menu_blacklist_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('🚫 Блэклист');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const list   = chat.blacklist || [];
  const kb     = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `menu_settings_${chatId}`)],
  ]);
  await ctx.reply(
    `🚫 <b>Блэклист</b>\n\n` +
    (list.length ? list.map(w => `• <code>${esc(w)}</code>`).join('\n') : '<i>пусто</i>') +
    `\n\nДобавить: /addblacklist [слово]\nУдалить: /rmblacklist [слово]`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^menu_filters_(-?\d+)$/, async (ctx) => {
  if (!(await ownerStgGuard(ctx))) return;
  await ctx.answerCbQuery('🔍 Фильтры');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const keys   = Object.keys(chat.filters || {});
  const kb     = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `menu_settings_${chatId}`)],
  ]);
  await ctx.reply(
    `🔍 <b>Фильтры</b>\n\n` +
    (keys.length ? keys.map(k => `• <code>${esc(k)}</code>`).join('\n') : '<i>пусто</i>') +
    `\n\nДобавить: /filter [слово] [ответ]\nУдалить: /stopfilter [слово]`,
    { parse_mode: 'HTML', ...kb }
  );
});
// ════════════════════════════════════════════════
//  ГЛАВНОЕ МЕНЮ — /help (путеводитель с инлайн-кнопками)
// ════════════════════════════════════════════════
const sendMainMenu = async (ctx, chatId, edit = false) => {

  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('📋 Команды модерации', `help_mod_${chatId}`),
      Markup.button.callback('👤 Профиль и репа',    `help_profile_${chatId}`),
    ],
    [
      Markup.button.callback('📊 Статистика чата',   `menu_chatstats_${chatId}`),
      Markup.button.callback('🏆 Топ',               `menu_top_${chatId}`),
    ],
    [
      Markup.button.callback('👮 Администраторы',    `menu_admins_${chatId}`),
      Markup.button.callback('📜 Правила',           `menu_rules_${chatId}`),
    ],
    [
      Markup.button.callback('⚙️ Настройки чата',   `menu_settings_${chatId}`),
      Markup.button.callback('📝 Заметки',           `help_notes_${chatId}`),
    ],
    [
      Markup.button.callback('🏷 Система рангов',   `help_ranks_${chatId}`),
      Markup.button.callback('🔍 Фильтры/Блэклист', `help_filters_${chatId}`),
    ],
    [
      Markup.button.callback('⏱ Форматы времени',   `help_time_${chatId}`),
      Markup.button.callback('🇷🇺 Рус. команды',    `help_ru_${chatId}`),
    ],
    [Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);

  const text =
  `ℹ️ <b>${BOT_NAME}</b> — помощник чата 🤖\n\n` +
  `Выбери раздел чтобы узнать подробности:`;

  if (edit) await safeEdit(ctx, text, { parse_mode: 'HTML', ...kb });
  else      await ctx.reply(text, { parse_mode: 'HTML', ...kb });
};

bot.command('help', async (ctx) => {
  if (!ctx.chat) return;
  const chatId = ctx.chat.type === 'private' ? 0 : ctx.chat.id;
  await sendMainMenu(ctx, chatId, false);
});

// Главное меню через кнопку "назад"
bot.action(/^main_menu_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏠');
  await sendMainMenu(ctx, parseInt(ctx.match[1]), true);
});

// ── Модерация ──
bot.action(/^help_mod_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📋');
  const chatId = parseInt(ctx.match[1]);
  const rank   = await getEffectiveRank(ctx, ctx.from.id, chatId);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `📋 <b>Команды модерации</b>\n\n` +
    `<b>🔵 Мл. модератор:</b>\n` +
    `/warn @user — выдать варн\n` +
    `/warns @user — посмотреть варны\n\n` +
    `<b>🟢 Ст. модератор + всё выше:</b>\n` +
    `/mute @user [время] — мут\n` +
    `/unmute @user — снять мут\n` +
    `/kick @user — кик\n\n` +
    `<b>🟡 Мл. админ + всё выше:</b>\n` +
    `/ban @user [время] — бан\n` +
    `/unban @user — разбан\n` +
    `/unwarn @user — снять варн\n` +
    `/del — удалить (ответ)\n` +
    `/purge — очистить сообщения\n` +
    `/pin /unpin — закрепить\n\n` +
    `<b>🟠 Гл. админ + всё выше:</b>\n` +
    `/promote @user [1-5] — повысить\n` +
    `/demote @user [0-4] — понизить\n` +
    `/addadmin @user [1-5] — выдать ранг\n` +
    `/rmadmin @user — снять ранг\n\n` +
    `<b>👑 Владелец:</b>\n` +
    `/settings — настройки чата\n` +
    `/lock /unlock — блокировка\n` +
    `/antilinks /captcha /slowmode\n\n` +
    `${rank > 0 ? `${RANK_EMOJI[rank]} Твой ранг: <b>${RANK_NAMES[rank]}</b>` : ''}`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Профиль ──
bot.action(/^help_profile_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('👤');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('👤 Мой профиль', `my_profile_${chatId}`)],
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `👤 <b>Профиль и репутация</b>\n\n` +
    `/profile — посмотреть профиль\n` +
    `/profile @user — профиль другого\n` +
    `/setbio [текст] — описание\n` +
    `/mystats — моя статистика\n\n` +
    `<b>⭐ Репутация:</b>\n` +
    `Ответь на сообщение и напиши /rep\n` +
    `Нельзя давать себе, кулдаун 1 час\n\n` +
    `<b>🏷 Никнейм:</b>\n` +
    `<code>+ник [имя]</code> — поставить себе\n` +
    `<code>+ник @user [имя]</code> — другому (Гл.админ+)\n` +
    `<code>+ник @user убрать</code> — удалить\n` +
    `Никнейм отображается вместо имени везде`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Мой профиль из меню ──
bot.action(/^my_profile_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('👤');
  const chatId = parseInt(ctx.match[1]);
  if (chatId === 0) return ctx.reply('ℹ️ Профиль доступен только в группе.');
  await renderProfile(ctx, ctx.from.id, chatId);
});

// ── Заметки ──
bot.action(/^help_notes_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📝');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const keys   = Object.keys(chat.notes || {});
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `📝 <b>Заметки чата</b>\n\n` +
    `<b>Команды:</b>\n` +
    `/save [название] [текст] — сохранить\n` +
    `/get [название] — получить\n` +
    `/notes — список всех заметок\n` +
    `/delnote [название] — удалить\n` +
    `#название — быстрый вызов\n\n` +
    `<b>Сохранённые заметки:</b>\n` +
    (keys.length ? keys.map(k => `• #${esc(k)}`).join('\n') : '<i>нет заметок</i>'),
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Ранги ──
bot.action(/^help_ranks_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏷');
  const chatId = parseInt(ctx.match[1]);
  const rank   = await getEffectiveRank(ctx, ctx.from.id, chatId);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('👮 Список админов', `menu_admins_${chatId}`)],
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `🏷 <b>Система рангов</b>\n\n` +
    `👑 <b>Владелец</b> — все права\n` +
    `   Автоматически: Telegram creator\n` +
    `   Можно выдать: /promote @user 5\n\n` +
    `🟠 <b>Главный админ</b> — всё кроме настроек\n` +
    `   Может повышать/понижать до своего ранга\n\n` +
    `🟡 <b>Младший админ</b> — варн, кик, мут, бан\n\n` +
    `🟢 <b>Старший модератор</b> — варн, кик, мут\n\n` +
    `🔵 <b>Младший модератор</b> — только варн\n\n` +
    `<b>Повышение:</b>\n` +
    `/promote @user — +1 ступень\n` +
    `/promote @user 3 — до мл. админа\n` +
    `/promote @user 5 — до владельца\n\n` +
    `⚠️ Telegram-администратор без выданного ранга — прав не имеет!\n\n` +
    `${rank > 0 ? `${RANK_EMOJI[rank]} Твой ранг: <b>${RANK_NAMES[rank]}</b>` : '👤 У тебя нет ранга'}`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Фильтры/Блэклист ──
bot.action(/^help_filters_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🔍');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `🔍 <b>Фильтры и блэклист</b>\n\n` +
    `<b>Фильтры (авто-ответ):</b>\n` +
    `/filter [слово] [ответ] — добавить\n` +
    `/stopfilter [слово] — удалить\n` +
    `/filters — список фильтров\n\n` +
    `<b>Блэклист (удаление сообщений):</b>\n` +
    `/addblacklist [слово] — добавить\n` +
    `/rmblacklist [слово] — удалить\n\n` +
    `<b>Удаление сообщений:</b>\n` +
    `<code>-смс</code> — ответь на сообщение\n` +
    `/del — ответь на сообщение`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Форматы времени ──
bot.action(/^help_time_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('⏱');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `⏱ <b>Форматы времени</b>\n\n` +
    `<b>Примеры мута:</b>\n` +
    `<code>/mute @user 15 часов</code>\n` +
    `<code>/mute @user 1ч 30м</code>\n` +
    `<code>/mute @user 2 дня</code>\n` +
    `<code>/mute @user 1 год</code>\n` +
    `<code>/mute @user 30 минут</code>\n\n` +
    `<b>Примеры бана:</b>\n` +
    `<code>/ban @user</code> — навсегда\n` +
    `<code>/ban @user 1 день</code>\n` +
    `<code>/ban @user 7 дней</code>\n` +
    `<code>/ban @user 1 месяц</code>\n\n` +
    `<b>Причина — с новой строки:</b>\n` +
    `<code>/mute @user 1 час</code>\n` +
    `<code>спам в чате</code>\n\n` +
    `<b>Единицы:</b>\n` +
    `сек/с, мин/м, час/ч, день/д,\nнед, мес, год/г`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ── Русские команды ──
bot.action(/^help_ru_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🇷🇺');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `🇷🇺 <b>Русские команды</b>\n\n` +
    `<code>бан</code> — /ban\n` +
    `<code>разбан</code> — /unban\n` +
    `<code>кик</code> — /kick\n` +
    `<code>мут</code> — /mute\n` +
    `<code>размут</code> — /unmute\n` +
    `<code>варн</code> — /warn\n` +
    `<code>снять варн</code> — /unwarn\n` +
    `<code>варны</code> — /warns\n` +
    `<code>повысить</code> — /promote\n` +
    `<code>понизить</code> — /demote\n` +
    `<code>кто админ</code> — /whoadmin\n` +
    `<code>дать админку</code> — /addadmin\n` +
    `<code>убрать админку</code> — /rmadmin\n` +
    `<code>ник / никнейм</code> — /nickname\n` +
    `<code>профиль / кто я</code> — /profile\n` +
    `<code>настройки</code> — /settings\n` +
    `<code>правила</code> — /rules\n` +
    `<code>статистика</code> — /chatinfo\n` +
    `<code>топ</code> — /top\n` +
    `<code>помощь / команды</code> — /help\n` +
    `<code>закрепить</code> — /pin\n` +
    `<code>открепить</code> — /unpin\n` +
    `<code>удалить</code> — /del\n` +
    `<code>очистить</code> — /purge`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ════════════════════════════════════════════════
//  МЕНЮ HELP кнопка из приветствия
// ════════════════════════════════════════════════
bot.action(/^menu_help_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('ℹ️');
  await sendMainMenu(ctx, parseInt(ctx.match[1]), false);
});

// ════════════════════════════════════════════════
//  МЕНЮ — ADMINS
// ════════════════════════════════════════════════
bot.action(/^menu_admins_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('👮');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  let tgAdmins = [];
  try { tgAdmins = await ctx.telegram.getChatAdministrators(chatId); } catch {}

  const byRank = { 5: [], 4: [], 3: [], 2: [], 1: [] };
  for (const a of tgAdmins) {
    if (a.user.is_bot) continue;
    if (a.status === 'creator') {
      const nick = getNickname(chat, a.user.id);
      const name = nick || (a.user.username ? `@${a.user.username}` : a.user.first_name);
      byRank[5].push(`<a href="tg://user?id=${a.user.id}">${esc(name)}</a>`);
    }
  }
  if (chat.ranks) {
    for (const [uid, rank] of Object.entries(chat.ranks)) {
      if (rank < 1 || rank > 5) continue;
      const u    = chat.userStats[uid];
      const nick = getNickname(chat, uid);
      const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
      if (rank <= 4) byRank[rank].push(`<a href="tg://user?id=${uid}">${esc(name)}</a>`);
    }
  }

  const lines = [`👮 <b>Администраторы чата:</b>\n`];
  if (byRank[5].length) lines.push(`👑 <b>Владелец:</b>\n${byRank[5].join('\n')}`);
  if (byRank[4].length) lines.push(`🟠 <b>Главный админ:</b>\n${byRank[4].join('\n')}`);
  if (byRank[3].length) lines.push(`🟡 <b>Младший админ:</b>\n${byRank[3].join('\n')}`);
  if (byRank[2].length) lines.push(`🟢 <b>Старший модератор:</b>\n${byRank[2].join('\n')}`);
  if (byRank[1].length) lines.push(`🔵 <b>Младший модератор:</b>\n${byRank[1].join('\n')}`);
  if (lines.length === 1) lines.push('<i>Назначенных рангов нет.</i>');

  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
     Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);
  await ctx.reply(lines.join('\n\n'), { parse_mode: 'HTML', ...kb });
});

// ════════════════════════════════════════════════
//  МЕНЮ — ПРАВИЛА
// ════════════════════════════════════════════════
bot.action(/^menu_rules_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📜');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
     Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);
  await ctx.reply(
    chat.settings.rules
      ? `📜 <b>Правила чата:</b>\n\n${chat.settings.rules}`
      : '📜 <b>Правила</b> пока не установлены.\n\n/setrules [текст] — установить',
    { parse_mode: 'HTML', ...kb }
  );
});

// ════════════════════════════════════════════════
//  МЕНЮ — СТАТИСТИКА и ТОП
// ════════════════════════════════════════════════
bot.action(/^menu_chatstats_(-?\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `chatstats_${ctx.match[1]}`, 'cooldown', 10))) return;
  await ctx.answerCbQuery('📊');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const s      = chat.stats;
  let count    = '?';
  try { count = await ctx.telegram.getChatMemberCount(chatId); } catch {}

  const topUsers = Object.entries(chat.userStats)
    .filter(([, u]) => u.messages > 0)
    .sort(([, a], [, b]) => b.messages - a.messages)
    .slice(0, 5);
  const medals   = ['🥇','🥈','🥉','4️⃣','5️⃣'];
  const topLines = topUsers.length
    ? topUsers.map(([uid, u], i) => {
        const nick = getNickname(chat, uid);
        const name = nick || (u.username ? `@${u.username}` : (u.firstName || `ID:${uid}`));
        return `${medals[i]} ${mentionId(uid, name)} — <b>${u.messages}</b>`;
      }).join('\n')
    : 'нет данных';

  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('🏆 Топ',        `menu_top_${chatId}`),
      Markup.button.callback('🔄 Обновить',   `menu_chatstats_${chatId}`),
    ],
    [
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
      Markup.button.callback('❌ Закрыть', 'close_menu'),
    ],
  ]);

  await safeEdit(ctx,
    `📊 <b>Статистика чата</b>\n\n` +
    `👥 Участников: <b>${count}</b>\n` +
    `💬 Сообщений: <b>${s.messages}</b>\n` +
    `📥 Вступлений: <b>${s.joins}</b>\n` +
    `🚪 Ушли: <b>${s.leaves || 0}</b>\n` +
    `⚠️ Варнов: <b>${s.warns || 0}</b>\n` +
    `🔇 Мутов: <b>${s.mutes || 0}</b>\n` +
    `🔨 Банов: <b>${s.bans || 0}</b>\n` +
    `🔒 Чат: ${chat.settings.locked ? '🔒 закрыт' : '🔓 открыт'}\n` +
    `🔗 Антиссылки: ${chat.settings.antiLinks ? '✅' : '❌'}\n` +
    `🤖 Капча: ${chat.settings.captcha ? '✅' : '❌'}\n` +
    `🐌 Slowmode: ${chat.settings.slowMode ? fmtTime(chat.settings.slowMode) : 'выкл'}\n\n` +
    `<b>🔥 Топ-5 активных:</b>\n${topLines}`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^menu_top_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏆');
  const chatId = parseInt(ctx.match[1]);
  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('💬 По сообщениям', `top_msg_${chatId}`),
      Markup.button.callback('⭐ По репутации',  `top_rep_${chatId}`),
    ],
    [
      Markup.button.callback('⚠️ По варнам',    `top_warns_${chatId}`),
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
    ],
  ]);
  await safeEdit(ctx, '🏆 <b>Выбери рейтинг:</b>', { parse_mode: 'HTML', ...kb });
});

bot.action(/^top_msg_(-?\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `topmsg_${ctx.match[1]}`, 'cooldown', 5))) return;
  await ctx.answerCbQuery('💬');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const sorted = Object.entries(chat.userStats).sort(([,a],[,b]) => b.messages - a.messages).slice(0, 10);
  if (!sorted.length) return ctx.answerCbQuery('Нет данных', { show_alert: true });
  const medals = ['🥇','🥈','🥉'];
  const lines  = sorted.map(([uid, u], i) => {
    const nick = getNickname(chat, uid);
    const name = nick || (u.username ? `@${u.username}` : (u.firstName || `ID:${uid}`));
    return `${medals[i] || `${i+1}.`} ${mentionId(uid, name)} — <b>${u.messages}</b>`;
  }).join('\n');
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)],
  ]);
  await safeEdit(ctx, `💬 <b>Топ по сообщениям:</b>\n\n${lines}`, { parse_mode: 'HTML', ...kb });
});

bot.action(/^top_rep_(-?\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `toprep_${ctx.match[1]}`, 'cooldown', 5))) return;
  await ctx.answerCbQuery('⭐');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const sorted = Object.entries(chat.reputation || {}).sort(([,a],[,b]) => b - a).slice(0, 10);
  if (!sorted.length) return ctx.answerCbQuery('Нет данных', { show_alert: true });
  const medals = ['🥇','🥈','🥉'];
  const lines  = sorted.map(([uid, rep], i) => {
    const u    = chat.userStats[uid];
    const nick = getNickname(chat, uid);
    const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
    return `${medals[i] || `${i+1}.`} ${mentionId(uid, name)} — <b>${rep}⭐</b>`;
  }).join('\n');
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)],
  ]);
  await safeEdit(ctx, `⭐ <b>Топ по репутации:</b>\n\n${lines}`, { parse_mode: 'HTML', ...kb });
});

bot.action(/^top_warns_(-?\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `topwarns_${ctx.match[1]}`, 'cooldown', 5))) return;
  await ctx.answerCbQuery('⚠️');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const sorted = Object.entries(chat.warns || {}).sort(([,a],[,b]) => b - a).slice(0, 10);
  if (!sorted.length) return ctx.answerCbQuery('Нет варнов', { show_alert: true });
  const lines = sorted.map(([uid, cnt], i) => {
    const u    = chat.userStats[uid];
    const nick = getNickname(chat, uid);
    const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
    return `${i+1}. ${mentionId(uid, name)} — <b>${cnt}⚠️</b>`;
  }).join('\n');
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)],
  ]);
  await safeEdit(ctx, `⚠️ <b>Топ по варнам:</b>\n\n${lines}`, { parse_mode: 'HTML', ...kb });
});

// ════════════════════════════════════════════════
//  ТОП КОМАНДА
// ════════════════════════════════════════════════
bot.command('top', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  const sorted = Object.entries(chat.userStats)
    .sort(([,a],[,b]) => b.messages - a.messages).slice(0, 10);
  if (!sorted.length) return ctx.reply('ℹ️ Нет данных.');
  const medals = ['🥇','🥈','🥉'];
  const lines  = sorted.map(([uid, u], i) => {
    const nick = getNickname(chat, uid);
    const name = nick || (u.username ? `@${u.username}` : (u.firstName || `ID:${uid}`));
    return `${medals[i] || `${i+1}.`} ${mentionId(uid, name)} — <b>${u.messages}</b>`;
  }).join('\n');
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('⭐ По репутации', `top_rep_${chatId}`),
     Markup.button.callback('⚠️ По варнам',   `top_warns_${chatId}`)],
  ]);
  await ctx.reply(`🏆 <b>Топ по сообщениям:</b>\n\n${lines}`, { parse_mode: 'HTML', ...kb });
});

// ════════════════════════════════════════════════
//  ЗАМЕТКИ
// ════════════════════════════════════════════════
bot.command('save', guardAdmin, async (ctx) => {
  const parts = ctx.message.text.split(/\s+/);
  const name  = parts[1];
  const value = parts.slice(2).join(' ').trim() || ctx.message.reply_to_message?.text;
  if (!name || !value)
    return ctx.reply('❌ Использование: /save [название] [текст] или ответь на сообщение.');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.notes) chat.notes = {};
  chat.notes[name.toLowerCase()] = value;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Заметка <b>#${esc(name)}</b> сохранена.`, { parse_mode: 'HTML' });
});

bot.command('get', async (ctx) => {
  const name = ctx.message.text.split(/\s+/)[1];
  if (!name) return ctx.reply('❌ Укажи название: /get [название]');
  const chat = DB.getChat(ctx.chat.id);
  const note = chat.notes?.[name.toLowerCase()];
  if (!note) return ctx.reply(`❌ Заметка <b>#${esc(name)}</b> не найдена.`, { parse_mode: 'HTML' });
  await ctx.reply(note, { parse_mode: 'HTML' });
});

bot.command('notes', async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  const keys = Object.keys(chat.notes || {});
  if (!keys.length) return ctx.reply('ℹ️ Заметок нет.');
  await ctx.reply(`📝 <b>Заметки:</b>\n\n${keys.map(k => `#${k}`).join('\n')}`, { parse_mode: 'HTML' });
});

bot.command('delnote', guardAdmin, async (ctx) => {
  const name = ctx.message.text.split(/\s+/)[1];
  if (!name) return ctx.reply('❌ Укажи название: /delnote [название]');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.notes?.[name.toLowerCase()]) return ctx.reply('❌ Заметка не найдена.');
  delete chat.notes[name.toLowerCase()];
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Заметка <b>#${esc(name)}</b> удалена.`, { parse_mode: 'HTML' });
});

bot.hears(/^#(\w+)$/, async (ctx) => {
  if (!ctx.chat) return;
  const note = DB.getChat(ctx.chat.id).notes?.[ctx.match[1].toLowerCase()];
  if (note) await ctx.reply(note, { parse_mode: 'HTML' });
});

// ════════════════════════════════════════════════
//  ФИЛЬТРЫ / БЛЭКЛИСТ
// ════════════════════════════════════════════════
bot.command('filter', guardAdmin, async (ctx) => {
  const parts   = ctx.message.text.split(/\s+/);
  const trigger = parts[1]?.toLowerCase();
  const resp    = parts.slice(2).join(' ').trim();
  if (!trigger || !resp) return ctx.reply('❌ /filter [слово] [ответ]');
  const chat = DB.getChat(ctx.chat.id);
  chat.filters[trigger] = resp;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Фильтр <b>${esc(trigger)}</b> добавлен.`, { parse_mode: 'HTML' });
});

bot.command('stopfilter', guardAdmin, async (ctx) => {
  const trigger = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!trigger) return ctx.reply('❌ /stopfilter [слово]');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.filters[trigger]) return ctx.reply('❌ Такого фильтра нет.');
  delete chat.filters[trigger];
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Фильтр <b>${esc(trigger)}</b> удалён.`, { parse_mode: 'HTML' });
});

bot.command('filters', async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  const keys = Object.keys(chat.filters || {});
  if (!keys.length) return ctx.reply('ℹ️ Фильтров нет.');
  await ctx.reply(`🔍 <b>Фильтры:</b>\n\n${keys.map(k => `• ${esc(k)}`).join('\n')}`, { parse_mode: 'HTML' });
});

bot.command('addblacklist', guardAdmin, async (ctx) => {
  const word = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!word) return ctx.reply('❌ /addblacklist [слово]');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.blacklist.includes(word)) { chat.blacklist.push(word); DB.saveChat(ctx.chat.id, chat); }
  await ctx.reply(`✅ <b>${esc(word)}</b> добавлено в блэклист.`, { parse_mode: 'HTML' });
});

bot.command('rmblacklist', guardAdmin, async (ctx) => {
  const word = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!word) return ctx.reply('❌ /rmblacklist [слово]');
  const chat = DB.getChat(ctx.chat.id);
  chat.blacklist = chat.blacklist.filter(w => w !== word);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ <b>${esc(word)}</b> удалено из блэклиста.`, { parse_mode: 'HTML' });
});

// ════════════════════════════════════════════════
//  INFO / CHATINFO / ID / RULES / POLL / REMIND
// ════════════════════════════════════════════════
bot.command('info', async (ctx) => {
  const target = await getTarget(ctx) || ctx.from;
  const chat   = DB.getChat(ctx.chat?.id || 0);
  const nick   = getNickname(chat, target.id);
  const rank   = ctx.chat ? await getEffectiveRank(ctx, target.id, ctx.chat.id) : 0;
  const lines  = [
    `👤 <b>Информация</b>`,
    `📛 Имя: ${mention(target, chat)}`,
    `🆔 ID: <code>${target.id}</code>`,
    target.username ? `📎 Username: @${esc(target.username)}` : null,
    nick  ? `🏷 Никнейм: <b>${nick}</b>`                          : null,
    rank > 0 ? `${RANK_EMOJI[rank]} Ранг: <b>${RANK_NAMES[rank]}</b>` : null,
  ].filter(Boolean).join('\n');
  await ctx.reply(lines, { parse_mode: 'HTML' });
});

bot.command('chatinfo', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  const s      = chat.stats;
  let count    = '?';
  try { count = await ctx.telegram.getChatMemberCount(chatId); } catch {}
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('🏆 Топ',         `menu_top_${chatId}`),
     Markup.button.callback('📊 Обновить',    `menu_chatstats_${chatId}`)],
    [Markup.button.callback('👮 Администраторы', `menu_admins_${chatId}`),
     Markup.button.callback('⚙️ Настройки',  `menu_settings_${chatId}`)],
  ]);
  await ctx.reply(
    `📊 <b>Статистика чата</b>\n\n` +
    `🏷 Название: <b>${esc(ctx.chat.title)}</b>\n` +
    `🆔 ID: <code>${chatId}</code>\n` +
    `👥 Участников: <b>${count}</b>\n` +
    `💬 Сообщений: <b>${s.messages}</b>\n` +
    `📥 Вступлений: <b>${s.joins}</b>\n` +
    `🚪 Ушли: <b>${s.leaves || 0}</b>\n` +
    `⚠️ Варнов: <b>${s.warns || 0}</b>\n` +
    `🔇 Мутов: <b>${s.mutes || 0}</b>\n` +
    `🔨 Банов: <b>${s.bans || 0}</b>\n` +
    `🔒 Чат: ${chat.settings.locked ? '🔒 закрыт' : '🔓 открыт'}\n` +
    `🔗 Антиссылки: ${chat.settings.antiLinks ? '✅' : '❌'}\n` +
    `🤖 Капча: ${chat.settings.captcha ? '✅' : '❌'}\n` +
    `🐌 Slowmode: ${chat.settings.slowMode ? fmtTime(chat.settings.slowMode) : 'выкл'}`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.command('id', async (ctx) => {
  const target = await getTarget(ctx) || ctx.from;
  await ctx.reply(
    `🆔 ID: <code>${target.id}</code>` +
    (ctx.chat?.id ? `\n💬 Chat ID: <code>${ctx.chat.id}</code>` : ''),
    { parse_mode: 'HTML' }
  );
});

bot.command('rules', async (ctx) => {
  const chatId = ctx.chat?.id || 0;
  const chat   = DB.getChat(chatId);
  const kb = Markup.inlineKeyboard([
    [Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);
  await ctx.reply(
    chat.settings.rules
      ? `📜 <b>Правила:</b>\n\n${chat.settings.rules}`
      : '📜 Правила не установлены. /setrules [текст]',
    { parse_mode: 'HTML', ...kb }
  );
});

bot.command('poll', guardAdmin, async (ctx) => {
  const lines = ctx.message.text.replace('/poll', '').trim().split('\n').filter(Boolean);
  if (lines.length < 3) return ctx.reply('❌ Формат:\n/poll Вопрос\nВариант 1\nВариант 2');
  await ctx.telegram.sendPoll(ctx.chat.id, lines[0], lines.slice(1, 11), {
    is_anonymous: false,
  }).catch(e => ctx.reply(`❌ ${e.message}`));
});

bot.command('remind', async (ctx) => {
  const lines = ctx.message.text.replace('/remind', '').trim().split('\n');
  const sec   = parseDurFromString(lines[0]);
  const msg   = lines.slice(1).join('\n').trim() || 'Напоминание!';
  if (!sec) return ctx.reply('❌ Укажи время:\n/remind 1 час\nТекст напоминания');
  await ctx.reply(`⏰ Напомню через ${fmtTime(sec)}.`);
  setTimeout(async () => {
    await ctx.reply(
      `⏰ <b>Напоминание!</b>\n\n${esc(msg)}\n\n👤 ${mention(ctx.from)}`,
      { parse_mode: 'HTML' }
    ).catch(() => {});
  }, sec * 1000);
});

// ════════════════════════════════════════════════
//  БОТ ДОБАВЛЕН В ЧАТ
// ════════════════════════════════════════════════
bot.on('my_chat_member', async (ctx) => {
  const { new_chat_member, chat } = ctx.myChatMember;
  if (!['member','administrator'].includes(new_chat_member.status)) return;
  if (chat.type === 'private') return;
  DB.getChat(chat.id);
  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('📋 Команды',      `menu_help_${chat.id}`),
      Markup.button.callback('⚙️ Настройки',   `menu_settings_${chat.id}`),
    ],
    [
      Markup.button.callback('📊 Статистика',   `menu_chatstats_${chat.id}`),
      Markup.button.callback('🏆 Топ',          `menu_top_${chat.id}`),
    ],
    [
      Markup.button.callback('👮 Администраторы', `menu_admins_${chat.id}`),
      Markup.button.callback('📜 Правила',        `menu_rules_${chat.id}`),
    ],
    [
      Markup.button.callback('🏷 Ранги',    `help_ranks_${chat.id}`),
      Markup.button.callback('📝 Заметки',  `help_notes_${chat.id}`),
    ],
  ]);
  await ctx.telegram.sendMessage(chat.id,
    `👋 Всем привет, <b>${esc(chat.title)}</b>!\n\n` +
    `Я <b>${BOT_NAME}</b> — помощник чата 🤖\n\n` +
    `<b>Умею:</b>\n` +
    `🛡 Модерация: бан, мут, варн, кик\n` +
    `🏷 Система рангов: 5 уровней\n` +
    `⚡ Антиспам и антифлуд\n` +
    `👤 Профили с никнеймами и репутацией\n` +
    `📊 Статистика и топ активности\n` +
    `📝 Заметки, фильтры, опросы\n` +
    `🔒 Блокировка чата, капча\n\n` +
    `👑 Владелец чата получает высший ранг автоматически\n\n` +
    `Сделай меня администратором для полной работы 🙏`,
    { parse_mode: 'HTML', ...kb }
  ).catch(() => {});
});

// ════════════════════════════════════════════════
//  ВХОД / ВЫХОД
// ════════════════════════════════════════════════
bot.on('chat_member', async (ctx) => {
  const { new_chat_member, old_chat_member, chat } = ctx.chatMember;
  const user    = new_chat_member.user;
  const isJoin  = ['member','restricted'].includes(new_chat_member.status) &&
                  ['left','kicked','banned'].includes(old_chat_member.status);
  const isLeave = new_chat_member.status === 'left';
  const chatData = DB.getChat(chat.id);

  if (isJoin) {
    chatData.stats.joins++;
    if (!chatData.userStats[user.id])
      chatData.userStats[user.id] = { messages: 0, warns: 0, rep: 0, firstName: user.first_name || '', username: user.username || '' };
    DB.saveChat(chat.id, chatData);

    if (chatData.settings.captcha) {
      const a = Math.floor(Math.random()*10)+1, b = Math.floor(Math.random()*10)+1;
      const ans = a + b;
      const opts = [ans, a+3, b+4, Math.abs(a-b)+1].sort(() => Math.random()-0.5);
      try {
        await ctx.telegram.restrictChatMember(chat.id, user.id, {
          permissions: { can_send_messages: false },
          until_date: Math.floor(Date.now()/1000) + 300,
        });
        spamMap[`captcha_${chat.id}_${user.id}`] = ans;
        const kb = Markup.inlineKeyboard(opts.map(n => Markup.button.callback(`${n}`, `captcha_${chat.id}_${user.id}_${n}`)), { columns: 4 });
        await ctx.telegram.sendMessage(chat.id,
          `🤖 ${mention(user, chatData)}, докажи что ты не робот!\n\n<b>${a} + ${b} = ?</b>\nЕсть 5 минут.`,
          { parse_mode: 'HTML', ...kb }
        );
        setTimeout(async () => {
          if (spamMap[`captcha_${chat.id}_${user.id}`] !== undefined) {
            delete spamMap[`captcha_${chat.id}_${user.id}`];
            try { await ctx.telegram.banChatMember(chat.id, user.id); } catch {}
          }
        }, 300000);
      } catch {}
      return;
    }

    const wText = (chatData.settings.welcome ||
      `👋 Добро пожаловать в <b>{chat}</b>, {mention}!\nПрочитай правила и веди себя хорошо 😊`)
      .replace('{mention}', mention(user, chatData))
      .replace('{name}',    esc(user.first_name))
      .replace('{chat}',    esc(chat.title));

    const kb = Markup.inlineKeyboard([
      [
        Markup.button.callback('📜 Правила',           `once_rules_${chat.id}_${user.id}`),
        Markup.button.callback('👤 Профиль',           `once_profile_${chat.id}_${user.id}`),
      ],
      [Markup.button.callback('✅ Прочитал(а) правила', `once_confirm_${chat.id}_${user.id}`)],
    ]);
    await ctx.telegram.sendMessage(chat.id, wText, { parse_mode: 'HTML', ...kb }).catch(() => {});
  }

  if (isLeave) {
    chatData.stats.leaves = (chatData.stats.leaves || 0) + 1;
    DB.saveChat(chat.id, chatData);
    const gText = (chatData.settings.goodbye || `👋 {name} покинул(а) чат. До свидания!`)
      .replace('{mention}', mention(user, chatData))
      .replace('{name}', esc(user.first_name));
    await ctx.telegram.sendMessage(chat.id, gText, { parse_mode: 'HTML' }).catch(() => {});
  }
});

// ════════════════════════════════════════════════
//  КАПЧА
// ════════════════════════════════════════════════
bot.action(/^captcha_(-?\d+)_(\d+)_(\d+)$/, async (ctx) => {
  const chatId = parseInt(ctx.match[1]);
  const userId = parseInt(ctx.match[2]);
  const chosen = parseInt(ctx.match[3]);
  if (ctx.from.id !== userId) return ctx.answerCbQuery('🚫 Эта капча не для тебя!', { show_alert: true });
  const correct = spamMap[`captcha_${chatId}_${userId}`];
  if (correct === undefined) return ctx.answerCbQuery('⏱ Время вышло.', { show_alert: true });
  if (chosen === correct) {
    delete spamMap[`captcha_${chatId}_${userId}`];
    try {
      await ctx.telegram.restrictChatMember(chatId, userId, {
        permissions: { can_send_messages: true, can_send_media_messages: true, can_send_other_messages: true, can_add_web_page_previews: true },
      });
      await ctx.editMessageText(`✅ ${mention(ctx.from)} прошёл(а) проверку. Добро пожаловать!`, { parse_mode: 'HTML' });
    } catch {}
    await ctx.answerCbQuery('✅ Верно!');
  } else {
    await ctx.answerCbQuery('❌ Неверно! Попробуй ещё.', { show_alert: true });
  }
});

// ════════════════════════════════════════════════
//  ОДНОРАЗОВЫЕ КНОПКИ ПРИВЕТСТВИЯ
// ════════════════════════════════════════════════
bot.action(/^once_rules_(-?\d+)_(\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `rules_${ctx.match[1]}_${ctx.match[2]}`, 'once'))) return;
  await ctx.answerCbQuery('📜');
  const chat = DB.getChat(parseInt(ctx.match[1]));
  await ctx.reply(
    chat.settings.rules ? `📜 <b>Правила:</b>\n\n${chat.settings.rules}` : '📜 Правила не установлены.',
    { parse_mode: 'HTML' }
  );
});

bot.action(/^once_profile_(-?\d+)_(\d+)$/, async (ctx) => {
  if (!(await btnGuard(ctx, `profile_${ctx.match[1]}_${ctx.match[2]}`, 'once'))) return;
  await ctx.answerCbQuery('👤');
  await renderProfile(ctx, ctx.from.id, parseInt(ctx.match[1]));
});

bot.action(/^once_confirm_(-?\d+)_(\d+)$/, async (ctx) => {
  const chatId  = parseInt(ctx.match[1]);
  const ownerId = parseInt(ctx.match[2]);
  if (ctx.from.id !== ownerId) return ctx.answerCbQuery('🚫 Эта кнопка только для вошедшего!', { show_alert: true });
  if (!(await btnGuard(ctx, `confirm_${chatId}_${ownerId}`, 'once'))) return;
  await ctx.answerCbQuery('✅ Добро пожаловать!');
  await ctx.reply(`✅ ${mention(ctx.from)} ознакомился(ась) с правилами!`, { parse_mode: 'HTML' }).catch(() => {});
  await ctx.editMessageReplyMarkup(Markup.inlineKeyboard([
    [Markup.button.callback('📜 Правила', `once_rules_${chatId}_${ownerId}`),
     Markup.button.callback('👤 Профиль', `once_profile_${chatId}_${ownerId}`)],
    [Markup.button.callback('☑️ Правила прочитаны', 'noop_done')],
  ]).reply_markup).catch(() => {});
});

// ════════════════════════════════════════════════
//  СЛУЖЕБНЫЕ
// ════════════════════════════════════════════════
bot.action('noop_done',  ctx => ctx.answerCbQuery('☑️').catch(() => {}));
bot.action('close_menu', async (ctx) => {
  await ctx.answerCbQuery('❌');
  await ctx.deleteMessage().catch(() => {});
});

// ════════════════════════════════════════════════
//  ЗАПУСК
// ════════════════════════════════════════════════
bot.launch({
  allowedUpdates: ['message','callback_query','chat_member','my_chat_member'],
}).then(() => {
  console.log(`🤖 ${BOT_NAME} запущен!`);
}).catch(e => console.error('Ошибка запуска:', e));

process.once('SIGINT',  () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
