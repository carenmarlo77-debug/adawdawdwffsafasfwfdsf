'use strict';
const { bot, Markup } = require('../config');
const DB = require('../db');
const { mention } = require('../utils');
const { promoCodes } = require('./gather');
const { pendingEdit } = require('../middleware');
const BOT_OWNER_ID = 8493792041;
// Состояния ожидания ввода от владельца

// ─── /start в ЛС ─────────────────────────────────────────────────
bot.start(async (ctx) => {
  if (ctx.chat.type !== 'private') return;

  if (ctx.from.id === BOT_OWNER_ID) {
    return ctx.reply(
      `👑 <b>Панель владельца</b>\n\n` +
      `Управляй промокодами и балансами прямо отсюда:`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔑 Создать промокод', 'owner_create_promo')],
          [Markup.button.callback('📋 Список промокодов', 'owner_list_promos')],
          [Markup.button.callback('💸 Выдать баланс',    'owner_give_balance')],
        ])
      }
    );
  }

  await ctx.reply(
    `👋 Привет, <b>${ctx.from.first_name}</b>!\n\n` +
    `Я <b>marjehelper</b> — бот для управления чатом.\n\n` +
    `📋 <b>Что я умею:</b>\n` +
    `• Модерация (бан, мут, кик, варн)\n` +
    `• Система рангов администраторов\n` +
    `• Профили и репутация\n` +
    `• 🎰 Казино с внутриигровой валютой\n` +
    `• Заметки, фильтры, блэклист\n` +
    `• Капча при вступлении\n` +
    `• Общий сбор, промокоды и многое другое!\n\n` +
    `➕ Добавь меня в свой чат и напиши /help`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.url('➕ Добавить в чат', `https://t.me/marjehelper?startgroup=true`)],
        [Markup.button.callback('📋 Команды',      'help_private')],
        [Markup.button.callback('💰 Мой баланс',   'private_balance')],
        [Markup.button.callback('🔑 Ввести промокод', 'enter_promo')],
      ])
    }
  );
});

// ─── Панель владельца ─────────────────────────────────────────────
bot.action('owner_panel', async (ctx) => {
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.answerCbQuery('🚫', { show_alert: true });
  await ctx.answerCbQuery('👑');
  await ctx.editMessageText(
    `👑 <b>Панель владельца</b>`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('🔑 Создать промокод', 'owner_create_promo')],
        [Markup.button.callback('📋 Список промокодов', 'owner_list_promos')],
        [Markup.button.callback('💸 Выдать баланс',    'owner_give_balance')],
      ])
    }
  );
});

// ─── Создать промокод (шаг 1 — запрос данных) ────────────────────
bot.action('owner_create_promo', async (ctx) => {
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.answerCbQuery('🚫', { show_alert: true });
  await ctx.answerCbQuery('🔑');
  pendingEdit[`owner_${ctx.from.id}`] = { step: 'promo_input' };
  await ctx.editMessageText(
    `🔑 <b>Создание промокода</b>\n\n` +
    `Введи в формате:\n` +
    `<code>КОД АКТИВАЦИИ СУММА</code>\n\n` +
    `Примеры:\n` +
    `<code>MARLOTEST 10 5000</code>\n` +
    `<code>VIP2026 1 50000</code>\n` +
    `<code>WELCOME 100 1000</code>\n\n` +
    `<i>Или нажми Отмена</i>`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('❌ Отмена', 'owner_panel')],
      ])
    }
  );
});

// ─── Список промокодов ────────────────────────────────────────────
bot.action('owner_list_promos', async (ctx) => {
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.answerCbQuery('🚫', { show_alert: true });
  await ctx.answerCbQuery('📋');

  const keys = Object.keys(promoCodes);
  if (!keys.length) {
    return ctx.editMessageText(
      `📋 <b>Промокодов нет</b>\n\nСоздай первый!`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔑 Создать', 'owner_create_promo')],
          [Markup.button.callback('🔙 Назад',   'owner_panel')],
        ])
      }
    );
  }

  const lines = keys.map(code => {
    const p = promoCodes[code];
    return `🔑 <code>${code}</code> — 💰 ${p.amount.toLocaleString('ru-RU')}₽ | 🔄 ${p.usesLeft}/${p.uses}`;
  });

  // Кнопки удаления для каждого промокода
  const deleteButtons = keys.map(code =>
    [Markup.button.callback(`🗑 Удалить ${code}`, `del_promo_${code}`)]
  );

  await ctx.editMessageText(
    `📋 <b>Активные промокоды:</b>\n\n${lines.join('\n')}`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        ...deleteButtons,
        [Markup.button.callback('🔑 Создать ещё', 'owner_create_promo')],
        [Markup.button.callback('🔙 Назад',        'owner_panel')],
      ])
    }
  );
});

// ─── Удалить промокод ─────────────────────────────────────────────
bot.action(/^del_promo_(.+)$/, async (ctx) => {
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.answerCbQuery('🚫', { show_alert: true });
  const code = ctx.match[1];
  if (promoCodes[code]) {
    delete promoCodes[code];
    await ctx.answerCbQuery(`✅ Промокод ${code} удалён`, { show_alert: true });
  } else {
    await ctx.answerCbQuery('❌ Не найден', { show_alert: true });
  }
  // Обновляем список
  const keys = Object.keys(promoCodes);
  if (!keys.length) {
    return ctx.editMessageText(
      `📋 <b>Промокодов нет</b>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔑 Создать', 'owner_create_promo')],
          [Markup.button.callback('🔙 Назад',   'owner_panel')],
        ])
      }
    );
  }
  const lines = keys.map(c => {
    const p = promoCodes[c];
    return `🔑 <code>${c}</code> — 💰 ${p.amount.toLocaleString('ru-RU')}₽ | 🔄 ${p.usesLeft}/${p.uses}`;
  });
  const deleteButtons = keys.map(c =>
    [Markup.button.callback(`🗑 Удалить ${c}`, `del_promo_${c}`)]
  );
  await ctx.editMessageText(
    `📋 <b>Активные промокоды:</b>\n\n${lines.join('\n')}`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        ...deleteButtons,
        [Markup.button.callback('🔑 Создать ещё', 'owner_create_promo')],
        [Markup.button.callback('🔙 Назад',        'owner_panel')],
      ])
    }
  );
});

// ─── Выдать баланс ────────────────────────────────────────────────
bot.action('owner_give_balance', async (ctx) => {
  if (ctx.from.id !== BOT_OWNER_ID) return ctx.answerCbQuery('🚫', { show_alert: true });
  await ctx.answerCbQuery('💸');
  pendingEdit[`owner_${ctx.from.id}`] = { step: 'give_balance' };
  await ctx.editMessageText(
    `💸 <b>Выдать баланс</b>\n\n` +
    `Введи в формате:\n` +
    `<code>ID/@username СУММА</code>\n\n` +
    `Примеры:\n` +
    `<code>123456789 10000</code>\n` +
    `<code>@username 5000</code>`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('❌ Отмена', 'owner_panel')],
      ])
    }
  );
});

// ─── Кнопка "Ввести промокод" для обычных юзеров ─────────────────
bot.action('enter_promo', async (ctx) => {
  await ctx.answerCbQuery('🔑');
  pendingEdit[`owner_${ctx.from.id}`] = { step: 'user_promo' };
  await ctx.editMessageText(
    `🔑 <b>Активация промокода</b>\n\n` +
    `Введи свой промокод:`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('❌ Отмена', 'back_private')],
      ])
    }
  );
});

// ─── Обработка текстового ввода в ЛС ─────────────────────────────
bot.on('message', async (ctx, next) => {
  if (ctx.chat.type !== 'private') return next();
  if (!ctx.message?.text || ctx.message.text.startsWith('/')) return next();

  const uid   = ctx.from.id;
  const text  = ctx.message.text.trim();
  const state = pendingEdit[`owner_${uid}`];

  // ── Владелец создаёт промокод ──
  if (state?.step === 'promo_input' && uid === BOT_OWNER_ID) {
    delete pendingEdit[`owner_${uid}`];
    const parts  = text.split(/\s+/);
    if (parts.length < 3) {
      return ctx.reply(
        `❌ Неверный формат!\n\nНужно: <code>КОД АКТИВАЦИИ СУММА</code>\nПример: <code>TEST 10 5000</code>`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('🔑 Попробовать снова', 'owner_create_promo')],
            [Markup.button.callback('🔙 Назад', 'owner_panel')],
          ])
        }
      );
    }
    const code   = parts[0].toUpperCase();
    const uses   = parseInt(parts[1]);
    const amount = parseInt(parts[2]);
    if (isNaN(uses) || uses <= 0 || isNaN(amount) || amount <= 0) {
      return ctx.reply(
        `❌ Активации и сумма должны быть числами больше 0.`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('🔙 Назад', 'owner_panel')],
          ])
        }
      );
    }
    promoCodes[code] = { uses, usesLeft: uses, amount, usedBy: [] };
    return ctx.reply(
      `✅ <b>Промокод создан!</b>\n\n` +
      `🔑 Код: <code>${code}</code>\n` +
      `🔄 Активаций: <b>${uses}</b>\n` +
      `💰 Даёт: <b>${amount.toLocaleString('ru-RU')}₽</b>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔑 Ещё промокод',    'owner_create_promo')],
          [Markup.button.callback('📋 Список',          'owner_list_promos')],
          [Markup.button.callback('🔙 Главное меню',    'owner_panel')],
        ])
      }
    );
  }

  // ── Владелец выдаёт баланс ──
  if (state?.step === 'give_balance' && uid === BOT_OWNER_ID) {
    delete pendingEdit[`owner_${uid}`];
    const parts  = text.split(/\s+/);
    const target = parts[0];
    const amount = parseInt(parts[1]);
    if (!target || isNaN(amount) || amount <= 0) {
      return ctx.reply('❌ Формат: <code>ID/username СУММА</code>', { parse_mode: 'HTML' });
    }
    const targetId = parseInt(target.replace('@', ''));
    if (isNaN(targetId)) {
      return ctx.reply('❌ Укажи числовой ID пользователя.');
    }
    const newBal = DB.getBalance(targetId) + amount;
    DB.setBalance(targetId, newBal);
    return ctx.reply(
      `✅ <b>Баланс выдан!</b>\n\n` +
      `👤 ID: <code>${targetId}</code>\n` +
      `💰 Начислено: <b>+${amount.toLocaleString('ru-RU')}₽</b>\n` +
      `💳 Новый баланс: <b>${newBal.toLocaleString('ru-RU')}₽</b>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔙 Главное меню', 'owner_panel')],
        ])
      }
    );
  }

  // ── Обычный юзер вводит промокод ──
  if (state?.step === 'user_promo') {
    delete pendingEdit[`owner_${uid}`];
    const code  = text.toUpperCase();
    const promo = promoCodes[code];
    if (!promo) {
      return ctx.reply(
        `❌ Промокод <code>${code}</code> не найден.`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('🔑 Попробовать снова', 'enter_promo')],
            [Markup.button.callback('🔙 Назад', 'back_private')],
          ])
        }
      );
    }
    if (promo.usesLeft <= 0) {
      return ctx.reply(
        `❌ Промокод <code>${code}</code> исчерпан.`,
        { parse_mode: 'HTML' }
      );
    }
    if (promo.usedBy.includes(uid)) {
      return ctx.reply(
        `❌ Ты уже активировал(а) этот промокод.`,
        { parse_mode: 'HTML' }
      );
    }
    promo.usesLeft--;
    promo.usedBy.push(uid);
    const newBal = DB.getBalance(uid) + promo.amount;
    DB.setBalance(uid, newBal);
    // Уведомление владельцу
    try {
      await ctx.telegram.sendMessage(
        BOT_OWNER_ID,
        `📊 Промокод <code>${code}</code> активирован!\n` +
        `👤 ${mention(ctx.from)}\n` +
        `🔄 Осталось: ${promo.usesLeft}/${promo.uses}`,
        { parse_mode: 'HTML' }
      );
    } catch {}
    return ctx.reply(
      `🎉 <b>Промокод активирован!</b>\n\n` +
      `🔑 Код: <code>${code}</code>\n` +
      `💰 Начислено: <b>+${promo.amount.toLocaleString('ru-RU')}₽</b>\n` +
      `💳 Твой баланс: <b>${newBal.toLocaleString('ru-RU')}₽</b>\n` +
      `🔄 Осталось активаций: <b>${promo.usesLeft}</b>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('💰 Мой баланс', 'private_balance')],
        ])
      }
    );
  }

  return next();
});

// ─── Остальные кнопки ─────────────────────────────────────────────
bot.action('help_private', async (ctx) => {
  await ctx.answerCbQuery('📋');
  await ctx.editMessageText(
    `📋 <b>Основные команды:</b>\n\n` +
    `<b>🎰 Казино:</b>\n` +
    `/б — баланс\n` +
    `/казино СУММА — играть\n` +
    `/активировать КОД — промокод\n\n` +
    `<b>👤 Профиль:</b>\n` +
    `/profile — мой профиль\n` +
    `/setbio ТЕКСТ — описание\n\n` +
    `<b>🛡 Модерация (в чате):</b>\n` +
    `/ban /unban /kick\n` +
    `/mute /unmute /warn\n\n` +
    `<b>📊 Чат:</b>\n` +
    `/top /chatinfo /rules /notes /help`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('🔙 Назад', 'back_private')],
      ])
    }
  );
});

bot.action('private_balance', async (ctx) => {
  await ctx.answerCbQuery('💰');
  const bal = DB.getBalance(ctx.from.id);
  await ctx.editMessageText(
    `💰 <b>Твой баланс:</b> ${bal.toLocaleString('ru-RU')}₽\n\n` +
    `🎰 /казино СУММА — играть\n` +
    `🔑 Ввести промокод:`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('🔑 Ввести промокод', 'enter_promo')],
        [Markup.button.callback('🔙 Назад', 'back_private')],
      ])
    }
  );
});

bot.action('back_private', async (ctx) => {
  await ctx.answerCbQuery('🔙');
  if (ctx.from.id === BOT_OWNER_ID) {
    return ctx.editMessageText(
      `👑 <b>Панель владельца</b>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔑 Создать промокод', 'owner_create_promo')],
          [Markup.button.callback('📋 Список промокодов', 'owner_list_promos')],
          [Markup.button.callback('💸 Выдать баланс',    'owner_give_balance')],
        ])
      }
    );
  }
  await ctx.editMessageText(
    `👋 Привет, <b>${ctx.from.first_name}</b>!\n\nВыбери действие:`,
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.url('➕ Добавить в чат', `https://t.me/marjehelper?startgroup=true`)],
        [Markup.button.callback('📋 Команды',         'help_private')],
        [Markup.button.callback('💰 Мой баланс',      'private_balance')],
        [Markup.button.callback('🔑 Ввести промокод', 'enter_promo')],
      ])
    }
  );
});
