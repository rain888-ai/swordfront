import {
  ensureSchema,
  getBeijingWeekKey,
  handleOptions,
  isValidClientId,
  jsonResp,
  sanitizeNickname,
} from './_shared.js';

export async function onRequestOptions() {
  return handleOptions();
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

  const nickname = sanitizeNickname(body.nickname);
  if (!nickname) {
    return jsonResp({ ok: false, error: 'INVALID_NICKNAME', reason: '请输入 1-12 位有效道号' }, 400);
  }

  const nowMs = Date.now();
  const weekKey = getBeijingWeekKey(nowMs);

  await env.DB.prepare(
    `INSERT INTO players (client_id, nickname, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(client_id) DO UPDATE SET nickname = excluded.nickname, updated_at = excluded.updated_at`
  )
    .bind(clientId, nickname, nowMs)
    .run();

  // Play-first, claim-later: publish any already-verified unclaimed score and preserve personal best on rename
  await env.DB.prepare(
    `UPDATE scores_all SET nickname = ?, claimed = 1 WHERE client_id = ?`
  )
    .bind(nickname, clientId)
    .run();

  await env.DB.prepare(
    `UPDATE scores_weekly SET nickname = ?, claimed = 1 WHERE client_id = ?`
  )
    .bind(nickname, clientId)
    .run();

  const myAll = await env.DB.prepare(`SELECT score FROM scores_all WHERE client_id = ? AND claimed = 1`)
    .bind(clientId)
    .first();

  let allRank = null;
  if (myAll) {
    const above = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM scores_all WHERE claimed = 1 AND score > ?`)
      .bind(myAll.score)
      .first();
    allRank = (above?.cnt || 0) + 1;
  }

  return jsonResp({
    ok: true,
    nickname,
    allRank,
    weekKey,
    serverTime: nowMs,
  });
}
