'use strict';
const fs   = require('fs');
const path = require('path');

const DATA_DIR  = path.join(__dirname, 'data');
const CHATS_DIR = path.join(DATA_DIR, 'chats');

if (!fs.existsSync(DATA_DIR))  fs.mkdirSync(DATA_DIR,  { recursive: true });
if (!fs.existsSync(CHATS_DIR)) fs.mkdirSync(CHATS_DIR, { recursive: true });

const chatPath    = (id) => path.join(CHATS_DIR, `${id}.json`);
const profilePath = ()   => path.join(DATA_DIR, 'profiles.json');
const BALANCES_FILE = path.join(DATA_DIR, 'balances.json');
const BANK_FILE     = path.join(DATA_DIR, 'bank.json');
const BUSINESS_FILE = path.join(DATA_DIR, 'business.json');

// ─── ЧАТ ────────────────────────────────────────────────────────
const defaultChat = () => ({
  settings:    { antiLinks:false,captcha:false,locked:false,slowMode:0,warnMax:3,welcome:'',goodbye:'',rules:'' },
  stats:       { messages:0,joins:0,leaves:0,bans:0,mutes:0,warns:0 },
  warns:       {}, muted:{}, notes:{}, filters:{}, blacklist:[],
  adminList:   [], userStats:{}, reputation:{}, repCooldown:{}, polls:{},
});

function loadChat(chatId) {
  const p = chatPath(chatId);
  if (!fs.existsSync(p)) return defaultChat();
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return defaultChat(); }
}

function saveChat(chatId, data) {
  fs.writeFileSync(chatPath(chatId), JSON.stringify(data, null, 2));
}

function getChat(chatId) {
  const data = loadChat(chatId);
  const def  = defaultChat();
  if (!data.settings)    data.settings    = {};
  for (const k of Object.keys(def.settings))
    if (data.settings[k] === undefined) data.settings[k] = def.settings[k];
  if (!data.stats)       data.stats       = {};
  for (const k of Object.keys(def.stats))
    if (data.stats[k] === undefined) data.stats[k] = def.stats[k];
  if (!data.warns)       data.warns       = {};
  if (!data.muted)       data.muted       = {};
  if (!data.notes)       data.notes       = {};
  if (!data.filters)     data.filters     = {};
  if (!data.blacklist)   data.blacklist   = [];
  if (!data.adminList)   data.adminList   = [];
  if (!data.userStats)   data.userStats   = {};
  if (!data.reputation)  data.reputation  = {};
  if (!data.repCooldown) data.repCooldown = {};
  if (!data.polls)       data.polls       = {};
  return data;
}

// ─── ТРЕКИНГ СООБЩЕНИЙ ПО ДНЯМ ──────────────────────────────────
function trackDailyMessage(chatId, userId) {
  const chat = getChat(chatId);
  const uid  = String(userId);

  if (!chat.userStats[uid]) {
    chat.userStats[uid] = { messages: 0, dailyMessages: {} };
  }
  if (!chat.userStats[uid].dailyMessages) {
    chat.userStats[uid].dailyMessages = {};
  }

  const today = new Date().toISOString().slice(0, 10); // "2026-02-26"
  chat.userStats[uid].messages = (chat.userStats[uid].messages || 0) + 1;
  chat.userStats[uid].dailyMessages[today] = (chat.userStats[uid].dailyMessages[today] || 0) + 1;

  // Чистим данные старше 30 дней
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  for (const day of Object.keys(chat.userStats[uid].dailyMessages)) {
    if (day < cutoffStr) delete chat.userStats[uid].dailyMessages[day];
  }

  saveChat(chatId, chat);
}

// ─── ПРОФИЛИ (глобальные) ────────────────────────────────────────
function loadProfiles() {
  const p = profilePath();
  if (!fs.existsSync(p)) return {};
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
}

function saveProfiles(data) {
  fs.writeFileSync(profilePath(), JSON.stringify(data, null, 2));
}

function getProfile(userId) {
  const all = loadProfiles();
  const key = String(userId);
  if (!all[key]) {
    all[key] = {
      bio:          '',
      birthday:     '',
      location:     '',
      link:         '',
      nickname:     '',
      registeredAt: new Date().toISOString(),
    };
    saveProfiles(all);
  }
  if (!all[key].registeredAt) {
    all[key].registeredAt = new Date().toISOString();
    saveProfiles(all);
  }
  return all[key];
}

function setProfile(userId, fields) {
  const all = loadProfiles();
  const key = String(userId);
  if (!all[key]) all[key] = { bio:'',birthday:'',location:'',link:'',nickname:'',registeredAt: new Date().toISOString() };
  Object.assign(all[key], fields);
  saveProfiles(all);
}

// ─── БАЛАНС ─────────────────────────────────────────────────────
const _balances = (() => {
  if (!fs.existsSync(BALANCES_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(BALANCES_FILE, 'utf8')); } catch { return {}; }
})();

function _saveBalances() {
  fs.writeFileSync(BALANCES_FILE, JSON.stringify(_balances, null, 2));
}

function getBalance(userId) {
  const key = String(userId);
  if (_balances[key] === undefined) { _balances[key] = 10000; _saveBalances(); }
  return _balances[key];
}

function setBalance(userId, amount) {
  _balances[String(userId)] = Math.max(0, Math.floor(amount));
  _saveBalances();
}

function addBalance(userId, amount) {
  const cur = getBalance(userId);
  setBalance(userId, cur + amount);
  return getBalance(userId);
}

function takeBalance(userId, amount) {
  const cur = getBalance(userId);
  if (cur < amount) return false;
  setBalance(userId, cur - amount);
  return true;
}

// ─── БАНК ────────────────────────────────────────────────────────
const _bank = (() => {
  if (!fs.existsSync(BANK_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(BANK_FILE, 'utf8')); } catch { return {}; }
})();

function _saveBank() {
  fs.writeFileSync(BANK_FILE, JSON.stringify(_bank, null, 2));
}

function getBankBalance(userId) {
  const key = String(userId);
  if (_bank[key] === undefined) { _bank[key] = 0; _saveBank(); }
  return _bank[key];
}

function depositBank(userId, amount) {
  const bal = getBalance(userId);
  amount = Math.min(amount, bal);
  if (amount <= 0) return false;
  setBalance(userId, bal - amount);
  _bank[String(userId)] = (_bank[String(userId)] || 0) + amount;
  _saveBank();
  return true;
}

function withdrawBank(userId, amount) {
  const bankBal = getBankBalance(userId);
  amount = Math.min(amount, bankBal);
  if (amount <= 0) return false;
  _bank[String(userId)] = bankBal - amount;
  _saveBank();
  addBalance(userId, amount);
  return true;
}

// ─── БИЗНЕС ──────────────────────────────────────────────────────
const _business = (() => {
  if (!fs.existsSync(BUSINESS_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(BUSINESS_FILE, 'utf8')); } catch { return {}; }
})();

function _saveBusiness() {
  fs.writeFileSync(BUSINESS_FILE, JSON.stringify(_business, null, 2));
}

function getBusiness(userId) {
  return _business[String(userId)] || null;
}

function createBusiness(userId) {
  if (!takeBalance(userId, 50000)) return false;
  _business[String(userId)] = {
    territory:   10,
    level:       10,
    lastCollect: Date.now(),
    taxStart:    Date.now(),
    taxPaid:     true,
    createdAt:   Date.now(),
  };
  _saveBusiness();
  return true;
}

function saveBusiness(userId, data) {
  _business[String(userId)] = data;
  _saveBusiness();
}

function getBusinessIncome(biz) {
  return 150000 + (biz.level - 10) * 20000;
}

function getBusinessProfit(biz) {
  return 250000 + (biz.level - 10) * 25000 + (biz.territory - 10) * 10000;
}

function getAccumulatedProfit(biz) {
  const hoursPassed = (Date.now() - biz.lastCollect) / 3600000;
  return Math.floor(getBusinessProfit(biz) * hoursPassed);
}

function getCurrentTax(biz) {
  const hoursPassed = (Date.now() - biz.taxStart) / 3600000;
  const speed = 1 + (biz.level - 10) * 0.1 + (biz.territory - 10) * 0.05;
  const progress = Math.min(hoursPassed * speed / 15, 1);
  return Math.floor(1500000 * progress);
}

function upgradeTerritoryPrice(biz) {
  return 10000 + (biz.territory - 10) * 5000;
}

function upgradeLevelPrice(biz) {
  return 10000 + (biz.level - 10) * 5000;
}

module.exports = {
  getChat, saveChat,
  getProfile, setProfile,
  getBalance, setBalance, addBalance, takeBalance,
  getBankBalance, depositBank, withdrawBank,
  getBusiness, createBusiness, saveBusiness,
  getBusinessIncome, getBusinessProfit,
  getAccumulatedProfit, getCurrentTax,
  upgradeTerritoryPrice, upgradeLevelPrice,
  trackDailyMessage,  // <-- новый экспорт
};
