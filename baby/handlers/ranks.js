'use strict';
const DB = require('./db');

const RANK_NAMES = {
  0: null,
  1: 'Младший модератор',
  2: 'Старший модератор',
  3: 'Младший админ',
  4: 'Главный админ',
  5: 'Владелец',
};
const RANK_EMOJI = { 0:'', 1:'🔵', 2:'🟢', 3:'🟡', 4:'🟠', 5:'👑' };
const RANK_PERMS = {
  0: [],
  1: ['warn'],
  2: ['warn','mute','kick','unmute'],
  3: ['warn','mute','kick','unmute','ban','unban','unwarn','warns','del','purge','pin','unpin'],
  4: ['warn','mute','kick','unmute','ban','unban','unwarn','warns','del','purge','pin','unpin',
      'addadmin','rmadmin','nickname','promote','demote'],
  5: ['warn','mute','kick','unmute','ban','unban','unwarn','warns','del','purge','pin','unpin',
      'addadmin','rmadmin','nickname','promote','demote',
      'settings','setwelcome','setgoodbye','setrules','lock','unlock','slowmode','antilinks','captcha'],
};

const getUserRank = (chat, userId) => (chat.ranks && chat.ranks[String(userId)]) || 0;
const setUserRank = (chat, userId, rank) => {
  if (!chat.ranks) chat.ranks = {};
  if (rank === 0) delete chat.ranks[String(userId)];
  else chat.ranks[String(userId)] = rank;
};

const isTgCreator = async (ctx, userId) => {
  try { const m = await ctx.telegram.getChatMember(ctx.chat.id, userId); return m.status === 'creator'; }
  catch { return false; }
};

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
    const rank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    return ctx.reply(
      `🚫 <b>Недостаточно прав.</b>\nТвой ранг: <b>${RANK_NAMES[rank] || 'нет'}</b>`,
      { parse_mode: 'HTML' }
    ).catch(() => {});
  }
  return next();
};

const guardOwner = async (ctx, next) => {
  if (!ctx.from || !ctx.chat) return;
  if (ctx.chat.type === 'private') return next();
  const rank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (rank < 5) return ctx.reply('🚫 <b>Только для Владельца чата.</b>', { parse_mode: 'HTML' }).catch(() => {});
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

module.exports = {
  RANK_NAMES, RANK_EMOJI, RANK_PERMS,
  getUserRank, setUserRank, isTgCreator,
  getEffectiveRank, hasPermission,
  guardPerm, guardOwner, isAdmin, guardAdmin, guardAdminCb, ownerStgGuard,
};
