'use strict';
const { bot, Markup } = require('../config');
const DB    = require('../db');
const { mention, esc } = require('../utils');
const { spamMap }      = require('../middleware');
const { renderProfile } = require('./profile');

// ─── Вступление / уход ───────────────────────────────────────────
bot.on('chat_member', async (ctx) => {
  const { chat, new_chat_member, old_chat_member } = ctx.update.chat_member;
  const user     = new_chat_member.user;
  const isJoin   = ['member','restricted'].includes(new_chat_member.status) &&
                   ['left','kicked','banned'].includes(old_chat_member.status);
  const isLeave  = ['left','kicked'].includes(new_chat_member.status) &&
                   ['member','restricted','administrator','creator'].includes(old_chat_member.status);

  if (user.is_bot) return;

  const chatData = DB.getChat(chat.id);

  if (isJoin) {
    chatData.stats.joins = (chatData.stats.joins || 0) + 1;
    if (!chatData.userStats[user.id])
      chatData.userStats[user.id] = { messages: 0, warns: 0, rep: 0, firstName: user.first_name || '', username: user.username || '' };
    DB.saveChat(chat.id, chatData);

    // Капча
    if (chatData.settings.captcha) {
      const a   = Math.floor(Math.random() * 10) + 1;
      const b   = Math.floor(Math.random() * 10) + 1;
      const ans = a + b;
      const opts = [ans, a + 3, b + 4, Math.abs(a - b) + 1].sort(() => Math.random() - 0.5);
      try {
        await ctx.telegram.restrictChatMember(chat.id, user.id, {
          permissions: { can_send_messages: false },
          until_date: Math.floor(Date.now() / 1000) + 300,
        });
        spamMap[`captcha_${chat.id}_${user.id}`] = ans;
        const kb = Markup.inlineKeyboard(
          opts.map(n => Markup.button.callback(`${n}`, `captcha_${chat.id}_${user.id}_${n}`)),
          { columns: 4 }
        );
        await ctx.telegram.sendMessage(
          chat.id,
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

    // Приветствие
    const wText = (chatData.settings.welcome ||
      `👋 Добро пожаловать в <b>{chat}</b>, {mention}!\nПрочитай правила и веди себя хорошо 😊`)
      .replace('{mention}', mention(user, chatData))
      .replace('{name}',    esc(user.first_name))
      .replace('{chat}',    esc(chat.title));

    const kb = Markup.inlineKeyboard([
      [
        Markup.button.callback('📜 Правила',            `once_rules_${chat.id}_${user.id}`),
        Markup.button.callback('👤 Профиль',            `once_profile_${chat.id}_${user.id}`),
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
      .replace('{name}',    esc(user.first_name));
    await ctx.telegram.sendMessage(chat.id, gText, { parse_mode: 'HTML' }).catch(() => {});
  }
});

// ─── Капча — ответ на кнопку ────────────────────────────────────
bot.action(/^captcha_(-?\d+)_(\d+)_(\d+)$/, async (ctx) => {
  const chatId = parseInt(ctx.match[1]);
  const userId = parseInt(ctx.match[2]);
  const chosen = parseInt(ctx.match[3]);
  if (ctx.from.id !== userId)
    return ctx.answerCbQuery('🚫 Эта капча не для тебя!', { show_alert: true });
  const correct = spamMap[`captcha_${chatId}_${userId}`];
  if (correct === undefined)
    return ctx.answerCbQuery('⏱ Время вышло.', { show_alert: true });
  if (chosen === correct) {
    delete spamMap[`captcha_${chatId}_${userId}`];
    try {
      await ctx.telegram.restrictChatMember(chatId, userId, {
        permissions: {
          can_send_messages: true, can_send_media_messages: true,
          can_send_other_messages: true, can_add_web_page_previews: true,
        },
      });
      await ctx.editMessageText(
        `✅ ${mention(ctx.from)} прошёл(а) проверку. Добро пожаловать!`,
        { parse_mode: 'HTML' }
      );
    } catch {}
    await ctx.answerCbQuery('✅ Верно!');
  } else {
    await ctx.answerCbQuery('❌ Неверно! Попробуй ещё.', { show_alert: true });
  }
});

// ─── Одноразовые кнопки приветствия ─────────────────────────────
bot.action(/^once_rules_(-?\d+)_(\d+)$/, async (ctx) => {
  const { spamMap: sm } = require('../middleware');
  const key = `rules_${ctx.match[1]}_${ctx.match[2]}`;
  if (sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`]) {
    return ctx.answerCbQuery('⚠️ Ты уже нажал(а) эту кнопку!', { show_alert: true });
  }
  sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`] = Date.now();
  await ctx.answerCbQuery('📜');
  const chat = DB.getChat(parseInt(ctx.match[1]));
  await ctx.reply(
    chat.settings.rules ? `📜 <b>Правила:</b>\n\n${chat.settings.rules}` : '📜 Правила не установлены.',
    { parse_mode: 'HTML' }
  );
});

bot.action(/^once_profile_(-?\d+)_(\d+)$/, async (ctx) => {
  const { spamMap: sm } = require('../middleware');
  const key = `profile_${ctx.match[1]}_${ctx.match[2]}`;
  if (sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`]) {
    return ctx.answerCbQuery('⚠️ Ты уже нажал(а) эту кнопку!', { show_alert: true });
  }
  sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`] = Date.now();
  await ctx.answerCbQuery('👤');
  await renderProfile(ctx, ctx.from.id, parseInt(ctx.match[1]));
});

bot.action(/^once_confirm_(-?\d+)_(\d+)$/, async (ctx) => {
  const chatId  = parseInt(ctx.match[1]);
  const ownerId = parseInt(ctx.match[2]);
  if (ctx.from.id !== ownerId)
    return ctx.answerCbQuery('🚫 Эта кнопка только для вошедшего!', { show_alert: true });
  const { spamMap: sm } = require('../middleware');
  const key = `confirm_${chatId}_${ownerId}`;
  if (sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`]) {
    return ctx.answerCbQuery('⚠️ Ты уже нажал(а) эту кнопку!', { show_alert: true });
  }
  sm[`btn_${ctx.chat?.id || 'private'}_${ctx.from.id}_${key}`] = Date.now();
  await ctx.answerCbQuery('✅ Добро пожаловать!');
  await ctx.reply(`✅ ${mention(ctx.from)} ознакомился(ась) с правилами!`, { parse_mode: 'HTML' }).catch(() => {});
  await ctx.editMessageReplyMarkup(Markup.inlineKeyboard([
    [
      Markup.button.callback('📜 Правила', `once_rules_${chatId}_${ownerId}`),
      Markup.button.callback('👤 Профиль', `once_profile_${chatId}_${ownerId}`),
    ],
    [Markup.button.callback('☑️ Правила прочитаны', 'noop_done')],
  ]).reply_markup).catch(() => {});
});

// ─── Служебные кнопки ────────────────────────────────────────────
bot.action('noop_done',  ctx => ctx.answerCbQuery('☑️').catch(() => {}));
bot.action('close_menu', async (ctx) => {
  await ctx.answerCbQuery('❌');
  await ctx.deleteMessage().catch(() => {});
});

// ─── ЛС — приветствие когда пишут боту в личку ───────────────────
bot.on('message', async (ctx, next) => {
  if (!ctx.chat || ctx.chat.type !== 'private') return next();
  if (ctx.message?.text?.startsWith('/')) return next();

  const BOT_OWNER_ID = 8493792041;

  // Для остальных — стандартное приветствие
  await ctx.reply(
    `👋 Привет, ${ctx.from.first_name}!\n\n` +
    `Я <b>marjehelper</b> — бот для управления чатом.\n\n` +
    `📋 <b>Что я умею:</b>\n` +
    `• Модерация (бан, мут, кик, варн)\n` +
    `• Система рангов администраторов\n` +
    `• Профили и репутация\n` +
    `• 🎰 Казино с внутриигровой валютой\n` +
    `• Заметки, фильтры, блэклист\n` +
    `• Капча при вступлении\n` +
    `• РП команды и многое другое!\n\n` +
    `➕ Добавь меня в свой чат и напиши /help`,
    { parse_mode: 'HTML',
      ...require('../config').Markup.inlineKeyboard([
        [require('../config').Markup.button.url('➕ Добавить в чат', `https://t.me/marjehelper?startgroup=true`)],
        [require('../config').Markup.button.callback('📋 Команды', 'help_private')],
      ])
    }
  );
  return next();
});

bot.action('help_private', async (ctx) => {
  await ctx.answerCbQuery('📋');
  await ctx.reply(
    `📋 <b>Основные команды:</b>\n\n` +
    `<b>Модерация:</b>\n` +
    `/ban /unban /kick /mute /unmute /warn\n\n` +
    `<b>Казино:</b>\n` +
    `/б — баланс\n/казино СУММА — играть\n/активировать КОД — промокод\n\n` +
    `<b>Профиль:</b>\n` +
    `/profile /rep /setbio\n\n` +
    `<b>Чат:</b>\n` +
    `/top /chatinfo /rules /notes /help`,
    { parse_mode: 'HTML' }
  );
});

// ─── Бот добавлен в чат ───────────────────────────────────────────
bot.on('my_chat_member', async (ctx) => {
  const { chat, new_chat_member, old_chat_member } = ctx.update.my_chat_member;
  const isAdded = ['member','administrator'].includes(new_chat_member.status) &&
                  ['left','kicked'].includes(old_chat_member.status);
  if (!isAdded) return;

  await ctx.telegram.sendMessage(
    chat.id,
    `👋 Привет всем! Я <b>marjehelper</b> — бот для управления чатом.\n\n` +
    `📋 <b>Что я умею:</b>\n` +
    `• Модерация (бан, мут, кик, варн)\n` +
    `• Система рангов администраторов\n` +
    `• Профили и репутация\n` +
    `• 🎰 Казино с внутриигровой валютой\n` +
    `• 🏦 Банк, 💎 Крипто-кошелёк, 🏢 Бизнес\n` +
    `• Заметки, фильтры, блэклист\n` +
    `• Капча при вступлении\n` +
    `• РП команды и многое другое!\n\n` +
    `Напиши /help чтобы увидеть все команды 👇`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('📋 Команды', 'help_inline')],
        [Markup.button.url('➕ Добавить в другой чат', `https://t.me/marjehelper?startgroup=true`)],
      ])
    }
  ).catch(() => {});
});
