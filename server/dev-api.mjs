#!/usr/bin/env node
// ============================================================================
// 《剑阵天门 · SWORDFRONT》 — Local Full-Stack Dev & QA Server
// Serves static assets + exact same /api/leaderboard, /api/run/*, /api/profile contract
// ============================================================================

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  assignTiedRanks,
  getBeijingWeekKey,
  isValidClientId,
  sanitizeNickname,
  signRunToken,
  verifyRunPlausibility,
} from '../functions/api/_shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8789);
const SECRET = process.env.LEADERBOARD_SECRET || 'swordfront-live-v5';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const now = Date.now();
const curWeek = getBeijingWeekKey(now);

// Seed realistic competitive ladder (from veteran masters down to approachable scores so new runs climb live!)
const SEED_ROWS = [
  { client_id: 'seed_01', nickname: '太虚剑首·凌霄', score: 684200, dist: 14820, bosses: 24, swords: 36, build_tag: '太虚两仪剑 · 白虎护法', weapon_id: 'taiyi', updated_at: now - 3600_000 * 6 },
  { client_id: 'seed_02', nickname: 'RainG999', score: 512800, dist: 11240, bosses: 18, swords: 36, build_tag: '焚天玄凰剑 · 应龙护法', weapon_id: 'chiyan', updated_at: now - 3600_000 * 5 },
  { client_id: 'seed_03', nickname: '青莲居士', score: 398450, dist: 8960, bosses: 14, swords: 32, build_tag: '青冥万剑诀 · 朱雀翼', weapon_id: 'qingming', updated_at: now - 3600_000 * 4 },
  { client_id: 'seed_04', nickname: '紫霄御剑人', score: 264100, dist: 6420, bosses: 10, swords: 28, build_tag: '紫电奔雷剑 · 雷鼓阵', weapon_id: 'liuguang', updated_at: now - 3600_000 * 3 },
  { client_id: 'seed_05', nickname: '云海听剑', score: 148900, dist: 3890, bosses: 6, swords: 24, build_tag: '寒霜剑意 · 玄武甲', weapon_id: 'qingming', updated_at: now - 3600_000 * 2 },
  { client_id: 'seed_06', nickname: '松风剑客', score: 78400, dist: 2180, bosses: 3, swords: 19, build_tag: '赤炎焚天剑 · 聚灵葫芦', weapon_id: 'chiyan', updated_at: now - 3600_000 * 2 },
  { client_id: 'seed_07', nickname: '醉挽星河', score: 32600, dist: 1120, bosses: 2, swords: 15, build_tag: '流光追影剑 · 灵剑护卫', weapon_id: 'liuguang', updated_at: now - 3600_000 },
  { client_id: 'seed_08', nickname: '白衣渡天门', score: 14200, dist: 580, bosses: 1, swords: 12, build_tag: '青冥本命剑 · 镇妖宝塔', weapon_id: 'qingming', updated_at: now - 1800_000 },
  { client_id: 'seed_09', nickname: '问剑初途', score: 5400, dist: 290, bosses: 0, swords: 8, build_tag: '青冥剑阵 · 寒冰印', weapon_id: 'qingming', updated_at: now - 900_000 },
  { client_id: 'seed_10', nickname: '小剑童', score: 1650, dist: 120, bosses: 0, swords: 5, build_tag: '凡铁剑阵', weapon_id: 'qingming', updated_at: now - 300_000 },
];

const db = {
  players: new Map(),
  sessions: new Map(),
  all: new Map(),
  weekly: new Map(), // `${weekKey}:${clientId}` -> row
};

for (const r of SEED_ROWS) {
  db.players.set(r.client_id, { client_id: r.client_id, nickname: r.nickname, updated_at: r.updated_at });
  db.all.set(r.client_id, { ...r, claimed: 1, duration_sec: 120 });
  db.weekly.set(`${curWeek}:${r.client_id}`, { ...r, week_key: curWeek, claimed: 1, duration_sec: 120 });
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 256) reject(new Error('TOO_LARGE'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function getSortedBoard(tab, weekKey) {
  const arr = [];
  if (tab === 'weekly') {
    for (const row of db.weekly.values()) {
      if (row.week_key === weekKey && row.claimed === 1) arr.push(row);
    }
  } else {
    for (const row of db.all.values()) {
      if (row.claimed === 1) arr.push(row);
    }
  }
  arr.sort((a, b) => (b.score - a.score) || (a.updated_at - b.updated_at));
  return arr;
}

function computeMyRank(tab, weekKey, clientId) {
  const myRow = tab === 'weekly' ? db.weekly.get(`${weekKey}:${clientId}`) : db.all.get(clientId);
  if (!myRow) return null;
  if (!myRow.claimed) {
    return {
      claimed: false,
      nickname: myRow.nickname,
      score: myRow.score,
      dist: myRow.dist,
      bosses: myRow.bosses,
      swords: myRow.swords,
      buildTag: myRow.build_tag,
      rank: null,
      nextTarget: null,
    };
  }
  const sorted = getSortedBoard(tab, weekKey);
  let aboveCount = 0;
  let nextRow = null;
  for (const r of sorted) {
    if (r.score > myRow.score) {
      aboveCount++;
      nextRow = r; // sorted desc -> last one with score > myRow.score is the closest opponent above
    }
  }
  return {
    claimed: true,
    nickname: myRow.nickname,
    score: myRow.score,
    dist: myRow.dist,
    bosses: myRow.bosses,
    swords: myRow.swords,
    buildTag: myRow.build_tag,
    rank: aboveCount + 1,
    nextTarget: nextRow ? { name: nextRow.nickname, score: nextRow.score, gap: nextRow.score - myRow.score } : null,
  };
}

function upsertScore(map, key, row) {
  const prev = map.get(key);
  if (!prev) {
    map.set(key, { ...row });
    return;
  }
  const keepNew = row.score > prev.score;
  map.set(key, {
    ...prev,
    nickname: row.claimed ? row.nickname : prev.nickname,
    claimed: Math.max(prev.claimed, row.claimed),
    score: keepNew ? row.score : prev.score,
    dist: keepNew ? row.dist : prev.dist,
    bosses: keepNew ? row.bosses : prev.bosses,
    swords: keepNew ? row.swords : prev.swords,
    build_tag: keepNew ? row.build_tag : prev.build_tag,
    weapon_id: keepNew ? row.weapon_id : prev.weapon_id,
    duration_sec: keepNew ? row.duration_sec : prev.duration_sec,
    updated_at: keepNew ? row.updated_at : prev.updated_at,
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  // API Routes
  if (pathname === '/api/run/start' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (!isValidClientId(body.clientId)) return sendJson(res, { ok: false, error: 'INVALID_CLIENT_ID' }, 400);
      const nowMs = Date.now();
      const weekKey = getBeijingWeekKey(nowMs);
      const runId = crypto.randomUUID();
      const runToken = await signRunToken(runId, body.clientId, nowMs, SECRET);
      db.sessions.set(runId, { run_id: runId, client_id: body.clientId, started_at: nowMs, week_key: weekKey, status: 'open' });
      return sendJson(res, { ok: true, runId, runToken, startedAt: nowMs, weekKey, serverTime: nowMs });
    } catch {
      return sendJson(res, { ok: false, error: 'BAD_REQUEST' }, 400);
    }
  }

  if (pathname === '/api/run/submit' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const clientId = body.clientId;
      if (!isValidClientId(clientId)) return sendJson(res, { ok: false, error: 'INVALID_CLIENT_ID' }, 400);
      const nowMs = Date.now();
      let sessionRow = null;
      let weekKey = getBeijingWeekKey(nowMs);
      if (body.runId && body.runToken) {
        sessionRow = db.sessions.get(body.runId) || null;
        if (sessionRow) {
          if (sessionRow.client_id !== clientId) return sendJson(res, { ok: false, verified: false, reason: '会话身份不匹配' }, 403);
          if (sessionRow.status === 'submitted') return sendJson(res, { ok: false, verified: false, reason: '该局战绩已核验提交' }, 409);
          const expected = await signRunToken(sessionRow.run_id, clientId, sessionRow.started_at, SECRET);
          if (expected !== body.runToken) return sendJson(res, { ok: false, verified: false, reason: '核验签名无效' }, 403);
          weekKey = sessionRow.week_key;
        }
      }
      const check = verifyRunPlausibility(body, sessionRow, nowMs);
      if (!check.ok) return sendJson(res, { ok: false, verified: false, reason: check.reason }, 422);

      const c = check.clean;
      let nickname = sanitizeNickname(body.nickname);
      if (!nickname && db.players.has(clientId)) nickname = db.players.get(clientId).nickname;
      const claimed = nickname ? 1 : 0;

      const prevMe = computeMyRank('all', weekKey, clientId);
      if (nickname) db.players.set(clientId, { client_id: clientId, nickname, updated_at: nowMs });

      const baseRow = {
        client_id: clientId,
        nickname,
        claimed,
        score: c.score,
        dist: c.dist,
        bosses: c.bosses,
        swords: c.swords,
        build_tag: c.buildTag,
        weapon_id: c.weaponId,
        duration_sec: c.durationSec,
        updated_at: nowMs,
      };
      upsertScore(db.all, clientId, baseRow);
      const currentWeekKey = getBeijingWeekKey(nowMs);
      if (weekKey === currentWeekKey) {
        upsertScore(db.weekly, `${currentWeekKey}:${clientId}`, { ...baseRow, week_key: currentWeekKey });
      }
      if (sessionRow) sessionRow.status = 'submitted';

      const nextAll = computeMyRank('all', currentWeekKey, clientId);
      const nextWeek = computeMyRank('weekly', currentWeekKey, clientId);
      const rankDelta = prevMe?.rank && nextAll?.rank ? prevMe.rank - nextAll.rank : 0;
      return sendJson(res, {
        ok: true,
        verified: true,
        claimed: Boolean(claimed),
        nickname,
        allRank: nextAll?.rank ?? null,
        weekRank: nextWeek?.rank ?? null,
        bestScore: nextAll?.score ?? c.score,
        rankDelta,
        nextTarget: nextAll?.nextTarget ?? null,
        weekKey: currentWeekKey,
        serverTime: nowMs,
      });
    } catch {
      return sendJson(res, { ok: false, error: 'BAD_REQUEST' }, 400);
    }
  }

  if (pathname === '/api/leaderboard' && req.method === 'GET') {
    const tab = url.searchParams.get('tab') === 'weekly' ? 'weekly' : 'all';
    const clientId = url.searchParams.get('clientId') || '';
    const nowMs = Date.now();
    const weekKey = getBeijingWeekKey(nowMs);
    const sorted = getSortedBoard(tab, weekKey);
    const rows = assignTiedRanks(
      sorted.slice(0, 50).map((row) => ({
        name: row.nickname,
        score: row.score,
        dist: row.dist,
        bosses: row.bosses,
        swords: row.swords,
        buildTag: row.build_tag,
        weaponId: row.weapon_id,
        updatedAt: row.updated_at,
        isMe: Boolean(clientId && row.client_id === clientId),
      }))
    );
    const me = isValidClientId(clientId) ? computeMyRank(tab, weekKey, clientId) : null;
    return sendJson(res, {
      ok: true,
      tab,
      weekKey,
      serverTime: nowMs,
      totalPlayers: sorted.length,
      rows,
      me,
    });
  }

  if (pathname === '/api/profile' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const clientId = body.clientId;
      if (!isValidClientId(clientId)) return sendJson(res, { ok: false, error: 'INVALID_CLIENT_ID' }, 400);
      const nickname = sanitizeNickname(body.nickname);
      if (!nickname) return sendJson(res, { ok: false, error: 'INVALID_NICKNAME', reason: '请输入 1-12 位有效道号' }, 400);
      const nowMs = Date.now();
      const weekKey = getBeijingWeekKey(nowMs);
      db.players.set(clientId, { client_id: clientId, nickname, updated_at: nowMs });
      if (db.all.has(clientId)) {
        const r = db.all.get(clientId);
        r.nickname = nickname;
        r.claimed = 1;
      }
      for (const r of db.weekly.values()) {
        if (r.client_id === clientId) {
          r.nickname = nickname;
          r.claimed = 1;
        }
      }
      const me = computeMyRank('all', weekKey, clientId);
      return sendJson(res, { ok: true, nickname, allRank: me?.rank ?? null, weekKey, serverTime: nowMs });
    } catch {
      return sendJson(res, { ok: false, error: 'BAD_REQUEST' }, 400);
    }
  }

  // Static file serving
  let relPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const fullPath = path.resolve(ROOT, '.' + relPath);
  if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[Swordfront Dev API] Listening on http://127.0.0.1:${PORT} (week=${curWeek})`);
});
