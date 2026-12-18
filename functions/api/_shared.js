// ============================================================================
// 《剑阵天门 · SWORDFRONT》 — Shared Leaderboard Utilities & Anti-Tamper Validator
// ============================================================================

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

export function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export function handleOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// Compute ISO Week Key anchored strictly to Monday 00:00 Beijing Time (UTC+8)
export function getBeijingWeekKey(nowMs = Date.now()) {
  const bjMs = nowMs + 8 * 3600 * 1000;
  const d = new Date(bjMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const date = d.getUTCDate();
  const temp = new Date(Date.UTC(year, month, date));
  const dayNum = temp.getUTCDay() || 7; // Mon=1 .. Sun=7
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp - yearStart) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function isValidClientId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

// 1-12 chars: CJK, letters, digits, space, dot, hyphen, underscore, middot
export function sanitizeNickname(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  if (!cleaned) return '';
  if (!/^[\u4e00-\u9fa5\u3040-\u30ffA-Za-z0-9 ._·-]+$/.test(cleaned)) {
    return cleaned.replace(/[^\u4e00-\u9fa5\u3040-\u30ffA-Za-z0-9 ._·-]/g, '').trim().slice(0, 12);
  }
  return cleaned;
}

export function sanitizeBuildTag(raw) {
  if (typeof raw !== 'string') return '青冥剑阵';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 28);
  return cleaned || '青冥剑阵';
}

export async function signRunToken(runId, clientId, startedAt, secret) {
  const data = new TextEncoder().encode(`${runId}:${clientId}:${startedAt}:${secret || 'swordfront-live-v5'}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Anti-tamper plausibility validation for run submissions
export function verifyRunPlausibility(payload, sessionRow, nowMs = Date.now()) {
  const score = Math.floor(Number(payload.score) || 0);
  const dist = Math.floor(Number(payload.dist) || 0);
  const bosses = Math.floor(Number(payload.bosses) || 0);
  const kills = Math.floor(Number(payload.kills) || 0);
  const maxCombo = Math.floor(Number(payload.maxCombo) || 0);
  const extremeDodges = Math.floor(Number(payload.extremeDodges) || 0);
  const swords = Math.floor(Number(payload.swords) || 1);
  const durationSec = Math.floor(Number(payload.durationSec) || 0);

  if (score < 0 || score > 50_000_000) return { ok: false, reason: '分数超出合理上限' };
  if (dist < 0 || dist > 200_000) return { ok: false, reason: '推进里程异常' };
  if (bosses < 0 || bosses > 400) return { ok: false, reason: '首领击杀数异常' };
  if (swords < 1 || swords > 36) return { ok: false, reason: '飞剑数量异常' };
  if (durationSec < 1 || durationSec > 86_400) return { ok: false, reason: '对局时长异常' };

  // If online session exists, ensure server wall-clock elapsed time is consistent (allows pauses)
  if (sessionRow) {
    const wallSec = Math.max(1, Math.floor((nowMs - sessionRow.started_at) / 1000) + 6);
    if (durationSec > wallSec + 20) {
      return { ok: false, reason: '对局时钟核验未通过' };
    }
  }

  // Distance vs duration ceiling (max speed ~34 m/s + safety margin)
  const maxPlausibleDist = Math.max(150, durationSec * 44 + 80);
  if (dist > maxPlausibleDist) {
    return { ok: false, reason: '推进速率超过剑阵上限' };
  }

  // Boss count vs distance (boss spawns every ~550m)
  const maxPlausibleBosses = Math.floor(dist / 360) + 1;
  if (bosses > maxPlausibleBosses) {
    return { ok: false, reason: '首领节奏与里程不符' };
  }

  // Score ceiling vs distance, kills, bosses, combo & extreme dodges
  const scoreCeiling = Math.max(
    6000,
    dist * 240 + kills * 420 + bosses * 28000 + maxCombo * 120 + extremeDodges * 650 + durationSec * 900
  );
  if (score > scoreCeiling) {
    return { ok: false, reason: '战绩增幅超出对局核验范围' };
  }

  // Segmented checkpoints monotonic verification
  if (Array.isArray(payload.checkpoints) && payload.checkpoints.length > 0) {
    let prevDist = -1;
    let prevScore = -1;
    for (const cp of payload.checkpoints.slice(0, 64)) {
      const cd = Number(cp.d) || 0;
      const cs = Number(cp.s) || 0;
      if (cd < prevDist || cs < prevScore) {
        return { ok: false, reason: '分段核验轨迹不一致' };
      }
      prevDist = cd;
      prevScore = cs;
    }
    if (prevDist > dist + 60 || prevScore > score + 500) {
      return { ok: false, reason: '分段终点数据不匹配' };
    }
  }

  return {
    ok: true,
    clean: {
      score,
      dist,
      bosses,
      kills,
      maxCombo,
      extremeDodges,
      swords,
      durationSec,
      buildTag: sanitizeBuildTag(payload.buildTag),
      weaponId: typeof payload.weaponId === 'string' ? payload.weaponId.slice(0, 24) : 'qingming',
    },
  };
}

// Assign competition ranks with ties sharing rank (同分并列: 1, 2, 2, 4)
export function assignTiedRanks(rows) {
  let prevScore = null;
  let currentRank = 0;
  return rows.map((row, idx) => {
    if (prevScore === null || row.score !== prevScore) {
      currentRank = idx + 1;
      prevScore = row.score;
    }
    return { ...row, rank: currentRank };
  });
}

// Auto-initialize D1 tables once per Worker isolate so zero manual SQL CLI steps are required
let _schemaReady = false;
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS players (client_id TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS run_sessions (run_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, started_at INTEGER NOT NULL, week_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open')`,
  `CREATE TABLE IF NOT EXISTS scores_all (client_id TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', claimed INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL, dist INTEGER NOT NULL, bosses INTEGER NOT NULL DEFAULT 0, swords INTEGER NOT NULL DEFAULT 1, build_tag TEXT NOT NULL DEFAULT '青冥剑阵', weapon_id TEXT NOT NULL DEFAULT 'qingming', duration_sec INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_scores_all_rank ON scores_all (claimed, score DESC, updated_at ASC)`,
  `CREATE TABLE IF NOT EXISTS scores_weekly (week_key TEXT NOT NULL, client_id TEXT NOT NULL, nickname TEXT NOT NULL DEFAULT '', claimed INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL, dist INTEGER NOT NULL, bosses INTEGER NOT NULL DEFAULT 0, swords INTEGER NOT NULL DEFAULT 1, build_tag TEXT NOT NULL DEFAULT '青冥剑阵', weapon_id TEXT NOT NULL DEFAULT 'qingming', duration_sec INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (week_key, client_id))`,
  `CREATE INDEX IF NOT EXISTS idx_scores_weekly_rank ON scores_weekly (week_key, claimed, score DESC, updated_at ASC)`,
];

export async function ensureSchema(db) {
  if (_schemaReady || !db) return;
  if (typeof db.batch === 'function') {
    await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
  } else {
    for (const sql of SCHEMA_STATEMENTS) {
      await db.prepare(sql).run();
    }
  }
  _schemaReady = true;
}
