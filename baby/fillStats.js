const DB = require('./db');

const chatId = '-1003833647221';   // твой чат
const userId = '8493792041';       // твой аккаунт

const chat = DB.getChat(chatId);

if (!chat.userStats) chat.userStats = {};
if (!chat.userStats[userId]) chat.userStats[userId] = { messages: 0 };
if (!chat.userStats[userId].dailyMessages) chat.userStats[userId].dailyMessages = {};

const today = new Date();
const vals  = [380, 210, 0, 0, 0, 820, 980, 570, 0, 260, 240, 40, 560, 0];

for (let i = 13; i >= 0; i--) {
  const d   = new Date(today);
  d.setDate(d.getDate() - i);
  const key = d.toISOString().slice(0, 10);
  chat.userStats[userId].dailyMessages[key] = vals[13 - i];
}

DB.saveChat(chatId, chat);
console.log('OK');
