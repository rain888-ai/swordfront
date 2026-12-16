// ============================================================================
// 《剑阵天门 · SWORDFRONT》 — 1080×1440 HD Battle Share Poster Generator
// ============================================================================

import { ITEM_BY_ID } from './catalog.js';

function drawChamferRect(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

export async function generateBattlePoster({
  coverImgEl,
  emblemImgEl,
  thumbs,
  nickname,
  score,
  distance,
  kills,
  bossKills,
  maxCombo,
  extremeDodges,
  jadeEarned,
  swordCount,
  tierName,
  equippedIds,
}) {
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Deep Celestial Navy Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#071427');
  bgGrad.addColorStop(0.5, '#0b1e38');
  bgGrad.addColorStop(1, '#061020');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Hero Key Art Top Banner (cover.jpg)
  if (coverImgEl && coverImgEl.complete && coverImgEl.naturalWidth > 0) {
    const bannerH = 560;
    const scale = Math.max(W / coverImgEl.naturalWidth, bannerH / coverImgEl.naturalHeight);
    const dw = coverImgEl.naturalWidth * scale;
    const dh = coverImgEl.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, bannerH);
    ctx.clip();
    ctx.drawImage(coverImgEl, (W - dw) * 0.5, (bannerH - dh) * 0.35, dw, dh);
    ctx.restore();

    const fade = ctx.createLinearGradient(0, 120, 0, bannerH);
    fade.addColorStop(0, 'rgba(7, 20, 39, 0.12)');
    fade.addColorStop(0.65, 'rgba(8, 22, 42, 0.72)');
    fade.addColorStop(1, '#091a31');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, bannerH);
  }

  // Outer Tactical Frame Border
  ctx.strokeStyle = 'rgba(62, 240, 224, 0.38)';
  ctx.lineWidth = 3;
  drawChamferRect(ctx, 32, 32, W - 64, H - 64, 28);
  ctx.stroke();

  // Top Eyebrow & Title Lockup
  ctx.fillStyle = '#3ef0e0';
  ctx.font = '800 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('SWORDFRONT · 九霄天门御剑战报', 76, 385);

  ctx.font = '900 88px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#e6fbff';
  ctx.fillText('剑阵', 72, 482);
  ctx.fillStyle = '#ffd24a';
  ctx.fillText('天门', 258, 482);

  // Player Name & Date Tag
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  ctx.fillStyle = '#c8dff8';
  ctx.font = '700 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`御剑尊者：${nickname || '无名剑修'}   ·   ${dateStr}`, 76, 534);

  // 3. Hero Total Score Plaque
  drawChamferRect(ctx, 72, 572, W - 144, 178, 22);
  ctx.fillStyle = 'rgba(13, 35, 64, 0.92)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffd24a';
  ctx.stroke();

  ctx.fillStyle = '#9dc0e6';
  ctx.font = '800 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('本局斩妖总战绩', 110, 626);

  ctx.fillStyle = '#ffd24a';
  ctx.font = '900 84px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`${score.toLocaleString()} 分`, 108, 716);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#3ef0e0';
  ctx.font = '900 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(tierName, W - 110, 650);
  ctx.fillStyle = '#eef6ff';
  ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`周天飞剑 ${swordCount} 柄`, W - 110, 698);
  ctx.textAlign = 'left';

  // 4. 6-Tile Tactical Metrics Grid
  const metrics = [
    ['御剑推进', `${Math.floor(distance)} m`],
    ['斩灭妖物', `${kills}`],
    ['伏诛魔尊', `${bossKills}`],
    ['最高连斩', `${maxCombo} 连`],
    ['极限御剑', `${extremeDodges} 次`],
    ['本局仙玉', `★ ${jadeEarned}`],
  ];

  const colW = (W - 144 - 36) / 3;
  const rowH = 126;
  metrics.forEach(([label, val], idx) => {
    const c = idx % 3;
    const r = Math.floor(idx / 3);
    const tx = 72 + c * (colW + 18);
    const ty = 780 + r * (rowH + 18);

    drawChamferRect(ctx, tx, ty, colW, rowH, 14);
    ctx.fillStyle = 'rgba(16, 42, 76, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(116, 194, 255, 0.32)';
    ctx.stroke();

    ctx.fillStyle = '#9bb8db';
    ctx.font = '700 23px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(label, tx + 24, ty + 44);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(val, tx + 24, ty + 98);
  });

  // 5. Equipped Sword-Arts & Dharma Treasures Strip
  ctx.fillStyle = '#7be9ff';
  ctx.font = '800 25px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('本局融合剑诀与护道法器', 76, 1108);

  const uniqueIds = (equippedIds || []).slice(0, 6);
  const slotW = (W - 144 - 50) / 6;
  for (let i = 0; i < uniqueIds.length; i++) {
    const id = uniqueIds[i];
    const item = ITEM_BY_ID[id];
    if (!item) continue;
    const sx = 72 + i * (slotW + 10);
    const sy = 1128;

    drawChamferRect(ctx, sx, sy, slotW, 146, 12);
    ctx.fillStyle = 'rgba(12, 31, 58, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 210, 74, 0.45)';
    ctx.stroke();

    if (thumbs && thumbs[id]) {
      const im = new Image();
      im.src = thumbs[id];
      await new Promise((res) => {
        if (im.complete) res();
        else { im.onload = res; im.onerror = res; }
      });
      if (im.naturalWidth > 0) {
        ctx.drawImage(im, sx + (slotW - 86) / 2, sy + 10, 86, 86);
      }
    }

    ctx.fillStyle = '#eef6ff';
    ctx.textAlign = 'center';
    ctx.font = '800 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(item.short, sx + slotW / 2, sy + 126);
    ctx.textAlign = 'left';
  }

  // 6. Creator Signature Footer (@RainG999)
  ctx.fillStyle = 'rgba(7, 17, 32, 0.92)';
  drawChamferRect(ctx, 72, 1306, W - 144, 78, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(62, 240, 224, 0.4)';
  ctx.stroke();

  if (emblemImgEl && emblemImgEl.complete && emblemImgEl.naturalWidth > 0) {
    ctx.drawImage(emblemImgEl, 92, 1319, 52, 52);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 25px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('剑阵天门 · SWORDFRONT', 162, 1353);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd24a';
  ctx.font = '800 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('作者 RainG · @RainG999', W - 96, 1353);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export async function generateTop10Poster({
  coverImgEl,
  emblemImgEl,
  tabTitle = '天门总榜 · TOP 10',
  rows = [],
  myRank = null,
  myName = '',
  myScore = 0,
  weekKey = '',
  totalPlayers = 0,
}) {
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Deep Celestial Navy Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#071427');
  bgGrad.addColorStop(0.55, '#0b1e38');
  bgGrad.addColorStop(1, '#050e1d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Key Art Header Banner
  if (coverImgEl && coverImgEl.complete && coverImgEl.naturalWidth > 0) {
    const bannerH = 330;
    const scale = Math.max(W / coverImgEl.naturalWidth, bannerH / coverImgEl.naturalHeight);
    const dw = coverImgEl.naturalWidth * scale;
    const dh = coverImgEl.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, bannerH);
    ctx.clip();
    ctx.drawImage(coverImgEl, (W - dw) * 0.5, (bannerH - dh) * 0.28, dw, dh);
    ctx.restore();

    const fade = ctx.createLinearGradient(0, 40, 0, bannerH);
    fade.addColorStop(0, 'rgba(7, 20, 39, 0.25)');
    fade.addColorStop(0.6, 'rgba(8, 22, 42, 0.78)');
    fade.addColorStop(1, '#091a31');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, bannerH);
  }

  // Outer Frame Border
  ctx.strokeStyle = 'rgba(255, 210, 74, 0.45)';
  ctx.lineWidth = 3;
  drawChamferRect(ctx, 32, 32, W - 64, H - 64, 28);
  ctx.stroke();

  // Header Typography
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  ctx.fillStyle = '#3ef0e0';
  ctx.font = '800 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`SWORDFRONT · ${weekKey ? `${weekKey} ` : ''}全服实时战榜`, 72, 136);

  ctx.font = '900 72px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(tabTitle, 70, 224);

  ctx.fillStyle = '#c4dbf5';
  ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`更新至 ${dateStr}${totalPlayers > 0 ? ` · 全服 ${totalPlayers} 位剑修在榜` : ''}`, 72, 274);

  // My Rank Ribbon Callout
  drawChamferRect(ctx, 72, 306, W - 144, 72, 14);
  ctx.fillStyle = 'rgba(18, 48, 84, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(62, 240, 224, 0.55)';
  ctx.stroke();

  ctx.fillStyle = '#3ef0e0';
  ctx.font = '900 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  const mySummary = myRank
    ? `我的排位：第 ${myRank} 名 · ${myName || '本机剑主'}（${Number(myScore || 0).toLocaleString()} 分）`
    : myScore > 0
      ? `本机最高：${Number(myScore).toLocaleString()} 分 · 填道号即可公开登榜`
      : '立即御剑出战，争夺九霄天门十强席位！';
  ctx.fillText(mySummary, 102, 351);

  // 3. Top-10 Rows List
  const topRows = rows.slice(0, 10);
  const startY = 402;
  const rowH = 82;
  const gap = 8;

  topRows.forEach((row, idx) => {
    const ry = startY + idx * (rowH + gap);
    const rank = row.rank || idx + 1;
    const isTop1 = rank === 1;
    const isTop2 = rank === 2;
    const isTop3 = rank === 3;

    drawChamferRect(ctx, 72, ry, W - 144, rowH, 12);
    ctx.fillStyle = row.isMe
      ? 'rgba(20, 74, 96, 0.88)'
      : isTop1
        ? 'rgba(72, 54, 16, 0.62)'
        : isTop2
          ? 'rgba(42, 58, 78, 0.62)'
          : isTop3
            ? 'rgba(64, 38, 22, 0.58)'
            : 'rgba(13, 31, 56, 0.78)';
    ctx.fill();
    ctx.lineWidth = row.isMe || rank <= 3 ? 2 : 1;
    ctx.strokeStyle = row.isMe
      ? '#3ef0e0'
      : isTop1
        ? '#ffd24a'
        : isTop2
          ? '#d6e3f2'
          : isTop3
            ? '#f09b5c'
            : 'rgba(116, 178, 240, 0.22)';
    ctx.stroke();

    // Rank Shield Badge
    const bx = 94;
    const by = ry + 16;
    drawChamferRect(ctx, bx, by, 50, 50, 8);
    ctx.fillStyle = isTop1 ? '#ffd24a' : isTop2 ? '#dce7f5' : isTop3 ? '#eb9452' : 'rgba(28, 56, 92, 0.9)';
    ctx.fill();
    ctx.fillStyle = rank <= 3 ? '#0a1628' : '#b8d2f0';
    ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(rank), bx + 25, by + 35);
    ctx.textAlign = 'left';

    // Nickname + Build Meta
    ctx.fillStyle = row.isMe ? '#5bfcf0' : '#ffffff';
    ctx.font = '900 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${row.name}${row.isMe ? ' (我)' : ''}`, 166, ry + 38);

    ctx.fillStyle = '#8ec7e6';
    ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    const metaParts = [];
    if (row.dist > 0) metaParts.push(`${Number(row.dist).toLocaleString()} m`);
    if (row.bosses > 0) metaParts.push(`魔尊 ×${row.bosses}`);
    if (row.buildTag) metaParts.push(row.buildTag);
    ctx.fillText(metaParts.join(' · ') || '九霄剑阵', 166, ry + 67);

    // Score
    ctx.textAlign = 'right';
    ctx.fillStyle = isTop1 ? '#ffd24a' : isTop2 ? '#eef6ff' : isTop3 ? '#ffb074' : '#ffffff';
    ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(Number(row.score || 0).toLocaleString(), W - 98, ry + 52);
    ctx.textAlign = 'left';
  });

  // 4. Footer Watermark (@RainG999)
  drawChamferRect(ctx, 72, 1306, W - 144, 78, 14);
  ctx.fillStyle = 'rgba(7, 17, 32, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(62, 240, 224, 0.42)';
  ctx.stroke();

  if (emblemImgEl && emblemImgEl.complete && emblemImgEl.naturalWidth > 0) {
    ctx.drawImage(emblemImgEl, 92, 1319, 52, 52);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 25px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('剑阵天门 · SWORDFRONT', 162, 1353);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd24a';
  ctx.font = '800 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('作者 RainG · @RainG999', W - 96, 1353);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

