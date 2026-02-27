'use strict';
const { state, tgClient } = require('./config');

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

const resolveUsername = async (username) => {
  if (!state.clientReady) return null;
  try {
    username = username.replace(/^@/, '');
    const result = await tgClient.invoke(
      new (require('telegram/tl').Api.contacts.ResolveUsername)({ username })
    );
    if (result.users && result.users.length > 0) return result.users[0];
    return null;
  } catch { return null; }
};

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
  if (state.clientReady) {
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


function fmt(n) {
  n = Number(n);
  if (isNaN(n)) return '0';
  const abs  = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e18)      return sign + (abs / 1e18).toFixed(2) + 'e+18';
  if (abs >= 1e15)      return sign + (abs / 1e15).toFixed(2) + 'e+15';
  if (abs >= 1e12)      return sign + (abs / 1e12).toFixed(2) + 'e+12';
  if (abs >= 1e9)       return sign + (abs / 1e9).toFixed(2)  + 'e+9';
  if (abs >= 1_000_000) return sign + (abs / 1_000_000).toFixed(2) + 'млн';
  if (abs >= 1_000)     return sign + (abs / 1_000).toFixed(1) + 'к';
  return sign + Number(abs).toLocaleString('ru-RU');
}

module.exports = {
  esc, getNickname, mention, mentionId, fmtTime,
  parseDurFromString, extractDurAndReason, safeEdit,
  resolveUsername, getTarget, getArgsAfterTarget, fmt,
};
