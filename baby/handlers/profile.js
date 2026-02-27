'use strict';
const { bot, Markup } = require('../config');
const DB = require('../db');
const { mention, mentionId, esc, getNickname, getTarget, resolveUsername, fmt, fmtTime } = require('../utils');
const { getEffectiveRank, RANK_NAMES, RANK_EMOJI } = require('../ranks');
const { pendingEdit, spamMap } = require('../middleware');
const { generateProfileCard } = require('../profileCard');

// ─── РЕНДЕР ПРОФИЛЯ ─────────────────────────────────────────────
const renderProfile = async (ctx, userId, chatId) => {
  const chat    = DB.getChat(chatId);
  const profile = DB.getProfile(userId);
  const u       = chat.userStats[String(userId)] || {};

  const globalNick  = profile.nickname || null;
  const chatNick    = getNickname(chat, userId);
  const nick        = globalNick || chatNick;
  const displayName = nick || (u.username ? `@${u.username}` : (u.firstName || `ID:${userId}`));

  const rank    = await getEffectiveRank(ctx, userId, chatId);
  const warns   = chat.warns?.[String(userId)] || 0;
  const warnMax = chat.settings?.warnMax || 3;
  const rep     = chat.reputation?.[String(userId)] || 0;
  const msgs    = u.messages || 0;
  const bal     = DB.getBalance(userId);
  const bank    = DB.getBankBalance(userId);
  const biz     = DB.getBusiness(userId);

  const regDate = profile.registeredAt
    ? new Date(profile.registeredAt).toLocaleDateString('ru-RU', { day:'2-digit', month:'2-digit', year:'numeric' })
    : 'Неизвестно';

  // Крипта
  let cryptoLine = 'пусто';
  try {
    const { getCryptoWallet } = require('./crypto');
    const wallet = getCryptoWallet(userId);
    const coins  = ['TON','USDT','BTC'].filter(c => (wallet[c] || 0) > 0);
    if (coins.length) cryptoLine = coins.map(c => `${c}: ${wallet[c]}`).join(', ');
  } catch {}

  // Текст как был
  let text = `👤 <b>Профиль</b> — ${mention({ id: userId, first_name: displayName })}\n\n`;

  if (profile.bio)
    text += `<blockquote>📝 ${profile.bio}</blockquote>\n\n`;

  text += `<blockquote>📅 Дата регистрации: ${regDate}</blockquote>\n\n`;

  text +=
    `${RANK_EMOJI[rank] || '▫️'} <b>[${rank}] Ранг:</b> ${RANK_NAMES[rank] || 'нет'}\n` +
    `💬 <b>Сообщений:</b> ${msgs}\n` +
    `⭐ <b>Репутация:</b> ${rep}\n` +
    `⚠️ <b>Варны:</b> ${warns}/${warnMax}\n` +
    `💰 <b>Баланс:</b> ${fmt(bal)}₽\n` +
    `🏦 <b>В банке:</b> ${fmt(bank)}₽\n` +
    `👛 <b>В крипто-кошельке:</b> ${cryptoLine}`;

  if (biz)
    text += `\n🏢 <b>Бизнес:</b> ур. ${biz.level} | терр. ${biz.territory}`;

  // Аватарка
  let avatarUrl = null;
  try {
    const photos = await ctx.telegram.getUserProfilePhotos(userId, { limit: 1 });
    if (photos.total_count > 0) {
      const fileId = photos.photos[0][0].file_id;
      const file   = await ctx.telegram.getFile(fileId);
      const token  = process.env.BOT_TOKEN || require('../config').token;
      avatarUrl    = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
    }
  } catch {}

  // Генерация карточки (включая dailyMessages)
  let imageBuffer = null;
  try {
    imageBuffer = await generateProfileCard({
      userId,
      displayName,
      rank,
      rankEmoji:     RANK_EMOJI[rank] || '▫️',
      rankName:      RANK_NAMES[rank] || 'нет',
      bio:           profile.bio || '',
      regDate,
      messages:      msgs,
      rep,
      warns,
      warnMax,
      balance:       bal,
      bank,
      biz:           biz || null,
      crypto:        cryptoLine,
      dailyMessages: u.dailyMessages || {},
    }, avatarUrl);
  } catch (e) {
    console.error('profileCard error:', e);
  }

  const isOwn = ctx.from?.id === userId;
  const replyOpts = {
    caption: text,
    parse_mode: 'HTML',
  };
  if (isOwn) replyOpts.reply_markup = Markup.inlineKeyboard([
    [Markup.button.callback('🗒️ Описание', `set_bio_${userId}`)],
  ]).reply_markup;

  if (imageBuffer) {
    await ctx.replyWithPhoto({ source: imageBuffer, filename: 'profile.png' }, replyOpts);
  } else {
    await ctx.reply(text, replyOpts);
  }
};

// ─── КОМАНДЫ ────────────────────────────────────────────────────
bot.command('profile', async (ctx) => {
  if (!ctx.chat) return;
  const target = await getTarget(ctx) || ctx.from;
  await renderProfile(ctx, target.id, ctx.chat.id);
});

bot.command('mystats', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  await renderProfile(ctx, ctx.from.id, ctx.chat.id);
});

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

// ─── НИК (глобальный) и всё остальное как было ─────────────────
bot.hears(/^\+ник\s+(.+)/i, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const args = ctx.message.text.replace(/^\+ник\s+/i, '').trim().split(/\s+/);
  let targetUser = ctx.message.reply_to_message?.from || null;
  let nickValue;

  if (!targetUser && args[0]?.startsWith('@')) {
    const resolved = await resolveUsername(args[0]);
    if (resolved) targetUser = {
      id:         resolved.id.toJSNumber ? resolved.id.toJSNumber() : Number(resolved.id),
      first_name: resolved.firstName || args[0],
      username:   resolved.username  || args[0],
    };
    nickValue = args.slice(1).join(' ').trim();
  } else if (targetUser) {
    nickValue = args.join(' ').trim();
  } else {
    targetUser = ctx.from;
    nickValue  = args.join(' ').trim();
  }

  if (!nickValue) return ctx.reply('❌ Укажи никнейм. Пример: +ник чурка');

  const isSelf = targetUser.id === ctx.from.id;
  if (!isSelf) {
    const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    if (myRank < 4) return ctx.reply('🚫 Ставить ник другим — только <b>Главный админ</b> и выше.', { parse_mode: 'HTML' });
  }

  if (['убрать','удалить'].includes(nickValue.toLowerCase())) {
    DB.setProfile(targetUser.id, { nickname: '' });
    const chat = DB.getChat(ctx.chat.id);
    if (!chat.nicknames) chat.nicknames = {};
    delete chat.nicknames[String(targetUser.id)];
    DB.saveChat(ctx.chat.id, chat);
    return ctx.reply(`✅ Никнейм удалён у ${mentionId(targetUser.id, targetUser.first_name)}.`, { parse_mode: 'HTML' });
  }

  const safeNick = esc(nickValue.slice(0, 32));
  DB.setProfile(targetUser.id, { nickname: safeNick });
  await ctx.reply(
    `✅ Никнейм установлен глобально!\n👤 ${mentionId(targetUser.id, targetUser.first_name)} → <b>${safeNick}</b>`,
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
      id:         resolved.id.toJSNumber ? resolved.id.toJSNumber() : Number(resolved.id),
      first_name: resolved.firstName || parts[1],
    };
    nickValue = parts.slice(2).join(' ').trim();
  } else if (targetUser) {
    nickValue = parts.slice(1).join(' ').trim();
  } else {
    targetUser = ctx.from;
    nickValue  = parts.slice(1).join(' ').trim();
  }

  if (!nickValue) return ctx.reply('❌ Укажи никнейм: /nickname имя');

  const isSelf = targetUser.id === ctx.from.id;
  if (!isSelf) {
    const myRank = await getEffectiveRank(ctx, ctx.from.id, ctx.chat.id);
    if (myRank < 4) return ctx.reply('🚫 Только <b>Главный админ</b> и выше.', { parse_mode: 'HTML' });
  }

  if (['убрать','удалить'].includes(nickValue.toLowerCase())) {
    DB.setProfile(targetUser.id, { nickname: '' });
    return ctx.reply('✅ Никнейм удалён.');
  }

  const safeNick = esc(nickValue.slice(0, 32));
  DB.setProfile(targetUser.id, { nickname: safeNick });
  await ctx.reply(`✅ ${mentionId(targetUser.id, targetUser.first_name)} → <b>${safeNick}</b>`, { parse_mode: 'HTML' });
});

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

bot.hears(/^\/?(кто\s+ты)(@\w+)?(\s+(.+))?$/i, async (ctx) => {
  if (!ctx.chat) return;
  const reply = ctx.message?.reply_to_message;
  let target  = null;

  if (reply?.from && !reply.from.is_bot) {
    target = reply.from;
  } else {
    const parts = ctx.message.text.trim().split(/\s+/);
    const arg   = parts[2];
    if (arg?.startsWith('@')) {
      try {
        const m = await ctx.telegram.getChatMember(ctx.chat.id, arg.replace('@', ''));
        target  = m.user;
      } catch {}
    }
  }

  if (!target) target = ctx.from;
  await renderProfile(ctx, target.id, ctx.chat.id);
});

bot.action(/^set_bio_(\d+)$/, async (ctx) => {
  const userId = parseInt(ctx.match[1]);
  if (ctx.from.id !== userId)
    return ctx.answerCbQuery('🚫 Это не твой профиль!', { show_alert: true });

  await ctx.answerCbQuery('🗒️');
  pendingEdit[ctx.from.id] = { field: 'bio' };

  await ctx.reply(
    '✏️ Введи новое описание профиля (до 200 символов):\n\nДля отмены напиши /cancel',
    { parse_mode: 'HTML' }
  );
});

module.exports = { renderProfile };
