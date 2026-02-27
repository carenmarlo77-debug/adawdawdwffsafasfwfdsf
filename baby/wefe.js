'use strict';
const { bot, tgClient, state, BOT_NAME } = require('./config');
const input = require('input');
const fs    = require('fs');
const path  = require('path');

const SESSION_FILE = path.join(__dirname, 'data', 'session.txt');

// Middleware первым — порядок важен!
require('./middleware');

// Handlers
require('./handlers/moderation');
require('./handlers/profile');
require('./handlers/casino');
require('./handlers/rp');
require('./handlers/misc');
require('./handlers/settings');
require('./handlers/events');
require('./handlers/gather');
require('./handlers/bank');
require('./handlers/crypto');
require('./handlers/private');

// ─── АНТИ-КРАШ ───────────────────────────────────────────────────
process.on('uncaughtException',  (e) => console.error('[CRASH]', e.message));
process.on('unhandledRejection', (e) => console.error('[REJECT]', e?.message || e));

// MTProto запуск
(async () => {
  try {
    await tgClient.start({
      phoneNumber: async () => await input.text('Номер телефона: '),
      password:    async () => await input.text('2FA пароль: '),
      phoneCode:   async () => await input.text('Код из Telegram: '),
      onError:     (err) => console.error('MTProto:', err),
    });

    // Сохраняем сессию после авторизации
    const sessionStr = tgClient.session.save();
    if (sessionStr) {
      fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
      fs.writeFileSync(SESSION_FILE, sessionStr, 'utf8');
      console.log('💾 Сессия сохранена в data/session.txt');
    }

    state.clientReady = true;
    console.log('✅ MTProto клиент подключён');
  } catch (e) {
    console.error('❌ MTProto не подключён:', e.message);
  }

  await bot.launch({
    allowedUpdates: ['message','callback_query','chat_member','my_chat_member'],
  });
  console.log(`🤖 ${BOT_NAME} запущен!`);
})();

process.once('SIGINT',  () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

// ─── РАССЫЛКА КАЖДЫЕ 2 ЧАСА ──────────────────────────────────────
const { Markup: _Markup } = require('./config');

async function sendBroadcast() {
  const fs   = require('fs');
  const path = require('path');
  const CHATS_DIR = path.join(__dirname, 'data', 'chats');
  if (!fs.existsSync(CHATS_DIR)) return;

  const files   = fs.readdirSync(CHATS_DIR).filter(f => f.endsWith('.json'));
  const botInfo = await bot.telegram.getMe().catch(() => null);
  const username = botInfo?.username || 'marjehelper';

  for (const file of files) {
    const chatId = file.replace('.json', '');
    try {
      await bot.telegram.sendMessage(
        chatId,
        `👋 Я — <b>marjehelper</b>, лучший помощник по чату!\n\nМой функционал очень большой, я умею многое.\nДобавь меня в свой чат и увидь сам! 👇`,
        {
          parse_mode: 'HTML',
          ...require('telegraf').Markup.inlineKeyboard([
            [require('telegraf').Markup.button.url('➕ Добавить в свой чат', `https://t.me/${username}?startgroup=true`)],
            [require('telegraf').Markup.button.url('📢 Наш канал', 'https://t.me/+SOTHlM1dhZ8wYmY1')],
          ])
        }
      );
      await new Promise(r => setTimeout(r, 500));
    } catch {}
  }
}

// Запуск через 10 секунд после старта, потом каждые 2 часа
setTimeout(() => {
  sendBroadcast();
  setInterval(sendBroadcast, 2 * 60 * 60 * 1000);
}, 10_000);
