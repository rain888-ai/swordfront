// ============================================================================
// 《剑阵天门 · SWORDFRONT》 — Live Global Synced Leaderboard Client
// Features:
//  - Persistent browser-bound clientId & Play-First Claim-Later identity
//  - Same-origin Cloudflare Pages Functions (/api/*) or custom SWORDFRONT_API_BASE
//  - Graceful fallback to cached/seed snapshots in offline or standalone file:// mode
//  - Segmented run session start/submit + anti-tamper checkpoints
//  - 30-day automatic offline pending queue & batch retry on reconnect/refresh
// ============================================================================

import { LEADERBOARD_SEEDS } from './catalog.js';

const CLIENT_ID_KEY = 'swordfront_client_id_v1';
const CACHE_KEY = 'swordfront_lb_cache_v1';
const QUEUE_KEY = 'swordfront_lb_pending_v1';
const THIRTY_DAYS_MS = 30 * 86400 * 1000;

function generateClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return 'sf_' + crypto.randomUUID().replace(/-/g, '');
  }
  return 'sf_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function getOrCreateClientId() {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (id && /^[a-zA-Z0-9_-]{8,64}$/.test(id)) return id;
    id = generateClientId();
    localStorage.setItem(CLIENT_ID_KEY, id);
    return id;
  } catch {
    return generateClientId();
  }
}

export function sanitizeNicknameClient(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[^\u4e00-\u9fa5\u3040-\u30ffA-Za-z0-9 ._·-]/g, '')
    .trim()
    .slice(0, 12);
}

export function formatSyncClock(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

function assignLocalTiedRanks(rows) {
  let prev = null;
  let rank = 0;
  return rows.map((r, i) => {
    if (prev === null || r.score !== prev) {
      rank = i + 1;
      prev = r.score;
    }
    return { ...r, rank };
  });
}

export class LeaderboardClient {
  constructor() {
    this.clientId = getOrCreateClientId();
    this.apiBase = this.detectApiBase();
    // 'live' | 'syncing' | 'retry' | 'local'
    this.status = this.apiBase ? 'syncing' : 'local';
    this.lastSyncAt = 0;
    this.weekKey = '';
    this.cache = this.loadCache();
    this.pendingQueue = this.loadQueue();
    this.activeSession = null;
    this.onChange = null;
  }

  detectApiBase() {
    if (typeof window !== 'undefined' && typeof window.SWORDFRONT_API_BASE === 'string' && window.SWORDFRONT_API_BASE.trim()) {
      return window.SWORDFRONT_API_BASE.replace(/\/+$/, '');
    }
    const LIVE_GLOBAL_API = 'https://swordfront.pages.dev/api';
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      // On Cloudflare Pages (*.pages.dev) or local dev servers, use same-origin /api
      if (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname.endsWith('.pages.dev')) {
        return '/api';
      }
      // On GitHub Pages (rain888-ai.github.io) or custom static mirrors, sync cross-origin with live Cloudflare D1 backend
      return LIVE_GLOBAL_API;
    }
    return LIVE_GLOBAL_API;
  }

  loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return { all: null, weekly: null };
  }

  saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(this.cache));
    } catch {
      // ignore
    }
  }

  loadQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const cutoff = Date.now() - THIRTY_DAYS_MS;
      return arr.filter((item) => item && (item.startedAtClient || 0) >= cutoff).slice(-20);
    } catch {
      return [];
    }
  }

  saveQueue() {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(this.pendingQueue));
    } catch {
      // ignore
    }
  }

  emitChange() {
    if (typeof this.onChange === 'function') this.onChange();
  }

  async fetchJson(path, opts = {}, timeoutMs = 4500) {
    if (!this.apiBase) throw new Error('NO_API_BASE');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(`${this.apiBase}${path}`, {
        ...opts,
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(opts.headers || {}),
        },
      });
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error(`NON_JSON_${resp.status}`);
      }
      const data = await resp.json();
      return { httpOk: resp.ok, status: resp.status, data };
    } finally {
      clearTimeout(timer);
    }
  }

  async refreshBoard(tab = 'all') {
    const t = tab === 'weekly' ? 'weekly' : 'all';
    if (!this.apiBase) {
      this.status = 'local';
      this.emitChange();
      return null;
    }
    try {
      const { httpOk, data } = await this.fetchJson(
        `/leaderboard?tab=${t}&clientId=${encodeURIComponent(this.clientId)}`,
        { method: 'GET' }
      );
      if (httpOk && data && data.ok && Array.isArray(data.rows)) {
        this.cache[t] = {
          rows: data.rows,
          me: data.me || null,
          totalPlayers: data.totalPlayers || data.rows.length,
          weekKey: data.weekKey || '',
          serverTime: data.serverTime || Date.now(),
        };
        this.weekKey = data.weekKey || this.weekKey;
        this.lastSyncAt = data.serverTime || Date.now();
        this.status = this.pendingQueue.length > 0 ? 'retry' : 'live';
        this.saveCache();
        this.emitChange();
        return this.cache[t];
      }
      this.status = this.pendingQueue.length > 0 ? 'retry' : 'local';
      this.emitChange();
      return null;
    } catch {
      this.status = this.pendingQueue.length > 0 ? 'retry' : 'local';
      this.emitChange();
      return null;
    }
  }

  async syncAllAndFlush(nickname = '') {
    await this.flushPendingQueue(nickname);
    await Promise.all([this.refreshBoard('all'), this.refreshBoard('weekly')]);
  }

  async startRunSession() {
    this.activeSession = {
      runId: null,
      runToken: null,
      startedAtClient: Date.now(),
      checkpoints: [],
    };
    if (!this.apiBase) {
      this.status = 'local';
      this.emitChange();
      return;
    }
    try {
      const { httpOk, data } = await this.fetchJson('/run/start', {
        method: 'POST',
        body: JSON.stringify({ clientId: this.clientId }),
      }, 3200);
      if (httpOk && data && data.ok) {
        this.activeSession.runId = data.runId;
        this.activeSession.runToken = data.runToken;
        this.weekKey = data.weekKey || this.weekKey;
        this.status = 'live';
        this.emitChange();
      } else {
        this.status = 'retry';
        this.emitChange();
      }
    } catch {
      this.status = 'local';
      this.emitChange();
    }
  }

  recordCheckpoint(dist, score, bosses) {
    if (!this.activeSession) return;
    if (this.activeSession.checkpoints.length >= 60) return;
    this.activeSession.checkpoints.push({
      t: Math.floor((Date.now() - this.activeSession.startedAtClient) / 1000),
      d: Math.floor(dist),
      s: Math.floor(score),
      b: Math.floor(bosses),
    });
  }

  async submitRun(runPayload) {
    const sess = this.activeSession || { runId: null, runToken: null, startedAtClient: Date.now(), checkpoints: [] };
    this.activeSession = null;

    const payload = {
      clientId: this.clientId,
      nickname: sanitizeNicknameClient(runPayload.nickname || ''),
      runId: sess.runId,
      runToken: sess.runToken,
      startedAtClient: sess.startedAtClient,
      score: Math.floor(runPayload.score || 0),
      dist: Math.floor(runPayload.dist || 0),
      bosses: Math.floor(runPayload.bosses || 0),
      kills: Math.floor(runPayload.kills || 0),
      maxCombo: Math.floor(runPayload.maxCombo || 0),
      extremeDodges: Math.floor(runPayload.extremeDodges || 0),
      swords: Math.floor(runPayload.swords || 1),
      buildTag: runPayload.buildTag || '青冥剑阵',
      weaponId: runPayload.weaponId || 'qingming',
      durationSec: Math.max(1, Math.floor(runPayload.durationSec || 1)),
      checkpoints: sess.checkpoints,
    };

    if (!this.apiBase) {
      this.status = 'local';
      this.emitChange();
      return { ok: false, offline: true, queued: false };
    }

    try {
      const { httpOk, status, data } = await this.fetchJson('/run/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      }, 5000);

      if (httpOk && data && data.ok) {
        this.status = 'live';
        this.lastSyncAt = data.serverTime || Date.now();
        // Refresh cached rankings asynchronously right away
        await Promise.all([this.refreshBoard('all'), this.refreshBoard('weekly')]);
        return data;
      }

      // 422 / 403 / 409 means server explicitly rejected tamper/duplicate — do not retry endlessly
      if (status === 422 || status === 403 || status === 409) {
        this.status = 'live';
        this.emitChange();
        return { ok: false, verified: false, reason: data?.reason || '未通过核验' };
      }

      // Transient server failure -> save to 30-day offline pending queue
      this.enqueuePending(payload);
      return { ok: false, offline: true, queued: true };
    } catch {
      this.enqueuePending(payload);
      return { ok: false, offline: true, queued: true };
    }
  }

  enqueuePending(payload) {
    // Keep only top pending payloads, avoid duplicates
    this.pendingQueue.push({ ...payload, isRetry: true });
    if (this.pendingQueue.length > 20) {
      this.pendingQueue.sort((a, b) => b.score - a.score);
      this.pendingQueue = this.pendingQueue.slice(0, 20);
    }
    this.saveQueue();
    this.status = 'retry';
    this.emitChange();
  }

  async flushPendingQueue(currentNickname = '') {
    if (!this.apiBase || this.pendingQueue.length === 0) return 0;
    let uploaded = 0;
    const remaining = [];
    for (const item of this.pendingQueue) {
      const payload = {
        ...item,
        nickname: sanitizeNicknameClient(currentNickname || item.nickname || ''),
      };
      try {
        const { httpOk, status, data } = await this.fetchJson('/run/submit', {
          method: 'POST',
          body: JSON.stringify(payload),
        }, 4200);
        if (httpOk && data && data.ok) {
          uploaded++;
        } else if (status === 422 || status === 403 || status === 409 || status === 400) {
          // Drop permanently invalid/already-submitted entries
        } else {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
        break; // network still down
      }
    }
    this.pendingQueue = remaining;
    this.saveQueue();
    if (uploaded > 0) {
      this.status = remaining.length > 0 ? 'retry' : 'live';
      this.emitChange();
    }
    return uploaded;
  }

  async claimOrUpdateNickname(rawNickname) {
    const nickname = sanitizeNicknameClient(rawNickname);
    if (!nickname) return { ok: false, reason: '请输入 1-12 位有效道号' };
    if (!this.apiBase) return { ok: true, offline: true, nickname };
    try {
      const { httpOk, data } = await this.fetchJson('/profile', {
        method: 'POST',
        body: JSON.stringify({ clientId: this.clientId, nickname }),
      }, 4200);
      if (httpOk && data && data.ok) {
        await this.flushPendingQueue(nickname);
        await Promise.all([this.refreshBoard('all'), this.refreshBoard('weekly')]);
        return data;
      }
      return { ok: false, reason: data?.reason || '同步道号失败' };
    } catch {
      return { ok: true, offline: true, nickname };
    }
  }

  // Returns unified rows + personal rank object (live remote cache if available, otherwise local merged fallback)
  getBoardView(tab, save) {
    if (tab === 'local') {
      const hist = Array.isArray(save.history) ? save.history : [];
      if (!hist.length) {
        return {
          mode: 'local',
          rows: [],
          me: null,
          totalPlayers: 0,
        };
      }
      const rows = assignLocalTiedRanks(
        hist
          .slice()
          .sort((a, b) => b.score - a.score)
          .slice(0, 20)
          .map((h) => ({
            name: h.name || save.nickname || '本机剑主',
            score: h.score,
            dist: h.dist || 0,
            bosses: h.bosses || 0,
            swords: h.swords || 1,
            buildTag: h.buildTag || '本机记录',
            date: h.date || '',
            isMe: true,
          }))
      );
      return { mode: 'local', rows, me: null, totalPlayers: rows.length };
    }

    const t = tab === 'weekly' ? 'weekly' : 'all';
    const remote = this.cache[t];
    if (remote && Array.isArray(remote.rows) && (remote.rows.length > 0 || this.status === 'live')) {
      return {
        mode: this.status === 'live' ? 'live' : 'cached',
        rows: remote.rows,
        me: remote.me,
        totalPlayers: remote.totalPlayers || remote.rows.length,
        weekKey: remote.weekKey || this.weekKey,
        serverTime: remote.serverTime || this.lastSyncAt,
      };
    }

    // Fallback seed snapshot merged dynamically with player's local best score
    const base = (LEADERBOARD_SEEDS[t] || LEADERBOARD_SEEDS.all).map((x) => ({
      name: x.name,
      score: x.score,
      dist: x.dist || Math.floor(x.score / 55),
      bosses: x.bosses ?? Math.floor(x.score / 32000),
      swords: x.swords || 24,
      buildTag: x.buildTag || '青冥剑阵',
      isMe: false,
    }));

    let me = null;
    if (save.bestScore > 0) {
      const bestRec = (save.history || []).reduce((acc, h) => (!acc || h.score > acc.score ? h : acc), null);
      const myEntry = {
        name: save.nickname || '本机剑主',
        score: save.bestScore,
        dist: bestRec?.dist || save.bestDist || 0,
        bosses: bestRec?.bosses || 0,
        swords: bestRec?.swords || 5,
        buildTag: bestRec?.buildTag || '青冥剑阵',
        isMe: true,
      };
      base.push(myEntry);
    }

    base.sort((a, b) => b.score - a.score);
    const ranked = assignLocalTiedRanks(base);
    const myIdx = ranked.findIndex((r) => r.isMe);
    if (myIdx !== -1) {
      const mine = ranked[myIdx];
      let nextTarget = null;
      for (let i = myIdx - 1; i >= 0; i--) {
        if (ranked[i].score > mine.score) {
          nextTarget = { name: ranked[i].name, score: ranked[i].score, gap: ranked[i].score - mine.score };
          break;
        }
      }
      me = {
        claimed: Boolean(save.nickname),
        nickname: save.nickname || '',
        score: mine.score,
        dist: mine.dist,
        bosses: mine.bosses,
        buildTag: mine.buildTag,
        rank: mine.rank,
        nextTarget,
      };
    }

    return {
      mode: 'local',
      rows: ranked.slice(0, 50),
      me,
      totalPlayers: ranked.length,
      weekKey: this.weekKey,
      serverTime: 0,
    };
  }
}
