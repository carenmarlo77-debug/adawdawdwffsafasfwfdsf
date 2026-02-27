'use strict';
const { bot }    = require('../config');
const DB         = require('../db');
const { mention, esc, fmtTime, extractDurAndReason, getTarget, getArgsAfterTarget } = require('../utils');
const { guardPerm, guardAdmin, getEffectiveRank, getUserRank, setUserRank, isTgCreator, RANK_NAMES, RANK_EMOJI } = require('../ranks');

bot.command('ban', guardPerm('ban'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /ban @user [время]\n<причина>');
  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank) return ctx.reply('🚫 Нельзя банить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });
  const { duration, reason } = extractDurAndReason(getArgsAfterTarget(ctx));
  const chat = DB.getChat(ctx.chat.id);
  try {
    const opts = { revoke_messages: false };
    if (duration > 0) opts.until_date = Math.floor(Date.now() / 1000) + duration;
    await ctx.telegram.banChatMember(ctx.chat.id, target.id, opts);
    chat.stats.bans = (chat.stats.bans || 0) + 1;
    DB.saveChat(ctx.chat.id, chat);
    await ctx.reply(
      `🔨 <b>Бан</b>\n\n👤 Пользователь: ${mention(target, chat)}\n⏳ Срок: <b>${duration > 0 ? fmtTime(duration) : 'навсегда'}</b>\n📋 Причина: ${esc(reason)}\n👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ Не удалось забанить: ${e.message}`); }
});

bot.command('unban', guardPerm('unban'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /unban @user');
  const chat = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.unbanChatMember(ctx.chat.id, target.id, { only_if_banned: true });
    await ctx.reply(`✅ <b>Разбан</b>\n\n👤 ${mention(target, chat)}\n👮 ${mention(ctx.from, chat)}`, { parse_mode: 'HTML' });
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('kick', guardPerm('kick'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /kick @user');
  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank) return ctx.reply('🚫 Нельзя кикнуть пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });
  const reason = getArgsAfterTarget(ctx) || 'Не указана';
  const chat   = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.banChatMember(ctx.chat.id, target.id);
    await ctx.telegram.unbanChatMember(ctx.chat.id, target.id);
    await ctx.reply(
      `👟 <b>Кик</b>\n\n👤 Пользователь: ${mention(target, chat)}\n📋 Причина: ${esc(reason)}\n👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('mute', guardPerm('mute'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /mute @user [время]\n<причина>');
  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank) return ctx.reply('🚫 Нельзя мутить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });
  const { duration, reason } = extractDurAndReason(getArgsAfterTarget(ctx));
  const chat = DB.getChat(ctx.chat.id);
  try {
    const opts = { permissions: { can_send_messages: false } };
    if (duration > 0) opts.until_date = Math.floor(Date.now() / 1000) + duration;
    await ctx.telegram.restrictChatMember(ctx.chat.id, target.id, opts);
    chat.stats.mutes = (chat.stats.mutes || 0) + 1;
    DB.saveChat(ctx.chat.id, chat);
    await ctx.reply(
      `🔇 <b>Мут</b>\n\n👤 Пользователь: ${mention(target, chat)}\n⏳ Срок: <b>${duration > 0 ? fmtTime(duration) : 'навсегда'}</b>\n📋 Причина: ${esc(reason)}\n👮 Администратор: ${mention(ctx.from, chat)}`,
      { parse_mode: 'HTML' }
    );
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('unmute', guardPerm('unmute'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /unmute @user');
  const chat = DB.getChat(ctx.chat.id);
  try {
    await ctx.telegram.restrictChatMember(ctx.chat.id, target.id, {
      permissions: { can_send_messages: true, can_send_media_messages: true, can_send_other_messages: true, can_add_web_page_previews: true },
    });
    await ctx.reply(`🔊 <b>Размут</b>\n\n👤 ${mention(target, chat)}\n👮 ${mention(ctx.from, chat)}`, { parse_mode: 'HTML' });
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('warn', guardPerm('warn'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /warn @user\n<причина>');
  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const targetRank = await getEffectiveRank(ctx, target.id, ctx.chat.id);
  if (targetRank >= myRank) return ctx.reply('🚫 Нельзя варнить пользователя с рангом не ниже твоего.', { parse_mode: 'HTML' });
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
    `⚠️ <b>Варн</b> [${warnCount}/${warnMax}]\n\n👤 Пользователь: ${mention(target, chat)}\n📋 Причина: ${esc(reason)}\n👮 Администратор: ${mention(ctx.from, chat)}${extra}`,
    { parse_mode: 'HTML' }
  );
});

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
  await ctx.reply(`✅ <b>Варн снят</b>\n\n👤 ${mention(target, chat)}\n📊 Варны: <b>${chat.warns[uid]}/${warnMax}</b>`, { parse_mode: 'HTML' });
});

bot.command('warns', guardPerm('warns'), async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const target  = await getTarget(ctx) || ctx.from;
  const chat    = DB.getChat(ctx.chat.id);
  const uid     = String(target.id);
  const count   = chat.warns?.[uid] || 0;
  const warnMax = chat.settings.warnMax || 3;
  await ctx.reply(`⚠️ <b>Варны</b>\n\n👤 ${mention(target, chat)}\n📊 <b>${count}/${warnMax}</b>`, { parse_mode: 'HTML' });
});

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
  try { await ctx.telegram.pinChatMessage(ctx.chat.id, reply.message_id); await ctx.reply('📌 Сообщение закреплено.'); }
  catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('unpin', guardPerm('unpin'), async (ctx) => {
  try { await ctx.telegram.unpinChatMessage(ctx.chat.id); await ctx.reply('📌 Сообщение откреплено.'); }
  catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

bot.command('promote', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (myRank < 4) return ctx.reply('🚫 <b>Повышать может только Главный админ или Владелец.</b>', { parse_mode: 'HTML' });
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /promote @user [1-5]');
  if (target.id === ctx.from.id) return ctx.reply('❌ Нельзя повышать самого себя.');
  if (await isTgCreator(ctx, target.id)) return ctx.reply('❌ Это Telegram-владелец чата, его ранг менять нельзя.');
  const chat        = DB.getChat(ctx.chat.id);
  const currentRank = getUserRank(chat, target.id);
  const argsText    = getArgsAfterTarget(ctx);
  const levelArg    = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;
  let newRank = (!isNaN(levelArg) && levelArg >= 1 && levelArg <= 5) ? levelArg : Math.min(currentRank + 1, 5);
  if (myRank < 5 && newRank >= myRank) return ctx.reply(`🚫 Нельзя выдать ранг <b>${RANK_NAMES[newRank]}</b> — он равен или выше твоего.`, { parse_mode: 'HTML' });
  if (newRank === currentRank) return ctx.reply(`ℹ️ Пользователь уже имеет ранг <b>${RANK_NAMES[currentRank]}</b>.`, { parse_mode: 'HTML' });
  setUserRank(chat, target.id, newRank);
  if (!chat.userStats[String(target.id)])
    chat.userStats[String(target.id)] = { messages: 0, warns: 0, rep: 0, firstName: target.first_name || '', username: target.username || '' };
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`${RANK_EMOJI[newRank]} <b>Ранг присвоен!</b>\n\n👤 Пользователь: ${mention(target, chat)}\n📊 Новый ранг: <b>${RANK_NAMES[newRank]}</b>\n📋 Предыдущий ранг: <b>${RANK_NAMES[currentRank] || 'нет'}</b>\n👮 Выдал: ${mention(ctx.from, chat)}`, { parse_mode: 'HTML' });
});

bot.command('demote', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  if (myRank < 4) return ctx.reply('🚫 <b>Понижать может только Главный админ или Владелец.</b>', { parse_mode: 'HTML' });
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /demote @user [0-4]');
  if (target.id === ctx.from.id) return ctx.reply('❌ Нельзя понижать самого себя.');
  if (await isTgCreator(ctx, target.id)) return ctx.reply('❌ Это Telegram-владелец чата, его ранг менять нельзя.');
  const chat        = DB.getChat(ctx.chat.id);
  const currentRank = getUserRank(chat, target.id);
  const argsText    = getArgsAfterTarget(ctx);
  const levelArg    = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;
  let newRank = (!isNaN(levelArg) && levelArg >= 0 && levelArg <= 4) ? levelArg : Math.max(currentRank - 1, 0);
  if (myRank < 5 && currentRank >= myRank) return ctx.reply(`🚫 Нельзя понизить пользователя с рангом <b>${RANK_NAMES[currentRank]}</b>.`, { parse_mode: 'HTML' });
  if (newRank === currentRank) return ctx.reply(`ℹ️ Ранг не изменился: <b>${RANK_NAMES[currentRank] || 'нет'}</b>.`, { parse_mode: 'HTML' });
  setUserRank(chat, target.id, newRank);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`🔻 <b>Ранг снижен!</b>\n\n👤 Пользователь: ${mention(target, chat)}\n📊 Новый ранг: <b>${RANK_NAMES[newRank] || 'нет'}</b>\n📋 Предыдущий ранг: <b>${RANK_NAMES[currentRank] || 'нет'}</b>\n👮 Понизил: ${mention(ctx.from, chat)}`, { parse_mode: 'HTML' });
});

bot.command('addadmin', guardPerm('addadmin'), async (ctx) => {
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /addadmin @user [1-5]');
  const myRank   = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const argsText = getArgsAfterTarget(ctx);
  const levelArg = argsText ? parseInt(argsText.trim().split(/\s+/)[0]) : NaN;
  let newRank    = (!isNaN(levelArg) && levelArg >= 1 && levelArg <= 5) ? levelArg : 1;
  if (myRank < 5 && newRank >= myRank) return ctx.reply('🚫 Нельзя выдать ранг выше своего.');
  const chat = DB.getChat(ctx.chat.id);
  setUserRank(chat, target.id, newRank);
  if (!chat.userStats[String(target.id)])
    chat.userStats[String(target.id)] = { messages: 0, warns: 0, rep: 0, firstName: target.first_name || '', username: target.username || '' };
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`${RANK_EMOJI[newRank]} <b>Ранг выдан!</b>\n👤 ${mention(target, chat)}\n📊 Ранг: <b>${RANK_NAMES[newRank]}</b>`, { parse_mode: 'HTML' });
});

bot.command('rmadmin', guardPerm('rmadmin'), async (ctx) => {
  const target = await getTarget(ctx);
  if (!target) return ctx.reply('❌ Укажи пользователя: /rmadmin @user');
  const myRank     = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
  const chat       = DB.getChat(ctx.chat.id);
  const targetRank = getUserRank(chat, target.id);
  if (myRank < 5 && targetRank >= myRank) return ctx.reply('🚫 Нельзя снять ранг у пользователя с рангом не ниже твоего.');
  setUserRank(chat, target.id, 0);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ <b>Ранг снят:</b> ${mention(target, chat)}`, { parse_mode: 'HTML' });
});

bot.command('botadmins', guardAdmin, async (ctx) => {
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  if (!chat.ranks || !Object.keys(chat.ranks).length) return ctx.reply('ℹ️ Нет назначенных рангов.');
  const lines = [];
  for (const [uid, rank] of Object.entries(chat.ranks)) {
    if (rank < 1) continue;
    const u    = chat.userStats[uid];
    const { getNickname, mentionId: mId, esc: e } = require('../utils');
    const nick = getNickname(chat, uid);
    const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
    lines.push(`${RANK_EMOJI[rank]} ${mId(uid, name)} — <b>${RANK_NAMES[rank]}</b>`);
  }
  if (!lines.length) return ctx.reply('ℹ️ Нет назначенных рангов.');
  await ctx.reply(`👮 <b>Ранги в боте:</b>\n\n${lines.join('\n')}`, { parse_mode: 'HTML' });
});

bot.command('whoadmin', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return ctx.reply('ℹ️ Только для групп.');
  const chatId = ctx.chat.id;
  const chat   = DB.getChat(chatId);
  const { getNickname, mentionId: mId, esc: e } = require('../utils');
  const { Markup } = require('../config');
  let tgAdmins = [];
  try { tgAdmins = await ctx.telegram.getChatAdministrators(chatId); } catch {}
  const byRank = { 5: [], 4: [], 3: [], 2: [], 1: [] };
  for (const a of tgAdmins) {
    if (a.user.is_bot) continue;
    if (a.status === 'creator') {
      const nick = getNickname(chat, a.user.id);
      const name = nick || (a.user.username ? `@${a.user.username}` : a.user.first_name);
      byRank[5].push(`<a href="tg://user?id=${a.user.id}">${e(name)}</a>`);
    }
  }
  if (chat.ranks) {
    for (const [uid, rank] of Object.entries(chat.ranks)) {
      if (rank < 1 || rank > 5) continue;
      const u    = chat.userStats[uid];
      const nick = getNickname(chat, uid);
      const name = nick || (u?.username ? `@${u.username}` : (u?.firstName || `ID:${uid}`));
      if (rank < 5) byRank[rank].push(`<a href="tg://user?id=${uid}">${e(name)}</a>`);
    }
  }
  const lines = [`👮 <b>Администраторы ${e(ctx.chat.title)}:</b>\n`];
  if (byRank[5].length) lines.push(`👑 <b>Владелец:</b>\n${byRank[5].join('\n')}`);
  if (byRank[4].length) lines.push(`🟠 <b>Главный админ:</b>\n${byRank[4].join('\n')}`);
  if (byRank[3].length) lines.push(`🟡 <b>Младший админ:</b>\n${byRank[3].join('\n')}`);
  if (byRank[2].length) lines.push(`🟢 <b>Старший модератор:</b>\n${byRank[2].join('\n')}`);
  if (byRank[1].length) lines.push(`🔵 <b>Младший модератор:</b>\n${byRank[1].join('\n')}`);
  if (lines.length === 1) lines.push('<i>Назначенных рангов нет.</i>');
  const kb = Markup.inlineKeyboard([[Markup.button.callback('❌ Закрыть', 'close_menu')]]);
  await ctx.reply(lines.join('\n\n'), { parse_mode: 'HTML', ...kb });
});
