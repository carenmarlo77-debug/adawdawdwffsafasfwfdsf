'use strict';
const { Telegraf, Markup }   = require('telegraf');
const { TelegramClient }     = require('telegram');
const { StringSession }      = require('telegram/sessions');
const fs   = require('fs');
const path = require('path');

const BOT_TOKEN = '8443408022:AAFOr4DeE7iECfeleD33nUK9xNf3JAe2Pgw';
const API_ID    = 37680552;
const API_HASH  = '3309c230cd72e804431bd3d525027b16';
const BOT_NAME  = 'marjehelper';

// Читаем сохранённую сессию если есть
const SESSION_FILE = path.join(__dirname, 'data', 'session.txt');
const SESSION_STR  = fs.existsSync(SESSION_FILE)
  ? fs.readFileSync(SESSION_FILE, 'utf8').trim()
  : '';

if (SESSION_STR) console.log('🔑 Загружена сохранённая сессия MTProto');

const bot = new Telegraf(BOT_TOKEN);

// ─── RETRY НА 429 ────────────────────────────────────────────────
const originalCallApi = bot.telegram.callApi.bind(bot.telegram);
bot.telegram.callApi = async function(method, data) {
  let attempts = 0;
  while (true) {
    try {
      return await originalCallApi(method, data);
    } catch (e) {
      const retryAfter = e?.response?.parameters?.retry_after;
      if (retryAfter && attempts < 3) {
        attempts++;
        console.warn(`[429] Ждём ${retryAfter}с перед повтором (попытка ${attempts})...`);
        await new Promise(r => setTimeout(r, (retryAfter + 1) * 1000));
      } else {
        throw e;
      }
    }
  }
};

const session  = new StringSession(SESSION_STR);
const tgClient = new TelegramClient(session, API_ID, API_HASH, {
  connectionRetries: 5,
});
const state = { clientReady: false };

module.exports = { bot, tgClient, state, BOT_TOKEN, BOT_NAME, API_ID, API_HASH, Markup };
