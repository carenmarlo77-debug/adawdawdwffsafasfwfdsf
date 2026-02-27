'use strict';
const { bot, Markup } = require('../config');
const DB = require('../db');
const { fmtTime, safeEdit, esc } = require('../utils');
const { guardOwner, ownerStgGuard, getEffectiveRank } = require('../ranks');

// ─── Функция рендера меню настроек ───────────────────────────────
const sendSettingsMenu = async (ctx, chatId, edit = true) => {
  const rank = await getEffectiveRank(ctx, ctx.from.id, chatId);
  if (rank < 5) {
    const msg = '🚫 <b>Настройки доступны только Владельцу.</b>';
    return edit
      ? safeEdit(ctx, msg, { parse_mode: 'HTML' })
      : ctx.reply(msg, { parse_mode: 'HTML' });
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
    [
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
      Markup.button.callback('❌ Закрыть', 'close_menu'),
    ],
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

module.exports = { sendSettingsMenu };

// ─── Команды настроек (только Владелец) ───────────────────────────
bot.command('settings', guardOwner, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private')
    return ctx.reply('ℹ️ Только для групп.');
  await sendSettingsMenu(ctx, ctx.chat.id, false);
});

bot.command('lock', guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.locked = true;
  DB.saveChat(ctx.chat.id, chat);
  try {
    await ctx.telegram.setChatPermissions(ctx.chat.id, {
      can_send_messages: false, can_send_media_messages: false,
      can_send_other_messages: false, can_add_web_page_previews: false,
    });
  } catch {}
  await ctx.reply('🔒 <b>Чат заблокирован.</b>', { parse_mode: 'HTML' });
});

bot.command('unlock', guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.locked = false;
  DB.saveChat(ctx.chat.id, chat);
  try {
    await ctx.telegram.setChatPermissions(ctx.chat.id, {
      can_send_messages: true, can_send_media_messages: true,
      can_send_other_messages: true, can_add_web_page_previews: true,
    });
  } catch {}
  await ctx.reply('🔓 <b>Чат разблокирован.</b>', { parse_mode: 'HTML' });
});

bot.command('antilinks', guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.antiLinks = !chat.settings.antiLinks;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`🔗 Антиссылки: ${chat.settings.antiLinks ? '✅ вкл' : '❌ выкл'}`);
});

bot.command('captcha', guardOwner, async (ctx) => {
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.captcha = !chat.settings.captcha;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`🤖 Капча: ${chat.settings.captcha ? '✅ вкл' : '❌ выкл'}`);
});

bot.command('slowmode', guardOwner, async (ctx) => {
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

bot.command('setrules', guardOwner, async (ctx) => {
  const val = ctx.message.text.replace('/setrules', '').trim();
  if (!val) return ctx.reply('❌ Укажи текст правил.');
  const chat = DB.getChat(ctx.chat.id);
  chat.settings.rules = val;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply('✅ Правила установлены.');
});

// ─── Callback-кнопки настроек ─────────────────────────────────────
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
