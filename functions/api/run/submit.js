import {
  ensureSchema,
  getBeijingWeekKey,
  handleOptions,
  isValidClientId,
  jsonResp,
  sanitizeNickname,
  signRunToken,
  verifyRunPlausibility,
} from '../_shared.js';

export async function onRequestOptions() {
  return handleOptions();
}

async function computeRankAndGap(db, table, clientId, weekKey = null) {
  const mySql = weekKey
    ? `SELECT score, claimed FROM scores_weekly WHERE week_key = ? AND client_id = ?`
    : `SELECT score, claimed FROM scores_all WHERE client_id = ?`;
  const myRow = weekKey
    ? await db.prepare(mySql).bind(weekKey, clientId).first()
    : await db.prepare(mySql).bind(clientId).first();

  if (!myRow || !myRow.claimed) {
    return { rank: null, score: myRow ? myRow.score : 0, nextTarget: null };
  }

  const aboveSql = weekKey
    ? `SELECT COUNT(*) AS cnt FROM scores_weekly WHERE week_key = ? AND claimed = 1 AND score > ?`
    : `SELECT COUNT(*) AS cnt FROM scores_all WHERE claimed = 1 AND score > ?`;
  const above = weekKey
    ? await db.prepare(aboveSql).bind(weekKey, myRow.score).first()
    : await db.prepare(aboveSql).bind(myRow.score).first();

  const nextSql = weekKey
    ? `SELECT nickname, score FROM scores_weekly WHERE week_key = ? AND claimed = 1 AND score > ? ORDER BY score ASC, updated_at ASC LIMIT 1`
    : `SELECT nickname, score FROM scores_all WHERE claimed = 1 AND score > ? ORDER BY score ASC, updated_at ASC LIMIT 1`;
  const nextRow = weekKey
    ? await db.prepare(nextSql).bind(weekKey, myRow.score).first()
    : await db.prepare(nextSql).bind(myRow.score).first();

  return {
    rank: (above?.cnt || 0) + 1,
    score: myRow.score,
    nextTarget: nextRow
      ? { name: nextRow.nickname, score: nextRow.score, gap: nextRow.score - myRow.score }
      : null,
  };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResp({ ok: false, error: 'DB_NOT_BOUND' }, 503);
  }
  await ensureSchema(env.DB);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResp({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  const clientId = body.clientId;
  if (!isValidClientId(clientId)) {
    return jsonResp({ ok: false, error: 'INVALID_CLIENT_ID' }, 400);
  }

  const nowMs = Date.now();
  let sessionRow = null;
  let weekKey = getBeijingWeekKey(nowMs);

  // Verify run session token if provided (offline retries without session still go through plausibility checks)
  if (body.runId && body.runToken) {
    sessionRow = await env.DB.prepare(
      `SELECT run_id, client_id, started_at, week_key, status FROM run_sessions WHERE run_id = ?`
    )
      .bind(body.runId)
      .first();

    if (sessionRow) {
      if (sessionRow.client_id !== clientId) {
        return jsonResp({ ok: false, verified: false, reason: '会话身份不匹配' }, 403);
      }
      if (sessionRow.status === 'submitted') {
        return jsonResp({ ok: false, verified: false, reason: '该局战绩已核验提交' }, 409);
      }
      const expected = await signRunToken(sessionRow.run_id, clientId, sessionRow.started_at, env.LEADERBOARD_SECRET);
      if (expected !== body.runToken) {
        return jsonResp({ ok: false, verified: false, reason: '核验签名无效' }, 403);
      }
      // Weekly board only counts runs newly started in the current Beijing week
      weekKey = sessionRow.week_key;
    }
  } else if (body.startedAtClient) {
    // Allow 30-day offline queue recovery while preserving original run week
    const ageMs = nowMs - Number(body.startedAtClient);
    if (ageMs < -60_000 || ageMs > 30 * 86400 * 1000) {
      return jsonResp({ ok: false, verified: false, reason: '离线战绩已超过30天补传有效期' }, 400);
    }
    weekKey = getBeijingWeekKey(Number(body.startedAtClient));
  }

  const check = verifyRunPlausibility(body, sessionRow, nowMs);
  if (!check.ok) {
    return jsonResp({ ok: false, verified: false, reason: check.reason }, 422);
  }

  const c = check.clean;
  let nickname = sanitizeNickname(body.nickname);
  if (!nickname) {
    const existingPlayer = await env.DB.prepare(`SELECT nickname FROM players WHERE client_id = ?`)
      .bind(clientId)
      .first();
    if (existingPlayer?.nickname) nickname = existingPlayer.nickname;
  }
  const claimed = nickname ? 1 : 0;

  // Previous rank before upsert to compute rank delta
  const prevAll = await computeRankAndGap(env.DB, 'scores_all', clientId, null);

  if (nickname) {
    await env.DB.prepare(
      `INSERT INTO players (client_id, nickname, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(client_id) DO UPDATE SET nickname = excluded.nickname, updated_at = excluded.updated_at`
    )
      .bind(clientId, nickname, nowMs)
      .run();
  }

  // Upsert All-Time personal best (never overwrite a higher personal best with a lower score)
  await env.DB.prepare(
    `INSERT INTO scores_all (client_id, nickname, claimed, score, dist, bosses, swords, build_tag, weapon_id, duration_sec, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(client_id) DO UPDATE SET
       nickname = CASE WHEN excluded.claimed = 1 THEN excluded.nickname ELSE scores_all.nickname END,
       claimed = MAX(scores_all.claimed, excluded.claimed),
       score = CASE WHEN excluded.score > scores_all.score THEN excluded.score ELSE scores_all.score END,
       dist = CASE WHEN excluded.score > scores_all.score THEN excluded.dist ELSE scores_all.dist END,
       bosses = CASE WHEN excluded.score > scores_all.score THEN excluded.bosses ELSE scores_all.bosses END,
       swords = CASE WHEN excluded.score > scores_all.score THEN excluded.swords ELSE scores_all.swords END,
       build_tag = CASE WHEN excluded.score > scores_all.score THEN excluded.build_tag ELSE scores_all.build_tag END,
       weapon_id = CASE WHEN excluded.score > scores_all.score THEN excluded.weapon_id ELSE scores_all.weapon_id END,
       duration_sec = CASE WHEN excluded.score > scores_all.score THEN excluded.duration_sec ELSE scores_all.duration_sec END,
       updated_at = CASE WHEN excluded.score > scores_all.score THEN excluded.updated_at ELSE scores_all.updated_at END`
  )
    .bind(clientId, nickname, claimed, c.score, c.dist, c.bosses, c.swords, c.buildTag, c.weaponId, c.durationSec, nowMs)
    .run();

  // Upsert Weekly personal best (anchored to run's Beijing week)
  const currentWeekKey = getBeijingWeekKey(nowMs);
  if (weekKey === currentWeekKey) {
    await env.DB.prepare(
      `INSERT INTO scores_weekly (week_key, client_id, nickname, claimed, score, dist, bosses, swords, build_tag, weapon_id, duration_sec, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(week_key, client_id) DO UPDATE SET
         nickname = CASE WHEN excluded.claimed = 1 THEN excluded.nickname ELSE scores_weekly.nickname END,
         claimed = MAX(scores_weekly.claimed, excluded.claimed),
         score = CASE WHEN excluded.score > scores_weekly.score THEN excluded.score ELSE scores_weekly.score END,
         dist = CASE WHEN excluded.score > scores_weekly.score THEN excluded.dist ELSE scores_weekly.dist END,
         bosses = CASE WHEN excluded.score > scores_weekly.score THEN excluded.bosses ELSE scores_weekly.bosses END,
         swords = CASE WHEN excluded.score > scores_weekly.score THEN excluded.swords ELSE scores_weekly.swords END,
         build_tag = CASE WHEN excluded.score > scores_weekly.score THEN excluded.build_tag ELSE scores_weekly.build_tag END,
         weapon_id = CASE WHEN excluded.score > scores_weekly.score THEN excluded.weapon_id ELSE scores_weekly.weapon_id END,
         duration_sec = CASE WHEN excluded.score > scores_weekly.score THEN excluded.duration_sec ELSE scores_weekly.duration_sec END,
         updated_at = CASE WHEN excluded.score > scores_weekly.score THEN excluded.updated_at ELSE scores_weekly.updated_at END`
    )
      .bind(currentWeekKey, clientId, nickname, claimed, c.score, c.dist, c.bosses, c.swords, c.buildTag, c.weaponId, c.durationSec, nowMs)
      .run();
  }

  if (sessionRow) {
    await env.DB.prepare(`UPDATE run_sessions SET status = 'submitted' WHERE run_id = ?`)
      .bind(sessionRow.run_id)
      .run();
  }

  const nextAll = await computeRankAndGap(env.DB, 'scores_all', clientId, null);
  const nextWeek = await computeRankAndGap(env.DB, 'scores_weekly', clientId, currentWeekKey);
  const rankDelta = prevAll.rank && nextAll.rank ? prevAll.rank - nextAll.rank : 0;

  return jsonResp({
    ok: true,
    verified: true,
    claimed: Boolean(claimed),
    nickname,
    allRank: nextAll.rank,
    weekRank: nextWeek.rank,
    bestScore: nextAll.score,
    rankDelta,
    nextTarget: nextAll.nextTarget,
    weekKey: currentWeekKey,
    serverTime: nowMs,
  });
}
