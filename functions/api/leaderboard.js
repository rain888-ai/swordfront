import {
  assignTiedRanks,
  ensureSchema,
  getBeijingWeekKey,
  handleOptions,
  isValidClientId,
  jsonResp,
} from './_shared.js';

export async function onRequestOptions() {
  return handleOptions();
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) {
    return jsonResp({ ok: false, error: 'DB_NOT_BOUND' }, 503);
  }
  await ensureSchema(env.DB);

  const url = new URL(request.url);
  const tab = url.searchParams.get('tab') === 'weekly' ? 'weekly' : 'all';
  const clientId = url.searchParams.get('clientId') || '';
  const nowMs = Date.now();
  const weekKey = getBeijingWeekKey(nowMs);

  const listQuery = tab === 'weekly'
    ? env.DB.prepare(
        `SELECT client_id, nickname, score, dist, bosses, swords, build_tag, weapon_id, updated_at
         FROM scores_weekly
         WHERE week_key = ? AND claimed = 1
         ORDER BY score DESC, updated_at ASC
         LIMIT 50`
      ).bind(weekKey)
    : env.DB.prepare(
        `SELECT client_id, nickname, score, dist, bosses, swords, build_tag, weapon_id, updated_at
         FROM scores_all
         WHERE claimed = 1
         ORDER BY score DESC, updated_at ASC
         LIMIT 50`
      );

  const countQuery = tab === 'weekly'
    ? env.DB.prepare(`SELECT COUNT(*) AS total FROM scores_weekly WHERE week_key = ? AND claimed = 1`).bind(weekKey)
    : env.DB.prepare(`SELECT COUNT(*) AS total FROM scores_all WHERE claimed = 1`);

  const [listRes, countRes] = await Promise.all([listQuery.all(), countQuery.first()]);
  const rawRows = (listRes.results || []).map((row) => ({
    name: row.nickname,
    score: row.score,
    dist: row.dist,
    bosses: row.bosses,
    swords: row.swords,
    buildTag: row.build_tag,
    weaponId: row.weapon_id,
    updatedAt: row.updated_at,
    isMe: Boolean(clientId && row.client_id === clientId),
  }));
  const rows = assignTiedRanks(rawRows);

  let me = null;
  if (isValidClientId(clientId)) {
    const myRow = tab === 'weekly'
      ? await env.DB.prepare(
          `SELECT nickname, claimed, score, dist, bosses, swords, build_tag
           FROM scores_weekly WHERE week_key = ? AND client_id = ?`
        ).bind(weekKey, clientId).first()
      : await env.DB.prepare(
          `SELECT nickname, claimed, score, dist, bosses, swords, build_tag
           FROM scores_all WHERE client_id = ?`
        ).bind(clientId).first();

    if (myRow) {
      let rank = null;
      let nextTarget = null;
      if (myRow.claimed) {
        const above = tab === 'weekly'
          ? await env.DB.prepare(
              `SELECT COUNT(*) AS cnt FROM scores_weekly WHERE week_key = ? AND claimed = 1 AND score > ?`
            ).bind(weekKey, myRow.score).first()
          : await env.DB.prepare(
              `SELECT COUNT(*) AS cnt FROM scores_all WHERE claimed = 1 AND score > ?`
            ).bind(myRow.score).first();
        rank = (above?.cnt || 0) + 1;

        const nextRow = tab === 'weekly'
          ? await env.DB.prepare(
              `SELECT nickname, score FROM scores_weekly WHERE week_key = ? AND claimed = 1 AND score > ? ORDER BY score ASC, updated_at ASC LIMIT 1`
            ).bind(weekKey, myRow.score).first()
          : await env.DB.prepare(
              `SELECT nickname, score FROM scores_all WHERE claimed = 1 AND score > ? ORDER BY score ASC, updated_at ASC LIMIT 1`
            ).bind(myRow.score).first();

        if (nextRow) {
          nextTarget = {
            name: nextRow.nickname,
            score: nextRow.score,
            gap: nextRow.score - myRow.score,
          };
        }
      }
      me = {
        claimed: Boolean(myRow.claimed),
        nickname: myRow.nickname,
        score: myRow.score,
        dist: myRow.dist,
        bosses: myRow.bosses,
        swords: myRow.swords,
        buildTag: myRow.build_tag,
        rank,
        nextTarget,
      };
    }
  }

  return jsonResp({
    ok: true,
    tab,
    weekKey,
    serverTime: nowMs,
    totalPlayers: countRes?.total || rows.length,
    rows,
    me,
  });
}
