'use strict';
const { bot, Markup, BOT_NAME } = require('../config');
const DB = require('../db');
const { mention, mentionId, esc, getNickname, fmtTime, getTarget, safeEdit } = require('../utils');
const { guardAdmin, guardOwner, getEffectiveRank, RANK_NAMES, RANK_EMOJI, isAdmin } = require('../ranks');
const { spamMap } = require('../middleware');
const { renderProfile } = require('./profile');
const { sendSettingsMenu } = require('./settings');

// ─── Кнопка-охранник (once / cooldown) ───────────────────────────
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

// ─── /id ──────────────────────────────────────────────────────────
bot.command('id', async (ctx) => {
  const reply = ctx.message?.reply_to_message;
  if (reply?.from) {
    return ctx.reply(
      `👤 ID: <code>${reply.from.id}</code>\n📛 ${esc(reply.from.first_name)}`,
      { parse_mode: 'HTML' }
    );
  }
  await ctx.reply(
    `👤 Твой ID: <code>${ctx.from.id}</code>\n💬 ID чата: <code>${ctx.chat.id}</code>`,
    { parse_mode: 'HTML' }
  );
});

// ─── /rules ───────────────────────────────────────────────────────
bot.command('rules', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chat = DB.getChat(ctx.chat.id);
  await ctx.reply(
    chat.settings.rules
      ? `📜 <b>Правила чата:</b>\n\n${chat.settings.rules}`
      : '📜 Правила пока не установлены.\n\n/setrules [текст] — установить (Владелец)',
    { parse_mode: 'HTML' }
  );
});

// ─── /info ────────────────────────────────────────────────────────
bot.command('info', async (ctx) => {
  if (!ctx.chat) return;
  const chat = DB.getChat(ctx.chat.id);
  let count  = '?';
  try { count = await ctx.telegram.getChatMemberCount(ctx.chat.id); } catch {}
  await ctx.reply(
    `ℹ️ <b>Информация о чате</b>\n\n` +
    `📛 Название: <b>${esc(ctx.chat.title || 'Личный')}</b>\n` +
    `🆔 ID: <code>${ctx.chat.id}</code>\n` +
    `👥 Участников: <b>${count}</b>\n` +
    `💬 Сообщений: <b>${chat.stats.messages}</b>\n` +
    `📥 Вступлений: <b>${chat.stats.joins}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── /chatinfo (команда) ──────────────────────────────────────────
bot.command('chatinfo', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chat = DB.getChat(ctx.chat.id);
  const s    = chat.stats;
  let count  = '?';
  try { count = await ctx.telegram.getChatMemberCount(ctx.chat.id); } catch {}
  await ctx.reply(
    `📊 <b>Статистика чата</b>\n\n` +
    `👥 Участников: <b>${count}</b>\n` +
    `💬 Сообщений: <b>${s.messages}</b>\n` +
    `📥 Вступлений: <b>${s.joins}</b>\n` +
    `🚪 Ушли: <b>${s.leaves || 0}</b>\n` +
    `⚠️ Варнов: <b>${s.warns || 0}</b>\n` +
    `🔇 Мутов: <b>${s.mutes || 0}</b>\n` +
    `🔨 Банов: <b>${s.bans || 0}</b>`,
    { parse_mode: 'HTML' }
  );
});

// ─── /top ─────────────────────────────────────────────────────────
bot.command('top', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chat   = DB.getChat(ctx.chat.id);
  const sorted = Object.entries(chat.userStats)
    .sort(([, a], [, b]) => b.messages - a.messages)
    .slice(0, 10);
  if (!sorted.length) return ctx.reply('ℹ️ Нет данных.');
  const medals = ['🥇','🥈','🥉'];
  const lines  = sorted.map(([uid, u], i) => {
    const nick = getNickname(chat, uid);
    const name = nick || (u.username ? `@${u.username}` : (u.firstName || `ID:${uid}`));
    return `${medals[i] || `${i+1}.`} ${mentionId(uid, name)} — <b>${u.messages}</b>`;
  }).join('\n');
  await ctx.reply(`🏆 <b>Топ по сообщениям:</b>\n\n${lines}`, { parse_mode: 'HTML' });
});

// ─── /notes, /save, /get, /delnote ───────────────────────────────
bot.command('notes', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chat = DB.getChat(ctx.chat.id);
  const keys = Object.keys(chat.notes || {});
  if (!keys.length) return ctx.reply('ℹ️ Заметок нет. Добавь: /save имя текст');
  await ctx.reply(
    `📝 <b>Заметки чата:</b>\n\n${keys.map(k => `• #${esc(k)}`).join('\n')}`,
    { parse_mode: 'HTML' }
  );
});

bot.command('save', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const parts = ctx.message.text.split(/\s+/);
  const name  = parts[1]?.toLowerCase();
  const text  = parts.slice(2).join(' ').trim() || ctx.message.reply_to_message?.text;
  if (!name || !text) return ctx.reply('❌ Использование: /save имя текст');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.notes) chat.notes = {};
  chat.notes[name] = text;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Заметка <b>#${esc(name)}</b> сохранена.`, { parse_mode: 'HTML' });
});

bot.command('get', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const name = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!name) return ctx.reply('❌ Укажи имя заметки: /get имя');
  const chat = DB.getChat(ctx.chat.id);
  const note = chat.notes?.[name];
  if (!note) return ctx.reply(`❌ Заметка <b>#${esc(name)}</b> не найдена.`, { parse_mode: 'HTML' });
  await ctx.reply(note, { parse_mode: 'HTML' });
});

bot.command('delnote', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const name = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!name) return ctx.reply('❌ Укажи имя: /delnote имя');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.notes?.[name]) return ctx.reply(`❌ Заметка <b>#${esc(name)}</b> не найдена.`, { parse_mode: 'HTML' });
  delete chat.notes[name];
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Заметка <b>#${esc(name)}</b> удалена.`, { parse_mode: 'HTML' });
});

// Вызов заметки через #тег
bot.hears(/^#(\w+)/, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const name = ctx.match[1].toLowerCase();
  const chat = DB.getChat(ctx.chat.id);
  const note = chat.notes?.[name];
  if (note) await ctx.reply(note, { parse_mode: 'HTML' });
});

// ─── /filter, /stopfilter, /filters ──────────────────────────────
bot.command('filter', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const parts    = ctx.message.text.split(/\s+/);
  const trigger  = parts[1]?.toLowerCase();
  const response = parts.slice(2).join(' ').trim();
  if (!trigger || !response) return ctx.reply('❌ Использование: /filter слово ответ');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.filters) chat.filters = {};
  chat.filters[trigger] = response;
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Фильтр <b>${esc(trigger)}</b> добавлен.`, { parse_mode: 'HTML' });
});

bot.command('stopfilter', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const trigger = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!trigger) return ctx.reply('❌ Укажи слово: /stopfilter слово');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.filters?.[trigger]) return ctx.reply(`❌ Фильтр <b>${esc(trigger)}</b> не найден.`, { parse_mode: 'HTML' });
  delete chat.filters[trigger];
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Фильтр <b>${esc(trigger)}</b> удалён.`, { parse_mode: 'HTML' });
});

bot.command('filters', async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const chat = DB.getChat(ctx.chat.id);
  const keys = Object.keys(chat.filters || {});
  if (!keys.length) return ctx.reply('ℹ️ Фильтров нет. Добавь: /filter слово ответ');
  await ctx.reply(
    `🔍 <b>Фильтры чата:</b>\n\n${keys.map(k => `• <code>${esc(k)}</code>`).join('\n')}`,
    { parse_mode: 'HTML' }
  );
});

// ─── /addblacklist, /rmblacklist ─────────────────────────────────
bot.command('addblacklist', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const word = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!word) return ctx.reply('❌ Укажи слово: /addblacklist слово');
  const chat = DB.getChat(ctx.chat.id);
  if (!chat.blacklist) chat.blacklist = [];
  if (chat.blacklist.includes(word)) return ctx.reply(`ℹ️ Слово <b>${esc(word)}</b> уже в блэклисте.`, { parse_mode: 'HTML' });
  chat.blacklist.push(word);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Слово <b>${esc(word)}</b> добавлено в блэклист.`, { parse_mode: 'HTML' });
});

bot.command('rmblacklist', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const word = ctx.message.text.split(/\s+/)[1]?.toLowerCase();
  if (!word) return ctx.reply('❌ Укажи слово: /rmblacklist слово');
  const chat = DB.getChat(ctx.chat.id);
  const idx  = (chat.blacklist || []).indexOf(word);
  if (idx === -1) return ctx.reply(`❌ Слово <b>${esc(word)}</b> не найдено.`, { parse_mode: 'HTML' });
  chat.blacklist.splice(idx, 1);
  DB.saveChat(ctx.chat.id, chat);
  await ctx.reply(`✅ Слово <b>${esc(word)}</b> удалено из блэклиста.`, { parse_mode: 'HTML' });
});

// ─── /poll ────────────────────────────────────────────────────────
bot.command('poll', guardAdmin, async (ctx) => {
  if (!ctx.chat || ctx.chat.type === 'private') return;
  const text    = ctx.message.text.replace('/poll', '').trim();
  const lines   = text.split('\n').filter(Boolean);
  const question = lines[0];
  const options  = lines.slice(1);
  if (!question || options.length < 2)
    return ctx.reply('❌ Формат:\n/poll Вопрос\nВариант 1\nВариант 2');
  try {
    await ctx.telegram.sendPoll(ctx.chat.id, question, options, { is_anonymous: false });
  } catch (e) { await ctx.reply(`❌ ${e.message}`); }
});

// ─── /remind ─────────────────────────────────────────────────────
bot.command('remind', async (ctx) => {
  const { parseDurFromString } = require('../utils');
  const parts   = ctx.message.text.split(/\s+/);
  const timeStr = parts[1];
  const text    = parts.slice(2).join(' ');
  if (!timeStr || !text) return ctx.reply('❌ Использование: /remind 10м текст');
  const sec = parseDurFromString(timeStr);
  if (!sec || sec <= 0) return ctx.reply('❌ Неверный формат времени. Пример: 10м, 1ч, 30с');
  if (sec > 86400 * 7) return ctx.reply('❌ Максимум 7 дней.');
  await ctx.reply(`⏰ Напомню через <b>${fmtTime(sec)}</b>!`, { parse_mode: 'HTML' });
  setTimeout(async () => {
    await ctx.reply(`⏰ <b>Напоминание!</b>\n\n${esc(text)}\n\n${mention(ctx.from)}`, { parse_mode: 'HTML' }).catch(() => {});
  }, sec * 1000);
});

// ─── /help — главное меню ─────────────────────────────────────────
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
      Markup.button.callback('🏷 Система рангов',    `help_ranks_${chatId}`),
      Markup.button.callback('🔍 Фильтры/Блэклист',  `help_filters_${chatId}`),
    ],
    [
      Markup.button.callback('⏱ Форматы времени',    `help_time_${chatId}`),
      Markup.button.callback('🇷🇺 Рус. команды',     `help_ru_${chatId}`),
    ],
    [Markup.button.callback('❌ Закрыть', 'close_menu')],
  ]);
  const text = `ℹ️ <b>${BOT_NAME}</b> — помощник чата 🤖\n\nВыбери раздел чтобы узнать подробности:`;
  if (edit) await safeEdit(ctx, text, { parse_mode: 'HTML', ...kb });
  else      await ctx.reply(text, { parse_mode: 'HTML', ...kb });
};

bot.command('help', async (ctx) => {
  if (!ctx.chat) return;
  const chatId = ctx.chat.type === 'private' ? 0 : ctx.chat.id;
  await sendMainMenu(ctx, chatId, false);
});

bot.action(/^main_menu_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏠');
  await sendMainMenu(ctx, parseInt(ctx.match[1]), true);
});

// ─── Кнопки помощи ───────────────────────────────────────────────
bot.action(/^help_mod_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📋');
  const chatId = parseInt(ctx.match[1]);
  const rank   = await getEffectiveRank(ctx, ctx.from.id, chatId);
  const kb     = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)]]);
  await safeEdit(ctx,
    `📋 <b>Команды модерации</b>\n\n` +
    `<b>🔵 Мл. модератор:</b>\n/warn @user — выдать варн\n/warns @user — посмотреть варны\n\n` +
    `<b>🟢 Ст. модератор:</b>\n/mute @user [время] — мут\n/unmute @user — снять мут\n/kick @user — кик\n\n` +
    `<b>🟡 Мл. админ:</b>\n/ban @user [время] — бан\n/unban @user — разбан\n/unwarn @user — снять варн\n/del — удалить\n/purge — очистить\n/pin /unpin — закрепить\n\n` +
    `<b>🟠 Гл. админ:</b>\n/promote @user [1-5] — повысить\n/demote @user [0-4] — понизить\n/addadmin /rmadmin\n\n` +
    `<b>👑 Владелец:</b>\n/settings /lock /unlock\n/antilinks /captcha /slowmode\n\n` +
    `${rank > 0 ? `${RANK_EMOJI[rank]} Твой ранг: <b>${RANK_NAMES[rank]}</b>` : ''}`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^help_profile_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('👤');
  const chatId = parseInt(ctx.match[1]);
  const kb     = Markup.inlineKeyboard([
    [Markup.button.callback('👤 Мой профиль', `my_profile_${chatId}`)],
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `👤 <b>Профиль и репутация</b>\n\n` +
    `/profile — посмотреть профиль\n/profile @user — профиль другого\n/setbio [текст] — описание\n/mystats — моя статистика\n\n` +
    `<b>⭐ Репутация:</b>\nОтветь на сообщение и напиши /rep\nКулдаун 1 час\n\n` +
    `<b>🏷 Никнейм:</b>\n<code>+ник [имя]</code> — поставить себе\n<code>+ник @user [имя]</code> — другому\n<code>+ник @user убрать</code> — удалить\n\n` +
    `<b>🎰 Казино:</b>\n/б — баланс\n/казино [сумма] — играть`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^my_profile_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('👤');
  const chatId = parseInt(ctx.match[1]);
  if (chatId === 0) return ctx.reply('ℹ️ Профиль доступен только в группе.');
  await renderProfile(ctx, ctx.from.id, chatId);
});

bot.action(/^help_notes_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📝');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const keys   = Object.keys(chat.notes || {});
  const kb     = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)]]);
  await safeEdit(ctx,
    `📝 <b>Заметки чата</b>\n\n` +
    `/save [название] [текст] — сохранить\n/get [название] — получить\n/notes — список\n/delnote [название] — удалить\n#название — быстрый вызов\n\n` +
    `<b>Сохранённые:</b>\n` +
    (keys.length ? keys.map(k => `• #${esc(k)}`).join('\n') : '<i>нет заметок</i>'),
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^help_ranks_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏷');
  const chatId = parseInt(ctx.match[1]);
  const rank   = await getEffectiveRank(ctx, ctx.from.id, chatId);
  const kb     = Markup.inlineKeyboard([
    [Markup.button.callback('👮 Список админов', `menu_admins_${chatId}`)],
    [Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)],
  ]);
  await safeEdit(ctx,
    `🏷 <b>Система рангов</b>\n\n` +
    `👑 <b>Владелец</b> — все права\n   Автоматически: Telegram creator\n\n` +
    `🟠 <b>Главный админ</b> — всё кроме настроек\n\n` +
    `🟡 <b>Младший админ</b> — варн, кик, мут, бан\n\n` +
    `🟢 <b>Старший модератор</b> — варн, кик, мут\n\n` +
    `🔵 <b>Младший модератор</b> — только варн\n\n` +
    `<b>Повышение:</b>\n/promote @user — +1 ступень\n/promote @user 3 — до мл. админа\n\n` +
    `⚠️ Telegram-админ без ранга — прав не имеет!\n\n` +
    `${rank > 0 ? `${RANK_EMOJI[rank]} Твой ранг: <b>${RANK_NAMES[rank]}</b>` : '👤 У тебя нет ранга'}`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^help_filters_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🔍');
  const chatId = parseInt(ctx.match[1]);
  const kb     = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)]]);
  await safeEdit(ctx,
    `🔍 <b>Фильтры и блэклист</b>\n\n` +
    `<b>Фильтры:</b>\n/filter слово ответ — добавить\n/stopfilter слово — удалить\n/filters — список\n\n` +
    `<b>Блэклист:</b>\n/addblacklist слово — добавить\n/rmblacklist слово — удалить\nСрабатывает автоматически при отправке`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^help_time_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('⏱');
  const chatId = parseInt(ctx.match[1]);
  const kb     = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)]]);
  await safeEdit(ctx,
    `⏱ <b>Форматы времени</b>\n\n` +
    `<code>30с</code> — 30 секунд\n<code>5м</code> / <code>5мин</code> — 5 минут\n<code>2ч</code> — 2 часа\n` +
    `<code>1д</code> / <code>1день</code> — 1 день\n<code>1нед</code> — 1 неделя\n<code>1мес</code> — 1 месяц\n\n` +
    `<b>Примеры:</b>\n<code>/mute @user 1ч</code>\n<code>/ban @user 7д</code>\n<code>/remind 15м сходить поесть</code>`,
    { parse_mode: 'HTML', ...kb }
  );
});

bot.action(/^help_ru_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🇷🇺');
  const chatId = parseInt(ctx.match[1]);
  const kb     = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `main_menu_${chatId}`)]]);
  await safeEdit(ctx,
    `🇷🇺 <b>Русские команды</b>\n\n` +
    `бан / разбан / кик\nмут / размут\nварн / снять варн / варны\nпрофиль / мой профиль / кто я\n` +
    `репутация / топ / правила\nстатистика / моя статистика\nнастройки / помощь / команды\n` +
    `повысить / понизить / ник / никнейм\nзаметки / сохранить заметку\nбаланс / казино`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ─── Меню — правила ───────────────────────────────────────────────
bot.action(/^menu_rules_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('📜');
  const chatId = parseInt(ctx.match[1]);
  const chat   = DB.getChat(chatId);
  const kb     = Markup.inlineKeyboard([
    [
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
      Markup.button.callback('❌ Закрыть', 'close_menu'),
    ],
  ]);
  await ctx.reply(
    chat.settings.rules
      ? `📜 <b>Правила чата:</b>\n\n${chat.settings.rules}`
      : '📜 <b>Правила</b> пока не установлены.\n\n/setrules [текст] — установить',
    { parse_mode: 'HTML', ...kb }
  );
});

// ─── Меню — статистика ────────────────────────────────────────────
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
      Markup.button.callback('🏆 Топ',       `menu_top_${chatId}`),
      Markup.button.callback('🔄 Обновить',  `menu_chatstats_${chatId}`),
    ],
    [
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
      Markup.button.callback('❌ Закрыть', 'close_menu'),
    ],
  ]);
  await safeEdit(ctx,
    `📊 <b>Статистика чата</b>\n\n` +
    `👥 Участников: <b>${count}</b>\n💬 Сообщений: <b>${s.messages}</b>\n📥 Вступлений: <b>${s.joins}</b>\n` +
    `🚪 Ушли: <b>${s.leaves || 0}</b>\n⚠️ Варнов: <b>${s.warns || 0}</b>\n` +
    `🔇 Мутов: <b>${s.mutes || 0}</b>\n🔨 Банов: <b>${s.bans || 0}</b>\n` +
    `🔒 Чат: ${chat.settings.locked ? '🔒 закрыт' : '🔓 открыт'}\n` +
    `🔗 Антиссылки: ${chat.settings.antiLinks ? '✅' : '❌'}\n` +
    `🤖 Капча: ${chat.settings.captcha ? '✅' : '❌'}\n` +
    `🐌 Slowmode: ${chat.settings.slowMode ? fmtTime(chat.settings.slowMode) : 'выкл'}\n\n` +
    `<b>🔥 Топ-5 активных:</b>\n${topLines}`,
    { parse_mode: 'HTML', ...kb }
  );
});

// ─── Меню — топ ───────────────────────────────────────────────────
bot.action(/^menu_top_(-?\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('🏆');
  const chatId = parseInt(ctx.match[1]);
  const kb     = Markup.inlineKeyboard([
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
  const kb = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)]]);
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
  const kb = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)]]);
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
  const kb = Markup.inlineKeyboard([[Markup.button.callback('🔙 Назад', `menu_top_${chatId}`)]]);
  await safeEdit(ctx, `⚠️ <b>Топ по варнам:</b>\n\n${lines}`, { parse_mode: 'HTML', ...kb });
});

// ─── Меню — администраторы ────────────────────────────────────────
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
      if (rank < 5) byRank[rank].push(`<a href="tg://user?id=${uid}">${esc(name)}</a>`);
    }
  }
  const lines = [`👮 <b>Администраторы:</b>\n`];
  if (byRank[5].length) lines.push(`👑 <b>Владелец:</b>\n${byRank[5].join('\n')}`);
  if (byRank[4].length) lines.push(`🟠 <b>Главный админ:</b>\n${byRank[4].join('\n')}`);
  if (byRank[3].length) lines.push(`🟡 <b>Младший админ:</b>\n${byRank[3].join('\n')}`);
  if (byRank[2].length) lines.push(`🟢 <b>Старший модератор:</b>\n${byRank[2].join('\n')}`);
  if (byRank[1].length) lines.push(`🔵 <b>Младший модератор:</b>\n${byRank[1].join('\n')}`);
  if (lines.length === 1) lines.push('<i>Назначенных рангов нет.</i>');
  const kb = Markup.inlineKeyboard([
    [
      Markup.button.callback('🔙 Главное меню', `main_menu_${chatId}`),
      Markup.button.callback('❌ Закрыть', 'close_menu'),
    ],
  ]);
  await ctx.reply(lines.join('\n\n'), { parse_mode: 'HTML', ...kb });
});
