'use strict';
const { createCanvas, loadImage } = require('canvas');
const https = require('https');
const http  = require('http');

function fetchImage(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}

async function generateProfileCard(data, avatarUrl = null) {
  const W = 700, H = 380;
  const canvas = createCanvas(W, H);
  const ctx    = canvas.getContext('2d');

  // фон
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0,   '#1a1a2e');
  grad.addColorStop(0.5, '#16213e');
  grad.addColorStop(1,   '#0f3460');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // левая полоска
  ctx.fillStyle = '#e94560';
  ctx.fillRect(0, 0, 4, H);

  // аватарка
  const AR = 72, AX = 24, AY = 24;
  ctx.save();
  ctx.beginPath();
  ctx.arc(AX + AR / 2, AY + AR / 2, AR / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarUrl) {
    try {
      const buf = await fetchImage(avatarUrl);
      const img = await loadImage(buf);
      ctx.drawImage(img, AX, AY, AR, AR);
    } catch {
      ctx.fillStyle = '#2a2a4a';
      ctx.fillRect(AX, AY, AR, AR);
    }
  } else {
    ctx.fillStyle = '#2a2a4a';
    ctx.fillRect(AX, AY, AR, AR);
  }
  ctx.restore();
  ctx.strokeStyle = '#e94560';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(AX + AR / 2, AY + AR / 2, AR / 2, 0, Math.PI * 2);
  ctx.stroke();

  // имя
  const TX = AX + AR + 16;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Sans';
  ctx.textAlign = 'left';
  ctx.fillText(data.displayName || 'Пользователь', TX, 46);

  // ранг
  const rankText = `${data.rankEmoji || '▫️'} [${data.rank || 0}] ${data.rankName || 'нет'}`;
  const badgeW = ctx.measureText(rankText).width + 16;
  ctx.fillStyle = '#e94560';
  ctx.fillRect(TX, 58, badgeW, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px Sans';
  ctx.fillText(rankText, TX + 8, 74);

  // заголовок графика
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Sans';
  ctx.textAlign = 'center';
  ctx.fillText('Статистика активности', W / 2, 132);

  // ----- БАЗОВЫЙ ГРАФИК СТОЛБЦОВ -----
  const DAYS = 14;
  const today = new Date();
  const daily = data.dailyMessages || {};
  const labels = [];
  const values = [];

  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = String(d.getDate()).padStart(2,'0') + '.' + String(d.getMonth()+1).padStart(2,'0');
    labels.push(label);
    values.push(daily[key] || 0);
  }

  const maxVal = Math.max(...values, 1);
  const GX = 50, GY = 150, GW = W - 100, GH = 190;
  const BOTTOM = GY + GH;
  const barW = Math.floor(GW / DAYS) - 4;

  ctx.textAlign = 'center';

  values.forEach((val, i) => {
    const barH = val > 0 ? Math.max(4, Math.round((val / maxVal) * GH)) : 2;
    const bx = GX + i * (GW / DAYS) + 2;
    const by = BOTTOM - barH;

    const barGrad = ctx.createLinearGradient(bx, by, bx, BOTTOM);
    barGrad.addColorStop(0, '#e94560');
    barGrad.addColorStop(1, '#a01535');
    ctx.fillStyle = barGrad;
    ctx.fillRect(bx, by, barW, barH);

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '10px Sans';
    ctx.fillText(labels[i], bx + barW / 2, BOTTOM + 12);
  });

  // ID
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.font = '10px Sans';
  ctx.textAlign = 'right';
  ctx.fillText(`ID: ${data.userId || ''}`, W - 10, H - 8);

  return canvas.toBuffer('image/png');
}

module.exports = { generateProfileCard };
