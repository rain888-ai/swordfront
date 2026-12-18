import {
  ensureSchema,
  getBeijingWeekKey,
  handleOptions,
  isValidClientId,
  jsonResp,
  signRunToken,
} from '../_shared.js';

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestPost(context) {
  const { request, env } = context;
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
  const weekKey = getBeijingWeekKey(nowMs);
  const runId = crypto.randomUUID();
  const runToken = await signRunToken(runId, clientId, nowMs, env.LEADERBOARD_SECRET);

  if (env.DB) {
    await ensureSchema(env.DB);
    await env.DB.prepare(
      `INSERT INTO run_sessions (run_id, client_id, started_at, week_key, status)
       VALUES (?, ?, ?, ?, 'open')`
    )
      .bind(runId, clientId, nowMs, weekKey)
      .run();
  }

  return jsonResp({
    ok: true,
    runId,
    runToken,
    startedAt: nowMs,
    weekKey,
    serverTime: nowMs,
  });
}
