// ============================================================================
// 《剑阵天门 · SWORDFRONT》 V4 — Guofeng Cel-Shaded Combat Engine
// - Golden-Hour Sunrise Sky Dome & Warm Soft-Shadow Lighting
// - Smooth Continuous Silk Ribbon Scarf & Twin Cyan Sword Slipstream Wakes
// - True Dynamic Directional Turning (Commander, 36 Aiming Swords, Tangent-Steering Beasts, Chasing Enemies)
// - Breakable Treasure Pedestals (破阵灵匣), Homing Sword Storm, 3D Lightning Arcs & 200m/400m Drafts
// - Ultra-Clean Minimal Zen-Tactical Battle HUD + Cinematic Launch Swoop + Quick Keys (1/2/3/Enter)
// ============================================================================

import * as THREE from 'three';
import {
  CATEGORIES,
  CATALOG_ITEMS,
  ITEM_BY_ID,
  SECT_UPGRADES,
  ARRAY_TIERS,
  BRIDGE_REALMS,
  BOSS_ROSTER,
  LEADERBOARD_SEEDS,
} from './catalog.js';
import {
  getMat,
  getBasicMat,
  disposeObject3D,
  getGroundShadowAsset,
  buildInstancedSwordAsset,
  buildInstancedProjectileAssets,
  createDetailedSwordMesh,
  buildCommander3D,
  applyCommanderArmorVisual,
  buildBreakablePedestal3D,
  buildCatalogItem3D,
  TurntableController,
  createXianxiaSkyDome,
  buildSkyBridgeEnvironment,
  createSpiritGate3D,
  updateSpiritGateVisual,
  buildEnemy3D,
  acquireEnemy3D,
  releaseEnemy3D,
  setEnemyFlash,
  buildBoss3D,
  createRedZoneTexture,
  createSafeEscapeTexture,
  DynamicRibbon3D,
} from './models3d.js?v=perf1';
import { SoundEngine } from './audio.js';
import { generateBattlePoster, generateTop10Poster } from './poster.js';
import { LeaderboardClient, formatSyncClock, sanitizeNicknameClient } from './leaderboard.js';

const SAVE_KEY = 'swordfront_save_v2';

// Shared Pre-Built Geometry Pool (ZERO per-shot / per-particle GPU buffer allocations!)
function markShared(geo) {
  geo.userData = { shared: true };
  return geo;
}
const SHARED_GEO = {
  burstBox: markShared(new THREE.BoxGeometry(0.17, 0.17, 0.17)),
  burstRing: markShared(new THREE.RingGeometry(0.75, 1.0, 20)),
  hazardStrip: markShared(new THREE.PlaneGeometry(3.85, 52).rotateX(-Math.PI / 2)),
  hazardSweep: markShared(new THREE.PlaneGeometry(4.01, 0.34).rotateX(-Math.PI / 2)),
  safeStrip: markShared(new THREE.PlaneGeometry(2.55, 28).rotateX(-Math.PI / 2)),
  shockOuter: markShared(new THREE.RingGeometry(3.27, 3.45, 28).rotateX(-Math.PI / 2)),
  shockFill: markShared(new THREE.CircleGeometry(3.45, 28).rotateX(-Math.PI / 2)),
  shockGold: markShared(new THREE.RingGeometry(3.17, 3.52, 28).rotateX(-Math.PI / 2)),
};

function defaultSave() {
  return {
    nickname: '',
    jade: 65,
    totalJade: 65,
    runsPlayed: 0,
    bestScore: 0,
    bestDist: 0,
    totalKills: 0,
    totalBosses: 0,
    upgrades: { startSwords: 0, maxHp: 0, basePower: 0, startArmor: 0, ultStart: 0 },
    settings: {
      sfx: true,
      bgm: true,
      muted: false,
      sens: 1.0,
      camFollow: 1.0,
      fxScale: 1.0,
      autoAim: true,
      quality: 'high',
    },
    history: [],
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('swordfront_save_v1');
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    const base = defaultSave();
    return {
      ...base,
      ...parsed,
      upgrades: { ...base.upgrades, ...(parsed.upgrades || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 12) : [],
    };
  } catch {
    return defaultSave();
  }
}

function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore quota errors
  }
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m} 分 ${String(r).padStart(2, '0')} 秒`;
}

// ============================================================================
// MAIN GAME APPLICATION
// ============================================================================
class SwordfrontGame {
  constructor() {
    this.save = loadSave();
    this.isMobile =
      window.matchMedia?.('(pointer: coarse)')?.matches ||
      /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const ua = navigator.userAgent || '';
    const ref = document.referrer || '';
    const isIosWebView = /(iPhone|iPad|iPod)/i.test(ua) && !/Safari\//i.test(ua);
    const forceInApp = /[?&]inapp=x\b/i.test(window.location.search || '');
    this.showPerfOverlay = /[?&]perf=1\b/i.test(window.location.search || '');
    this.isInAppX =
      forceInApp ||
      isIosWebView ||
      /Twitter|X\/|FBAN|FBAV|MicroMessenger|Instagram|Line\/|QQ\//i.test(ua) ||
      /(^https?:\/\/)?(t\.co|x\.com|twitter\.com)(\/|$)/i.test(ref);
    if (this.isInAppX) {
      document.body.classList.add('inapp-x');
    }
    this.perfScale = this.isMobile ? 0.85 : 1.0;
    this.dprScale = 1.0;
    this.avgFrameMs = 16.7;
    this.slowFrameAccum = 0;

    this.sound = new SoundEngine();
    this.sound.sfxEnabled = this.save.settings.sfx;
    this.sound.bgmEnabled = this.save.settings.bgm;
    this.sound.setMuted(this.save.settings.muted);

    this.appEl = document.getElementById('app');
    this.worldCanvas = document.getElementById('world');
    this.inkCanvas = document.getElementById('ink');
    this.inkCtx = this.inkCanvas.getContext('2d');
    this.vignetteEl = document.getElementById('vignette');

    this.screen = 'entry';
    this.paused = false;
    this.activeModal = null;
    this.catalogTab = 'main';
    this.selectedCatalogId = 'qingming';
    this.rankTab = 'all';
    this.lastPosterDataUrl = '';
    this.lastPosterFilename = '剑阵天门_战报.png';
    this.lastShareCopyText = '';
    this.posterOriginModal = 'modalOver';
    this.activeDraftChoices = [];

    this.lb = new LeaderboardClient();
    this.lb.onChange = () => this.onLeaderboardUpdated();

    // Original 144px WebP renders from bakeAllThumbnails(). Only the three
    // entry images are requested until a catalog, draft or boss needs more.
    const thumbKeys = ['commander', ...CATALOG_ITEMS.map(it => it.id), ...BOSS_ROSTER.map(b => 'boss_' + b.id)];
    this.thumbs = Object.fromEntries(thumbKeys.map(id => [id, './assets/thumbs/' + id + '.webp']));
    const fallbackThumb = img => {
      if (img instanceof HTMLImageElement && img.src.includes('/assets/thumbs/')) img.src = './assets/emblem.jpg';
    };
    this.appEl.addEventListener('error', e => fallbackThumb(e.target), true);
    for (const img of this.appEl.querySelectorAll('img[src*="assets/thumbs/"]')) {
      if (img.complete && !img.naturalWidth) fallbackThumb(img);
    }
    this.turntable = null;

    this.keys = { left: false, right: false };
    this.pointerActive = false;
    this.pointerLastX = 0;
    this.targetX = 0;

    this.floatTexts = [];
    this.hitMarkers = [];
    this.projVec = new THREE.Vector3();

    this.initCinders();
    this.initThree();
    this.nextFrame = t => this.loop(t);

    this.bindUI();
    this.bindBattleInputs();
    this.refreshEntryUI();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.handleResize());
    }

    // Initial live global sync + real-time 15s polling when viewing Home / Leaderboard + auto-flush on reconnect
    this.lb.syncAllAndFlush(this.save.nickname);
    window.setInterval(() => {
      if (document.hidden || !this.lb.apiBase) return;
      const lbOpen = this.activeModal === 'modalRank';
      if (this.screen === 'entry' || lbOpen) {
        this.lb.syncAllAndFlush(this.save.nickname);
      }
    }, 15_000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.lb.apiBase && (this.screen === 'entry' || this.activeModal === 'modalRank')) {
        this.lb.syncAllAndFlush(this.save.nickname);
      }
    });
    window.addEventListener('online', () => {
      if (this.lb.apiBase) this.lb.syncAllAndFlush(this.save.nickname);
    });

    // Give the entry screen and immediate play requests priority.
    requestAnimationFrame(() => setTimeout(() => this.warmBattle(), 150));
  }

  warmBattle() {
    const idle = task => window.requestIdleCallback ? window.requestIdleCallback(task) : setTimeout(task, 100);
    const canWarm = () => !document.hidden && this.screen === 'entry' && !this.activeModal && !this.run;
    idle(async () => {
      if (!canWarm()) return;
      try {
        await this.renderer.compileAsync(this.scene, this.camera);
        await new Promise(idle);
        // Use the hidden world canvas to upload the actual buffers and textures.
        // Never advance the simulation, dispatch a run or wait for this on play.
        if (canWarm()) this.renderer.render(this.scene, this.camera);
      } catch {
        // Optional on older WebGL implementations. Normal play renders on demand.
      }
    });
  }

  initCinders() {
    const box = document.getElementById('cinders');
    if (!box) return;
    box.innerHTML = '';
    const n = this.isMobile ? 14 : 28;
    for (let i = 0; i < n; i++) {
      const sp = document.createElement('span');
      sp.className = 'cinder';
      const sz = (3 + Math.random() * 5).toFixed(1);
      sp.style.width = `${sz}px`;
      sp.style.height = `${sz}px`;
      sp.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      sp.style.animationDuration = `${(5.5 + Math.random() * 6.5).toFixed(2)}s`;
      sp.style.animationDelay = `${(-Math.random() * 10).toFixed(2)}s`;
      sp.style.setProperty('--drift', `${(-60 + Math.random() * 120).toFixed(0)}px`);
      box.appendChild(sp);
    }
  }

  initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.worldCanvas,
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // Use crisp 1-draw-call instanced blob shadows (shadowInst) instead of a full second PCF shadow-map pass
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xb6daf2, 0.0028);

    // GLSL Sunlit Sky Dome + Panoramic Xianxia Horizon Vista
    this.sky = createXianxiaSkyDome(this.scene);

    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.2, 210);
    this.camera.position.set(0, 8.8, 16.2);
    this.camera.lookAt(0, 0.85, -3.6);

    // Harmonious Sunlit Daylight Rig (Crisp Warm Sun + Airy Sky Hemisphere + Gentle Cyan Rim)
    this.hemiLight = new THREE.HemisphereLight(0xf6fcff, 0x5c84a8, 1.56);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff7e2, 2.38);
    this.sunLight.position.set(-16, 28, 14);
    this.sunLight.castShadow = false;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.sunLight.target.position.set(0, 0, -6);

    this.rimLight = new THREE.DirectionalLight(0x7af4ff, 0.86);
    this.rimLight.position.set(15, 10, -18);
    this.scene.add(this.rimLight);

    // Shared procedural hazard & safe-corridor textures
    this.redZoneTex = createRedZoneTexture();
    this.safeLeftTex = createSafeEscapeTexture(-1);
    this.safeRightTex = createSafeEscapeTexture(1);

    // Clean Celestial Slate Sky-Bridge + Lush Batched Xianxia Flanking Scenery
    this.env = buildSkyBridgeEnvironment(this.scene);

    // Dynamic Gameplay Entity Root
    this.battleRoot = new THREE.Group();
    this.scene.add(this.battleRoot);

    // Commander + Smooth World-Space Dynamic Cloth Scarf & Slipstream Wakes!
    this.playerZ = 3.2;
    this.commander = buildCommander3D();
    this.commander.position.set(0, 0, this.playerZ);
    this.scene.add(this.commander);

    this.scarfRibbon = new DynamicRibbon3D({ segments: 18, widthStart: 0.44, widthEnd: 0.04, color: 0xf02e40, opacity: 0.96 });
    this.wakeLeft = new DynamicRibbon3D({ segments: 14, widthStart: 0.14, widthEnd: 0.01, color: 0x3ef0e0, opacity: 0.68, additive: true });
    this.wakeRight = new DynamicRibbon3D({ segments: 14, widthStart: 0.14, widthEnd: 0.01, color: 0x3ef0e0, opacity: 0.68, additive: true });
    this.scene.add(this.scarfRibbon.mesh, this.wakeLeft.mesh, this.wakeRight.mesh);

    // Reusable scratch transform & color helpers (ZERO per-frame object allocations!)
    this._dummyObj = new THREE.Object3D();
    this._tmpColor = new THREE.Color(0xffffff);

    const makeInstPool = (geo, mat, maxCount, colored = false) => {
      const im = new THREE.InstancedMesh(geo, mat, maxCount);
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const id = new THREE.Matrix4();
      const white = new THREE.Color(0xffffff);
      for (let i = 0; i < maxCount; i++) {
        im.setMatrixAt(i, id);
        if (colored) im.setColorAt(i, white);
      }
      im.count = 0;
      this.scene.add(im);
      return im;
    };

    // 1. ALL 36 Orbiting Flying Swords -> 1 Single InstancedMesh Draw Call (down from 324!)
    const swAsset = buildInstancedSwordAsset();
    this.flyingSwordInst = makeInstPool(swAsset.geometry, swAsset.material, 36, false);

    // 2. ALL 160 Active Projectiles -> 3 InstancedMesh Draw Calls (down from 300+!)
    const projAssets = buildInstancedProjectileAssets();
    this.projCoreInst = makeInstPool(projAssets.coreGeo, getBasicMat(0xffffff, 1, false, false), 160, false);
    const projAuraMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    projAuraMat.userData.shared = true;
    this.projAuraInst = makeInstPool(projAssets.auraGeo, projAuraMat, 160, true);
    this.projWheelInst = makeInstPool(projAssets.wheelGeo, projAuraMat, 24, true);

    // 3. ALL 96 Impact Sparks & 24 Shockwave Rings -> 2 InstancedMesh Draw Calls!
    const vfxInstMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    vfxInstMat.userData.shared = true;
    this.burstInst = makeInstPool(SHARED_GEO.burstBox, vfxInstMat, 96, true);
    this.ringInst = makeInstPool(SHARED_GEO.burstRing, vfxInstMat, 24, true);

    // 3b. ALL Ground Blob Shadows (Commander + Enemies + Boss) -> 1 Single InstancedMesh Draw Call!
    const shAsset = getGroundShadowAsset();
    this.shadowInst = makeInstPool(shAsset.geometry, shAsset.material, 36, false);
    this._dummyObj.position.set(0, 0.035, this.playerZ);
    this._dummyObj.rotation.set(0, 0, 0);
    this._dummyObj.scale.setScalar(1.05);
    this._dummyObj.updateMatrix();
    this.shadowInst.setMatrixAt(0, this._dummyObj.matrix);
    this.shadowInst.count = 1;
    this.shadowInst.instanceMatrix.needsUpdate = true;

    // 4. ALL Chain-Lightning Bolts -> 1 Single Dynamic LineSegments Buffer (ZERO runtime allocs!)
    const maxLightningVerts = 24 * 5 * 2;
    this.lightningGeo = new THREE.BufferGeometry();
    this.lightningPosAttr = new THREE.BufferAttribute(new Float32Array(maxLightningVerts * 3), 3);
    this.lightningPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.lightningGeo.setAttribute('position', this.lightningPosAttr);
    this.lightningGeo.setDrawRange(0, 0);
    this.lightningGeo.userData = { shared: true };
    const lMat = new THREE.LineBasicMaterial({ color: 0xd496ff, transparent: true, opacity: 0.92 });
    lMat.userData = { shared: true };
    this.lightningMesh = new THREE.LineSegments(this.lightningGeo, lMat);
    this.lightningMesh.frustumCulled = false;
    this.scene.add(this.lightningMesh);

    // Pre-warm batched enemy blueprints & pools at startup (zero mid-battle geometry stall!)
    for (const k of ['soldier', 'crawler', 'heavy', 'jadeCarrier']) {
      releaseEnemy3D(k, acquireEnemy3D(k));
    }

    this.companionGroup = new THREE.Group();
    this.scene.add(this.companionGroup);
    this.cacheHudRefs();
  }

  handleResize() {
    const vp = window.visualViewport;
    const w = Math.floor(vp ? vp.width : window.innerWidth);
    const h = Math.floor(vp ? vp.height : window.innerHeight);
    const q = this.save.settings.quality;
    const baseCap = this.isMobile
      ? (q === 'high' ? 1.45 : q === 'med' ? 1.2 : 1.0)
      : (q === 'high' ? 2.0 : q === 'med' ? 1.4 : 1.0);
    const dpr = Math.max(0.85, Math.min(window.devicePixelRatio || 1, baseCap) * this.dprScale);

    if (this.turntable?.active) this.turntable.resize();
    // window and visualViewport often emit the same resize back to back.
    if (this.viewW === w && this.viewH === h && this.renderer.getPixelRatio() === dpr) return;
    this.viewW = w;
    this.viewH = h;
    this.renderer.setDrawingBufferSize(w, h, dpr);

    const inkDpr = Math.min(dpr, 1.35);
    const inkW = Math.floor(w * inkDpr);
    const inkH = Math.floor(h * inkDpr);
    if (this.inkCanvas.width !== inkW) this.inkCanvas.width = inkW;
    if (this.inkCanvas.height !== inkH) this.inkCanvas.height = inkH;
    this.inkCtx.setTransform(inkDpr, 0, 0, inkDpr, 0, 0);

    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.75 ? 58 : aspect < 1.05 ? 50 : 45;
    this.camera.updateProjectionMatrix();

    this._pausedRendered = false;
  }

  // ==========================================================================
  // UI BINDINGS & MODALS
  // ==========================================================================
  bindUI() {
    const nickInput = document.getElementById('nickInput');
    nickInput.value = this.save.nickname;
    nickInput.addEventListener('change', async () => {
      const clean = sanitizeNicknameClient(nickInput.value);
      nickInput.value = clean;
      this.save.nickname = clean;
      persistSave(this.save);
      if (clean) {
        await this.lb.claimOrUpdateNickname(clean);
      }
      this.renderEntryLeaderboard();
    });

    document.getElementById('btnStartGame').addEventListener('click', () => {
      this.sound.ensure();
      this.sound.playUiClick();
      this.startRun();
    });

    document.getElementById('btnGuide').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openModal('modalGuide');
    });
    document.getElementById('btnCatalogTop').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openCatalogModal();
    });
    document.getElementById('btnRecords').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openRecordsModal();
    });
    document.getElementById('btnRecordsToCatalog').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openCatalogModal();
    });
    document.getElementById('btnUpgrades').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openUpgradesModal();
    });
    document.getElementById('btnRankTop').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openRankModal();
    });
    document.getElementById('btnOpenRankModal').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openRankModal();
    });
    document.getElementById('btnEntrySettings').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openSettingsModal();
    });

    const toggleMute = () => {
      this.save.settings.muted = !this.save.settings.muted;
      this.sound.setMuted(this.save.settings.muted);
      if (!this.save.settings.muted) this.sound.playUiClick();
      persistSave(this.save);
      this.syncAudioIcons();
    };
    document.getElementById('btnEntryAudio').addEventListener('click', toggleMute);
    document.getElementById('btnHudAudio').addEventListener('click', toggleMute);

    document.getElementById('btnPause').addEventListener('click', () => {
      if (this.screen !== 'match' || this.activeModal) return;
      this.sound.playUiClick();
      this.openPauseModal();
    });
    document.getElementById('btnResume').addEventListener('click', () => {
      this.sound.playUiClick();
      this.closeModal();
    });
    document.getElementById('btnRestart').addEventListener('click', () => {
      this.sound.playUiClick();
      this.closeModal();
      this.startRun();
    });
    document.getElementById('btnQuitToEntry').addEventListener('click', () => {
      this.sound.playUiClick();
      this.finishRun('主动收剑返航');
    });

    document.getElementById('btnUltimate').addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerUltimate();
    });

    document.getElementById('btnRerollDraft').addEventListener('click', () => {
      if (this.save.jade < 10) return;
      this.save.jade -= 10;
      persistSave(this.save);
      this.sound.playUiClick();
      this.populateDraftCards();
    });

    document.getElementById('btnPlayAgain').addEventListener('click', () => {
      this.sound.playUiClick();
      this.closeModal();
      this.startRun();
    });
    document.getElementById('btnOverHome').addEventListener('click', () => {
      this.sound.playUiClick();
      this.closeModal();
      this.returnToEntry();
    });
    document.getElementById('btnOpenPoster').addEventListener('click', async () => {
      this.sound.playUiClick();
      await this.openPosterModal();
    });
    document.getElementById('btnClosePoster').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openModal(this.posterOriginModal || 'modalOver');
    });
    document.getElementById('btnDownloadPoster').addEventListener('click', () => {
      if (!this.lastPosterDataUrl) return;
      const a = document.createElement('a');
      a.href = this.lastPosterDataUrl;
      a.download = this.lastPosterFilename || `剑阵天门_战报_${this.run ? this.run.score : 0}.png`;
      a.click();
    });
    document.getElementById('btnCopyShareText').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const r = this.run;
      const txt =
        this.lastShareCopyText ||
        (r
          ? `我在《剑阵天门 · SWORDFRONT》御使 ${r.swordCount} 柄飞剑推进 ${Math.floor(r.distance)}m，斩获 ${r.score.toLocaleString()} 分！(@RainG999)`
          : '来《剑阵天门 · SWORDFRONT》御剑登榜，冲击九霄十强！(@RainG999)');
      navigator.clipboard?.writeText(txt).catch(() => {});
      btn.textContent = '已复制口令';
      setTimeout(() => { btn.textContent = '复制战绩口令'; }, 1600);
    });

    // Leaderboard Modal Tabs, Refresh, Top-10 Poster & Nickname Claim
    document.querySelectorAll('[data-rank-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        this.rankTab = btn.dataset.rankTab;
        document.querySelectorAll('[data-rank-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderFullRankList();
        if (this.rankTab !== 'local') {
          this.lb.refreshBoard(this.rankTab);
        }
      });
    });

    document.getElementById('btnShareTop10').addEventListener('click', async () => {
      this.sound.playUiClick();
      await this.openTop10PosterModal();
    });

    document.getElementById('btnRankRefresh').addEventListener('click', async (e) => {
      this.sound.playUiClick();
      const btn = e.currentTarget;
      btn.textContent = '同步中...';
      btn.disabled = true;
      await this.lb.syncAllAndFlush(this.save.nickname);
      this.renderEntryLeaderboard();
      this.renderFullRankList();
      btn.textContent = '刷新榜单';
      btn.disabled = false;
    });

    const openNick = () => {
      this.sound.playUiClick();
      this.openNickModal();
    };
    document.getElementById('btnRankEditNick').addEventListener('click', openNick);
    document.getElementById('btnRankClaimNick').addEventListener('click', openNick);
    document.getElementById('btnCloseNick').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openRankModal();
    });
    document.getElementById('btnCancelNick').addEventListener('click', () => {
      this.sound.playUiClick();
      this.openRankModal();
    });
    document.getElementById('btnSaveNick').addEventListener('click', async () => {
      const inp = document.getElementById('modalNickInput');
      const hint = document.getElementById('modalNickHint');
      const clean = sanitizeNicknameClient(inp.value);
      if (!clean) {
        hint.textContent = '请输入 1-12 位中英文、数字或常见符号作为道号。';
        inp.focus();
        return;
      }
      this.sound.playUiClick();
      const saveBtn = document.getElementById('btnSaveNick');
      saveBtn.textContent = '同步中...';
      saveBtn.disabled = true;
      this.save.nickname = clean;
      persistSave(this.save);
      document.getElementById('nickInput').value = clean;
      await this.lb.claimOrUpdateNickname(clean);
      saveBtn.textContent = '确认同步道号';
      saveBtn.disabled = false;
      this.openRankModal();
    });

    // Inline Play-First Claim-Later in Settlement Modal
    document.getElementById('btnOverClaim').addEventListener('click', async () => {
      const inp = document.getElementById('overClaimInput');
      const btn = document.getElementById('btnOverClaim');
      const clean = sanitizeNicknameClient(inp.value);
      if (!clean) {
        inp.focus();
        return;
      }
      this.sound.playUiClick();
      btn.textContent = '登榜中...';
      btn.disabled = true;
      this.save.nickname = clean;
      if (this.save.history[0]) this.save.history[0].name = clean;
      persistSave(this.save);
      document.getElementById('nickInput').value = clean;
      const res = await this.lb.claimOrUpdateNickname(clean);
      btn.textContent = '立即登榜';
      btn.disabled = false;
      document.getElementById('overClaimRow').classList.add('hidden');
      const rankTxt = document.getElementById('overRankText');
      const deltaEl = document.getElementById('overRankDelta');
      if (res && res.ok && res.allRank) {
        rankTxt.textContent = `道号「${clean}」已公开登榜 · 全服总榜 第 ${res.allRank} 名！`;
        deltaEl.textContent = `第 ${res.allRank} 名`;
        deltaEl.classList.remove('hidden');
      } else {
        rankTxt.textContent = `道号「${clean}」已保存 · 战绩已入本机剑榜`;
      }
      this.renderEntryLeaderboard();
    });

    // Settings Sliders & Auto-Aim Toggle
    const sliderSens = document.getElementById('sliderSens');
    sliderSens.addEventListener('input', () => {
      const v = parseInt(sliderSens.value, 10);
      this.save.settings.sens = v / 100;
      document.getElementById('valSens').textContent = `${v}%`;
      persistSave(this.save);
    });

    const sliderCam = document.getElementById('sliderCam');
    sliderCam.addEventListener('input', () => {
      const v = parseInt(sliderCam.value, 10);
      this.save.settings.camFollow = v / 100;
      document.getElementById('valCam').textContent = `${v}%`;
      persistSave(this.save);
    });

    const sliderFx = document.getElementById('sliderFx');
    sliderFx.addEventListener('input', () => {
      const v = parseInt(sliderFx.value, 10);
      this.save.settings.fxScale = v / 100;
      document.getElementById('valFx').textContent = `${v}%`;
      persistSave(this.save);
    });

    document.getElementById('toggleAutoAim').addEventListener('click', (e) => {
      this.save.settings.autoAim = !this.save.settings.autoAim;
      e.currentTarget.classList.toggle('on', this.save.settings.autoAim);
      e.currentTarget.textContent = this.save.settings.autoAim ? '开启' : '关闭';
      persistSave(this.save);
    });

    document.getElementById('toggleSfx').addEventListener('click', (e) => {
      this.save.settings.sfx = !this.save.settings.sfx;
      this.sound.sfxEnabled = this.save.settings.sfx;
      e.currentTarget.classList.toggle('on', this.save.settings.sfx);
      e.currentTarget.textContent = this.save.settings.sfx ? '开启' : '关闭';
      persistSave(this.save);
    });
    document.getElementById('toggleBgm').addEventListener('click', (e) => {
      this.save.settings.bgm = !this.save.settings.bgm;
      this.sound.bgmEnabled = this.save.settings.bgm;
      e.currentTarget.classList.toggle('on', this.save.settings.bgm);
      e.currentTarget.textContent = this.save.settings.bgm ? '开启' : '关闭';
      persistSave(this.save);
    });
    document.querySelectorAll('#qualityGroup button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.settings.quality = btn.dataset.q;
        document.querySelectorAll('#qualityGroup button').forEach((b) => b.classList.toggle('active', b === btn));
        persistSave(this.save);
        this.handleResize();
      });
    });
    document.getElementById('btnTestAudio').addEventListener('click', () => {
      this.save.settings.muted = false;
      this.save.settings.sfx = true;
      persistSave(this.save);
      this.syncAudioIcons();
      this.sound.playTestChime();
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        this.closeModal();
      });
    });
    document.getElementById('modalRoot').addEventListener('click', (e) => {
      if (e.target.id === 'modalRoot') {
        if (this.activeModal === 'modalDraft' || this.activeModal === 'modalOver' || this.activeModal === 'modalPause') return;
        this.closeModal();
      }
    });
  }

  bindBattleInputs() {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = true;

      // Seamless Quick Keyboard UX Flow: Enter starts/restarts, 1/2/3 picks Breakthrough cards!
      if (e.code === 'Enter') {
        if (this.screen === 'entry' && !this.activeModal) {
          this.sound.ensure();
          this.sound.playUiClick();
          this.startRun();
          return;
        }
        if (this.activeModal === 'modalOver') {
          this.sound.playUiClick();
          this.closeModal();
          this.startRun();
          return;
        }
      }

      if (this.activeModal === 'modalDraft' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        const idx = parseInt(e.code.slice(-1), 10) - 1;
        const chosen = this.activeDraftChoices[idx];
        if (chosen) {
          this.sound.playGateClaim(true);
          this.acquireItem(chosen.id);
          this.closeModal();
        }
        return;
      }

      if (e.code === 'Space') {
        if (this.screen === 'match' && !this.paused) {
          e.preventDefault();
          this.triggerUltimate(!e.repeat);
        }
      }
      if (e.code === 'Escape' && this.screen === 'match') {
        if (this.activeModal === 'modalPause') this.closeModal();
        else if (!this.activeModal) this.openPauseModal();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = false;
    });

    window.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'match' || this.paused) return;
      if (e.target.closest('button') || e.target.closest('.modal-card')) return;
      this.sound.ensure();
      this.pointerActive = true;
      this.pointerLastX = e.clientX;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.pointerActive || this.screen !== 'match' || this.paused || !this.run) return;
      const dx = e.clientX - this.pointerLastX;
      this.pointerLastX = e.clientX;
      const bridgeSpan = 11.4;
      const worldDelta = (dx / Math.max(280, window.innerWidth * 0.6)) * bridgeSpan * this.save.settings.sens;
      this.targetX = Math.max(-5.25, Math.min(5.25, this.targetX + worldDelta));
    });

    const stopPtr = () => { this.pointerActive = false; };
    window.addEventListener('pointerup', stopPtr);
    window.addEventListener('pointercancel', stopPtr);
  }

  syncAudioIcons() {
    const href = this.save.settings.muted ? '#ico-sound-off' : '#ico-sound-on';
    document.getElementById('entryAudioUse').setAttribute('href', href);
    document.getElementById('hudAudioUse').setAttribute('href', href);
  }

  refreshEntryUI() {
    this.syncAudioIcons();

    document.getElementById('entryJadeText').textContent = `${this.save.jade} 仙玉`;
    document.getElementById('recordsSubText').textContent =
      this.save.bestScore > 0 ? `最高 ${this.save.bestScore.toLocaleString()} 分` : '30 件法器图鉴';
    const totalLv = Object.values(this.save.upgrades).reduce((a, b) => a + b, 0);
    document.getElementById('upgradesSubText').textContent =
      totalLv > 0 ? `已修炼 ${totalLv} 重剑诀` : `可用 ★${this.save.jade} 仙玉`;

    this.renderEntryLeaderboard();
  }

  onLeaderboardUpdated() {
    const scoreBox = document.getElementById('hudScoreBox');
    if (scoreBox) {
      scoreBox.dataset.sync = this.lb.status === 'live' ? 'live' : this.lb.status === 'retry' ? 'retry' : 'local';
    }
    this.renderEntryLeaderboard();
    if (this.activeModal === 'modalRank') {
      this.renderFullRankList();
    }
  }

  renderRankRows(olEl, rows, detailed = false) {
    olEl.innerHTML = '';
    if (!rows.length) {
      const empty = document.createElement('li');
      empty.className = 'rank-empty-row';
      empty.textContent = detailed ? '全服虚位以待，快御剑出战抢占第一席！' : '虚位以待 · 出剑抢占全服第一！';
      olEl.appendChild(empty);
      return;
    }

    rows.forEach((row, idx) => {
      const li = document.createElement('li');
      const rank = row.rank || idx + 1;
      li.className = `rank-row${rank <= 3 ? ` top-${rank}` : ''}${row.isMe ? ' is-me' : ''}`;

      const badge = document.createElement('span');
      badge.className = 'rank-badge';
      badge.textContent = String(rank);

      if (detailed) {
        const col = document.createElement('div');
        col.className = 'rank-main-col';

        const nameLine = document.createElement('div');
        nameLine.className = 'rank-name-line';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'rank-name';
        nameSpan.textContent = row.name || '无名剑修';
        nameLine.appendChild(nameSpan);
        if (row.isMe) {
          const meChip = document.createElement('span');
          meChip.className = 'rank-me-chip';
          meChip.textContent = '我';
          nameLine.appendChild(meChip);
        }

        const detailLine = document.createElement('div');
        detailLine.className = 'rank-detail-line';
        const metaParts = [];
        if (row.dist > 0) metaParts.push(`${Number(row.dist).toLocaleString()} m`);
        if (row.bosses > 0) metaParts.push(`首领 ×${row.bosses}`);
        if (row.date) metaParts.push(row.date);
        if (metaParts.length) {
          const metaSpan = document.createElement('span');
          metaSpan.textContent = metaParts.join(' · ');
          detailLine.appendChild(metaSpan);
        }
        if (row.buildTag) {
          const tag = document.createElement('span');
          tag.className = 'rank-build-tag';
          tag.textContent = row.buildTag;
          detailLine.appendChild(tag);
        }

        col.append(nameLine, detailLine);
        const sc = document.createElement('span');
        sc.className = 'rank-score';
        sc.textContent = Number(row.score || 0).toLocaleString();
        li.append(badge, col, sc);
      } else {
        const name = document.createElement('span');
        name.className = 'rank-name';
        name.textContent = row.isMe ? `${row.name} (我)` : row.name;

        const sc = document.createElement('span');
        sc.className = 'rank-score';
        sc.textContent = Number(row.score || 0).toLocaleString();
        li.append(badge, name, sc);
      }

      olEl.appendChild(li);
    });
  }

  renderEntryLeaderboard() {
    const view = this.lb.getBoardView('all', this.save);
    this.renderRankRows(document.getElementById('entryRankList'), view.rows.slice(0, 10), false);

    const statusTag = document.getElementById('entryRankStatusTag');
    if (statusTag) {
      if (this.lb.status === 'live') {
        statusTag.className = 'rank-tag live';
        statusTag.textContent = '实时全服';
      } else if (this.lb.status === 'retry') {
        statusTag.className = 'rank-tag retry';
        statusTag.textContent = '待补传';
      } else if (view.mode === 'cached') {
        statusTag.className = 'rank-tag local';
        statusTag.textContent = '缓存快照';
      } else {
        statusTag.className = 'rank-tag local';
        statusTag.textContent = '本机快照';
      }
    }

    const pendingEl = document.getElementById('entryRankPending');
    if (pendingEl) {
      const cnt = this.lb.pendingQueue.length;
      if (cnt > 0) {
        pendingEl.textContent = `暂存 ${cnt} 条战绩在本机 · 联网重开后自动补传核验`;
        pendingEl.classList.remove('hidden');
      } else {
        pendingEl.classList.add('hidden');
      }
    }

    const footEl = document.getElementById('rankFootText');
    if (footEl) {
      if (view.me && view.me.rank) {
        const gapStr = view.me.nextTarget
          ? ` · 距上一名仅差 ${view.me.nextTarget.gap.toLocaleString()} 分`
          : ' · 登顶天门第一！';
        footEl.textContent = `你当前第 ${view.me.rank} 名${gapStr}`;
      } else if (view.mode === 'live' && view.serverTime) {
        footEl.textContent = `更新至 ${formatSyncClock(view.serverTime)} · 全服 ${view.totalPlayers} 位剑修`;
      } else {
        footEl.textContent = '查看全服 50 强与本周剑榜';
      }
    }
  }

  renderFullRankList() {
    const view = this.lb.getBoardView(this.rankTab, this.save);
    const titleEl = document.getElementById('rankModalTitle');
    const eyeEl = document.getElementById('rankModalEyebrow');
    if (this.rankTab === 'weekly') {
      titleEl.textContent = '本周剑榜';
      eyeEl.textContent = view.weekKey ? `第 ${view.weekKey} 期 · 周一 00:00 (北京时间) 重置` : '每周一 00:00 (北京时间) 重置 · 同分并列';
    } else if (this.rankTab === 'local') {
      titleEl.textContent = '本机战绩';
      eyeEl.textContent = `本机最近 ${view.rows.length} 局高分记录`;
    } else {
      titleEl.textContent = '全球天门总榜';
      eyeEl.textContent = view.mode === 'live' ? `全服实时同步 · 在榜 ${view.totalPlayers} 位剑修` : '天门总榜 · 同分并列';
    }

    // Pinned personal rank callout banner
    const meTitle = document.getElementById('rankMeTitle');
    const meSub = document.getElementById('rankMeSub');
    const claimBtn = document.getElementById('btnRankClaimNick');
    if (this.rankTab === 'local') {
      meTitle.textContent = `${this.save.nickname || '未设道号'} · 历史最高 ${this.save.bestScore.toLocaleString()} 分`;
      meSub.textContent = `累计出战 ${this.save.runsPlayed} 局 · 伏诛魔尊 ×${this.save.totalBosses} · 最远 ${this.save.bestDist} m`;
      claimBtn.classList.toggle('hidden', Boolean(this.save.nickname));
    } else if (view.me && view.me.rank) {
      meTitle.textContent = `我的排位：第 ${view.me.rank} 名 · ${view.me.nickname || this.save.nickname || '剑主'}（${Number(view.me.score).toLocaleString()} 分）`;
      if (view.me.nextTarget) {
        meSub.innerHTML = `距离上一名「${view.me.nextTarget.name}」仅差 <strong>${view.me.nextTarget.gap.toLocaleString()} 分</strong>，再来一局即可超越！`;
      } else {
        meSub.innerHTML = '当前高居 <strong>天门榜首</strong>！保持剑势卫冕第一！';
      }
      claimBtn.classList.add('hidden');
    } else if (view.me && !view.me.claimed && view.me.score > 0) {
      meTitle.textContent = `已核验最高分：${Number(view.me.score).toLocaleString()} 分（尚未公开）`;
      meSub.textContent = '先打后取名：填写道号后立即公开排位，不丢任何历史成绩！';
      claimBtn.classList.remove('hidden');
    } else if (this.save.bestScore > 0 && !this.save.nickname) {
      meTitle.textContent = `本机最高分：${this.save.bestScore.toLocaleString()} 分（待设道号）`;
      meSub.textContent = '点击右侧填写道号，立即公开加入全服剑榜！';
      claimBtn.classList.remove('hidden');
    } else {
      meTitle.textContent = this.save.nickname ? `${this.save.nickname} · 暂未上榜` : '尚未设定道号 · 游客模式';
      meSub.textContent = '完成一局御剑历练，即可通过核验跻身全服前 50 强！';
      claimBtn.classList.toggle('hidden', Boolean(this.save.nickname));
    }

    this.renderRankRows(document.getElementById('fullRankList'), view.rows, true);

    const foot = document.getElementById('rankSyncFoot');
    if (foot) {
      const pendingNote = this.lb.pendingQueue.length > 0 ? ` · 本机待补传 ${this.lb.pendingQueue.length} 局` : '';
      if (view.mode === 'live' && view.serverTime) {
        foot.textContent = `实时全服同步 · 更新至 ${formatSyncClock(view.serverTime)} · 每周一 00:00 重置周榜${pendingNote}`;
      } else if (view.mode === 'cached' && view.serverTime) {
        foot.textContent = `离线缓存快照（${formatSyncClock(view.serverTime)}）· 联网后自动补传核验${pendingNote}`;
      } else {
        foot.textContent = `当前为单机/预览快照模式 · 部署至 Cloudflare Pages 即自动启用实时全服榜单${pendingNote}`;
      }
    }
  }

  openModal(modalId) {
    this.activeModal = modalId;
    if (this.screen === 'match') this.paused = true;
    const root = document.getElementById('modalRoot');
    root.classList.remove('hidden');
    root.querySelectorAll('.modal-card').forEach((el) => {
      el.classList.toggle('hidden', el.id !== modalId);
    });
    if (this.turntable) {
      this.turntable.active = modalId === 'modalCatalog';
      if (this.turntable.active) {
        this.startLoop();
      }
    }
  }

  closeModal() {
    this.activeModal = null;
    document.getElementById('modalRoot').classList.add('hidden');
    if (this.turntable) this.turntable.active = false;
    if (this.screen === 'match') this.paused = false;
    this.refreshEntryUI();
  }

  openUpgradesModal() {
    this.renderUpgradesList();
    this.openModal('modalUpgrades');
  }

  renderUpgradesList() {
    document.getElementById('upgEyebrow').textContent = `永久生效 / 已历练 ${this.save.runsPlayed} 局`;
    document.getElementById('upgJadeCount').textContent = `${this.save.jade} 仙玉`;
    document.getElementById('upgTotalEarned').textContent = `累计获得 ${this.save.totalJade} · 下一局即刻生效`;

    const list = document.getElementById('upgradeList');
    list.innerHTML = '';

    for (const upg of SECT_UPGRADES) {
      const lv = this.save.upgrades[upg.id] || 0;
      const isMax = lv >= upg.maxLv;
      const cost = upg.baseCost + lv * upg.costStep;
      const curVal = upg.calc(lv);
      const nextVal = upg.calc(Math.min(upg.maxLv, lv + 1));
      const canAfford = !isMax && this.save.jade >= cost;

      const row = document.createElement('div');
      row.className = 'upg-row';

      const img = document.createElement('img');
      img.src = this.thumbs[upg.iconId] || './assets/emblem.jpg';
      img.alt = upg.name;

      const mid = document.createElement('div');
      const top = document.createElement('div');
      top.className = 'upg-info-top';
      top.innerHTML = `<span class="upg-name">${upg.name}</span><span class="upg-vals">${curVal} ${upg.unit}${isMax ? ' <em>(已圆满)</em>' : ` → <em>${nextVal} ${upg.unit}</em>`}</span>`;

      const pips = document.createElement('div');
      pips.className = 'upg-pips';
      for (let i = 0; i < upg.maxLv; i++) {
        const pip = document.createElement('span');
        pip.className = `upg-pip${i < lv ? ' filled' : ''}`;
        pips.appendChild(pip);
      }
      mid.append(top, pips);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-upg-buy${canAfford ? ' can-afford' : ''}`;
      btn.disabled = !canAfford;
      btn.textContent = isMax ? '已圆满' : `★${cost} 修炼`;
      btn.addEventListener('click', () => {
        if (this.save.jade < cost || lv >= upg.maxLv) return;
        this.save.jade -= cost;
        this.save.upgrades[upg.id] = lv + 1;
        persistSave(this.save);
        this.sound.playGateClaim(true);
        this.renderUpgradesList();
        this.refreshEntryUI();
      });

      row.append(img, mid, btn);
      list.appendChild(row);
    }
  }

  openRecordsModal() {
    const grid = document.getElementById('recordsGrid');
    const tiles = [
      ['最高战绩', `${this.save.bestScore.toLocaleString()} 分`],
      ['最远御剑', `${Math.floor(this.save.bestDist)} m`],
      ['累计历练', `${this.save.runsPlayed} 局`],
      ['累计斩妖', `${this.save.totalKills.toLocaleString()}`],
      ['伏诛魔尊', `${this.save.totalBosses}`],
      ['累计仙玉', `★ ${this.save.totalJade}`],
    ];
    grid.innerHTML = tiles.map(([k, v]) => `<div class="stat-tile"><span>${k}</span><strong>${v}</strong></div>`).join('');

    const recent = document.getElementById('recentRunsList');
    if (!this.save.history.length) {
      recent.innerHTML = `<div class="recent-run-row"><span>尚无御剑记录，点击「开始御剑」踏上九霄仙桥！</span><strong>—</strong></div>`;
    } else {
      recent.innerHTML = this.save.history
        .slice(0, 6)
        .map((r) => `<div class="recent-run-row"><span>${r.date} · 推进 ${r.dist}m · 飞剑 ${r.swords}柄</span><strong style="color:#ffd24a">${r.score.toLocaleString()} 分</strong></div>`)
        .join('');
    }
    this.openModal('modalRecords');
  }

  openCatalogModal() {
    if (!this.turntable && this.activeModal !== 'modalCatalog') {
      const canvas = document.getElementById('turntableCanvas');
      try {
        this.turntable = new TurntableController(canvas);
        canvas.style.background = '';
      } catch {
        // Some devices allow only one WebGL context. Keep the world and
        // show the matching static preview; retry next time the catalog opens.
      }
      document.querySelector('#turntableBox .drag-hint').classList.toggle('hidden', !this.turntable);
    }
    const tabsEl = document.getElementById('catalogTabs');
    tabsEl.innerHTML = '';
    for (const cat of CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tab-btn${this.catalogTab === cat.id ? ' active' : ''}`;
      b.textContent = `${cat.label} (5)`;
      b.addEventListener('click', () => {
        this.sound.playUiClick();
        this.catalogTab = cat.id;
        const first = CATALOG_ITEMS.find((x) => x.cat === cat.id);
        if (first) this.selectedCatalogId = first.id;
        this.openCatalogModal();
      });
      tabsEl.appendChild(b);
    }

    const items = CATALOG_ITEMS.filter((x) => x.cat === this.catalogTab);
    if (!items.some((x) => x.id === this.selectedCatalogId)) {
      this.selectedCatalogId = items[0].id;
    }

    const grid = document.getElementById('catalogGrid');
    grid.innerHTML = '';
    for (const it of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `cat-card${it.id === this.selectedCatalogId ? ' active' : ''}`;
      card.innerHTML = `
        <img src="${this.thumbs[it.id] || './assets/emblem.jpg'}" alt="${it.name}" />
        <span class="cat-card-name">${it.name}</span>
        <span class="cat-card-sub">${it.sub.split(' · ')[0]}</span>
      `;
      card.addEventListener('click', () => {
        this.sound.playUiClick();
        this.selectedCatalogId = it.id;
        grid.querySelectorAll('.cat-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        this.inspectCatalogItem(it.id);
      });
      grid.appendChild(card);
    }

    this.openModal('modalCatalog');
    this.inspectCatalogItem(this.selectedCatalogId);
  }

  inspectCatalogItem(itemId) {
    const it = ITEM_BY_ID[itemId] || CATALOG_ITEMS[0];
    const catObj = CATEGORIES.find((c) => c.id === it.cat);
    document.getElementById('inspName').textContent = it.name;
    document.getElementById('inspTag').textContent = catObj ? catObj.badge : '仙道法器';
    document.getElementById('inspDesc').textContent = it.desc;
    document.getElementById('inspStats').innerHTML = it.stats
      .map((s) => `<span class="insp-pill">${s}</span>`)
      .join('');
    if (this.turntable) this.turntable.setItem(it.id);
    else document.getElementById('turntableCanvas').style.background = `url("${this.thumbs[it.id]}") center / contain no-repeat`;
  }

  openRankModal() {
    this.renderFullRankList();
    this.openModal('modalRank');
    if (this.rankTab !== 'local') {
      this.lb.refreshBoard(this.rankTab);
    }
  }

  openNickModal() {
    const inp = document.getElementById('modalNickInput');
    inp.value = this.save.nickname || '';
    document.getElementById('modalNickHint').textContent =
      '先打后取名：设置道号后立即将已核验的最高分同步公开至全服总榜与本周剑榜。';
    this.openModal('modalNick');
    setTimeout(() => inp.focus(), 60);
  }

  async openTop10PosterModal() {
    const tab = this.rankTab === 'weekly' ? 'weekly' : 'all';
    const view = this.lb.getBoardView(tab, this.save);
    const tabTitle = tab === 'weekly' ? '本周剑榜 · TOP 10' : '天门总榜 · TOP 10';
    const url = await generateTop10Poster({
      coverImgEl: document.getElementById('coverImg'),
      emblemImgEl: document.querySelector('.creator-avatar'),
      tabTitle,
      rows: view.rows,
      myRank: view.me?.rank || null,
      myName: view.me?.nickname || this.save.nickname || '',
      myScore: view.me?.score || this.save.bestScore || 0,
      weekKey: view.weekKey || '',
      totalPlayers: view.totalPlayers || view.rows.length,
    });
    this.posterOriginModal = 'modalRank';
    this.lastPosterDataUrl = url;
    this.lastPosterFilename = `剑阵天门_${tab === 'weekly' ? '周榜十强' : '总榜十强'}.png`;
    this.lastShareCopyText = view.me?.rank
      ? `我在《剑阵天门 · SWORDFRONT》${tab === 'weekly' ? '本周剑榜' : '天门总榜'}位列第 ${view.me.rank} 名（${Number(view.me.score).toLocaleString()} 分），敢来挑战吗？(@RainG999)`
      : `来看看《剑阵天门 · SWORDFRONT》最新${tab === 'weekly' ? '本周剑榜' : '天门总榜'}十强！(@RainG999)`;
    document.getElementById('posterModalEyebrow').textContent = '1080 × 1440 全服十强战榜 · @RainG999';
    document.getElementById('posterModalTitle').textContent = tabTitle;
    document.getElementById('posterPreviewImg').src = url;
    this.openModal('modalPoster');
  }

  openSettingsModal() {
    const s = this.save.settings;
    const sensPct = Math.round((s.sens || 1) * 100);
    const camPct = Math.round((s.camFollow || 1) * 100);
    const fxPct = Math.round((s.fxScale ?? 1) * 100);

    document.getElementById('sliderSens').value = String(sensPct);
    document.getElementById('valSens').textContent = `${sensPct}%`;
    document.getElementById('sliderCam').value = String(camPct);
    document.getElementById('valCam').textContent = `${camPct}%`;
    document.getElementById('sliderFx').value = String(fxPct);
    document.getElementById('valFx').textContent = `${fxPct}%`;

    const aimBtn = document.getElementById('toggleAutoAim');
    aimBtn.classList.toggle('on', s.autoAim !== false);
    aimBtn.textContent = s.autoAim !== false ? '开启' : '关闭';

    const sfxBtn = document.getElementById('toggleSfx');
    sfxBtn.classList.toggle('on', s.sfx);
    sfxBtn.textContent = s.sfx ? '开启' : '关闭';

    const bgmBtn = document.getElementById('toggleBgm');
    bgmBtn.classList.toggle('on', s.bgm);
    bgmBtn.textContent = s.bgm ? '开启' : '关闭';

    document.querySelectorAll('#qualityGroup button').forEach((b) => {
      b.classList.toggle('active', b.dataset.q === s.quality);
    });
    this.openModal('modalSettings');
  }

  openPauseModal() {
    if (!this.run) return;
    const r = this.run;
    const tiles = [
      ['当前战绩', `${r.score.toLocaleString()} 分`],
      ['御剑推进', `${Math.floor(r.distance)} m`],
      ['周天飞剑', `${r.swordCount} 柄`],
      ['本命剑威', `${Math.round(this.getEffectivePower() * 100)}%`],
      ['全阵攻速', `${Math.round(this.getEffectiveRate() * 100)}%`],
      ['有效剑距', `${this.getEffectiveRange()} m`],
    ];
    document.getElementById('pauseBuildSummary').innerHTML = tiles
      .map(([k, v]) => `<div class="stat-tile"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');
    this.openModal('modalPause');
  }

  // ==========================================================================
  // BATTLE RUN INITIALIZATION & CLEANUP
  // ==========================================================================
  removeBattleObj(obj) {
    if (!obj) return;
    this.battleRoot.remove(obj);
    disposeObject3D(obj);
  }

  clearBattleEntities() {
    while (this.battleRoot.children.length > 0) {
      const ch = this.battleRoot.children[0];
      this.battleRoot.remove(ch);
      if (ch.userData && ch.userData.pooled && ch.userData.kind) {
        releaseEnemy3D(ch.userData.kind, ch);
      } else {
        disposeObject3D(ch);
      }
    }
    while (this.companionGroup.children.length > 0) {
      const ch = this.companionGroup.children[0];
      this.companionGroup.remove(ch);
      disposeObject3D(ch);
    }
    if (this.projCoreInst) this.projCoreInst.count = 0;
    if (this.projAuraInst) this.projAuraInst.count = 0;
    if (this.projWheelInst) this.projWheelInst.count = 0;
    if (this.burstInst) this.burstInst.count = 0;
    if (this.ringInst) this.ringInst.count = 0;
    if (this.flyingSwordInst) this.flyingSwordInst.count = 0;
    if (this.shadowInst) {
      this._dummyObj.position.set(0, 0.035, this.playerZ);
      this._dummyObj.rotation.set(0, 0, 0);
      this._dummyObj.scale.setScalar(1.05);
      this._dummyObj.updateMatrix();
      this.shadowInst.setMatrixAt(0, this._dummyObj.matrix);
      this.shadowInst.count = 1;
      this.shadowInst.instanceMatrix.needsUpdate = true;
    }
    if (this.lightningGeo) this.lightningGeo.setDrawRange(0, 0);
    this.floatTexts = [];
    this.hitMarkers = [];
  }

  startRun() {
    this.clearBattleEntities();

    const up = this.save.upgrades;
    const startSwords = SECT_UPGRADES[0].calc(up.startSwords || 0);
    const maxHp = SECT_UPGRADES[1].calc(up.maxHp || 0);
    const basePowerPct = SECT_UPGRADES[2].calc(up.basePower || 0);
    const startArmor = SECT_UPGRADES[3].calc(up.startArmor || 0);
    const ultStart = SECT_UPGRADES[4].calc(up.ultStart || 0);

    this.run = {
      active: true,
      introTimer: 0.85, // Cinematic camera launch swoop!
      elapsedSec: 0,
      damageTaken: 0,
      lastDamageSource: '历练归来',
      score: 0,
      distance: 0,
      speed: 14.8,
      x: 0,
      vx: 0,
      hp: maxHp,
      maxHp,
      trailHp: maxHp,
      armor: startArmor,
      maxArmor: 6,
      swordCount: startSwords,
      maxSwords: 36,
      arrayRank: 0,

      mainWeaponId: 'qingming',
      mainTier: 1,
      fusedWeapons: [],
      retainers: [],
      runes: [],
      artifactId: null,
      armorItemId: null,
      beastId: null,
      collectedIds: ['qingming'],

      powerBase: basePowerPct / 100,
      powerAdd: 0,
      powerPerSword: 0,
      rateAdd: 0,
      rangeAdd: 0,
      pierceAdd: 0,
      shieldBreakAdd: 0,
      bossMultAdd: 0,
      dmgReduce: 0,
      moveSpeedMult: 1.0,
      dodgeWindow: 0.48,
      slowPct: 0,
      burnMult: 0,
      splitCount: 0,
      extraJade: 0,
      overclockDurAdd: 0,
      regenPer6s: 0,
      regenTimer: 0,
      novaOnHit: false,
      healOnGate: 0,
      comboHoldAdd: 0,
      executeAdd: 0,
      laneRelief: 0,
      laneReliefTimer: 0,
      ultChargeRate: 1.0,
      ultDmgMult: 1.0,
      gateBonusSword: 0,

      fireTimer: 0,
      retainerFireTimer: 0,
      artifactTimer: 0,
      beastTimer: 0,
      stormTimer: 0,
      stormFireTimer: 0,
      ultCharge: ultStart,
      invulnTimer: 0,
      hurtBlinkTimer: 0,
      slowMoTimer: 0,
      overclockTimer: 0,
      shakeTimer: 0,
      shakeMag: 0,

      combo: 0,
      maxCombo: 0,
      comboTimer: 0,
      kills: 0,
      cycleKills: 0,
      bossKills: 0,
      extremeDodges: 0,
      consecDodges: 0,
      jadeEarned: 0,
      laneLeft: 0,
      laneRight: 0,
      breachLeftTimer: 0,
      breachRightTimer: 0,
      breachKillsNeededL: 0,
      breachKillsNeededR: 0,

      nextWaveDist: 12,
      nextGateDist: 34,
      nextPedestalDist: 56, // Breakable Jade-Gold Treasure Pedestals!
      nextHazardDist: 52,
      nextMilestoneDist: 200, // Mid-run 3-card Breakthroughs at 200m, 400m!
      nextCheckpointDist: 150, // Anti-tamper segmented telemetry checkpoints
      nextBossDist: 500,
      waveCount: 0,
      gateCount: 0,
      realmIdx: 0,

      projectiles: [],
      enemies: [],
      gates: [],
      pedestals: [],
      hazards: [],
      shockwaves: [],
      lightningFx: [],
      bursts: [],
      rings: [],
      ultFx: [],
      boss: null,
      chest: null,
    };

    // Optional ?stress=1 QA preset: jump directly into late-game 36-sword + 4-weapon + 贯日印 split load!
    if (/[?&]stress=1\b/i.test(window.location.search || '')) {
      this.run.swordCount = 36;
      this.run.distance = 620;
      this.run.nextBossDist = 1150;
      this.run.nextMilestoneDist = 800;
      this.run.nextWaveDist = 621;
      this.run.nextGateDist = 638;
      this.run.nextPedestalDist = 655;
      this.run.nextHazardDist = 665;
      this.run.waveCount = 24;
      this.run.fusedWeapons = ['chiyan', 'zixiao', 'taiji'];
      this.run.splitCount = 1;
      this.run.rateAdd = 0.45;
      this.run.overclockTimer = 12;
      this.run.stormTimer = 12;
    }

    this._hudCache = {};
    this._hudAccum = 0;
    this.avgFrameMs = 16.7;
    this.slowFrameAccum = 0;

    this.targetX = 0;
    this.commander.position.set(0, 0, this.playerZ);
    this.commander.rotation.set(0, 0, 0);
    this.commander.visible = true;
    applyCommanderArmorVisual(this.commander, null);
    this.scarfRibbon.reset(0, 1.4, this.playerZ + 0.35);
    this.wakeLeft.reset(-0.32, 0.28, this.playerZ + 0.4);
    this.wakeRight.reset(0.32, 0.28, this.playerZ + 0.4);

    this.applyRealmVisuals(0);
    this.syncArrayTier(true);
    this.rebuildLoadoutHUD();
    this.updateBattleHUD(null, true);

    this.screen = 'match';
    this.paused = false;
    this.appEl.dataset.screen = 'match';
    document.getElementById('entry').classList.remove('active');
    document.getElementById('match').classList.add('active');
    document.getElementById('bossHud').classList.add('hidden');
    document.getElementById('stageCrest').classList.remove('hidden');
    document.getElementById('toastStack').innerHTML = '';

    this.lb.startRunSession();
    this.sound.startBgm();
    this.startLoop();
  }

  returnToEntry() {
    this.sound.stopBgm();
    this.clearBattleEntities();
    this.screen = 'entry';
    this.paused = false;
    this.appEl.dataset.screen = 'entry';
    document.getElementById('match').classList.remove('active');
    document.getElementById('entry').classList.add('active');
    this.refreshEntryUI();
  }

  applyRealmVisuals(idx) {
    const realm = BRIDGE_REALMS[idx % BRIDGE_REALMS.length];
    this.scene.fog.color.setHex(realm.fogHex);
    this.sky.skyMat.uniforms.uTopColor.value.setHex(realm.skyTop);
    this.sky.skyMat.uniforms.uMidColor.value.setHex(realm.skyMid);
    this.sky.skyMat.uniforms.uHorizonColor.value.setHex(realm.skyHor);
    if (this.sky.vistaMat) {
      this.sky.vistaMat.color.setHex(realm.vistaTint ?? 0xffffff);
    }
    this.env.cyanLineMat.color.setHex(realm.glowHex);
    this.env.cyanLineMat.emissive.setHex(realm.glowHex);
    document.getElementById('stageNameText').textContent = realm.name;
  }

  // ==========================================================================
  // STATS, SWORD-ARRAY FORMATION & VISUAL ARMOR MORPHING
  // ==========================================================================
  getArrayTierObj(swords) {
    for (let i = ARRAY_TIERS.length - 1; i >= 0; i--) {
      if (swords >= ARRAY_TIERS[i].min) return ARRAY_TIERS[i];
    }
    return ARRAY_TIERS[0];
  }

  getEffectivePower() {
    const r = this.run;
    const tier = this.getArrayTierObj(r.swordCount);
    return r.powerBase * (1 + r.powerAdd + tier.dmgBonus + r.swordCount * r.powerPerSword + (r.mainTier - 1) * 0.22);
  }

  getEffectiveRate() {
    const r = this.run;
    const tier = this.getArrayTierObj(r.swordCount);
    const oc = r.overclockTimer > 0 ? 0.65 : 0;
    return 1 + r.rateAdd + tier.rateBonus + oc;
  }

  getEffectiveRange() {
    return 20 + (this.run ? this.run.rangeAdd : 0);
  }

  syncArrayTier(silent = false) {
    const r = this.run;
    r.swordCount = Math.max(1, Math.min(r.maxSwords, Math.round(r.swordCount)));
    const tier = this.getArrayTierObj(r.swordCount);

    if (!silent && tier.rank > r.arrayRank) {
      this.pushToast(`晋阶 · ${tier.name}`, 'gold');
      this.spawnRingBurst(r.x, 1.1, this.playerZ, tier.bladeHex, 2.8);
      this.sound.playOverclock();
    }
    r.arrayRank = tier.rank;

    if (this.flyingSwordInst) {
      this.flyingSwordInst.count = Math.min(36, r.swordCount);
      this.flyingSwordInst.material.emissive.setHex(tier.bladeHex);
    }
  }

  acquireItem(itemId) {
    const r = this.run;
    const item = ITEM_BY_ID[itemId];
    if (!item) return;

    if (!r.collectedIds.includes(itemId)) r.collectedIds.push(itemId);

    if (item.cat === 'main') {
      if (r.mainWeaponId === item.id) {
        r.mainTier += 1;
        this.pushToast(`同诀升阶 · ${item.short} ${r.mainTier}阶`, 'gold');
      } else if (r.fusedWeapons.includes(item.id)) {
        r.mainTier += 1;
        r.powerAdd += 0.14;
        this.pushToast(`剑意精进 · ${item.short}`, 'gold');
      } else if (r.fusedWeapons.length < 3) {
        r.fusedWeapons.push(item.id);
        this.pushToast(`异诀融合 · ${item.name}`, 'buff');
      } else {
        r.mainWeaponId = item.id;
        r.mainTier += 1;
        this.pushToast(`本命易诀 · ${item.name}`, 'gold');
      }
    } else {
      const ef = item.effect || {};
      if (ef.powerAdd) r.powerAdd += ef.powerAdd;
      if (ef.rateAdd) r.rateAdd += ef.rateAdd;
      if (ef.rangeAdd) r.rangeAdd += ef.rangeAdd;
      if (ef.pierceAdd) r.pierceAdd += ef.pierceAdd;
      if (ef.shieldBreakAdd) r.shieldBreakAdd += ef.shieldBreakAdd;
      if (ef.bossMultAdd) r.bossMultAdd += ef.bossMultAdd;
      if (ef.dmgReduce) r.dmgReduce = Math.min(0.6, r.dmgReduce + ef.dmgReduce);
      if (ef.moveSpeedAdd) r.moveSpeedMult += ef.moveSpeedAdd;
      if (ef.dodgeWindow) r.dodgeWindow = Math.max(r.dodgeWindow, ef.dodgeWindow);
      if (ef.slowPct) r.slowPct = Math.max(r.slowPct, ef.slowPct);
      if (ef.burnMult) r.burnMult += ef.burnMult;
      if (ef.splitCount) r.splitCount = Math.max(r.splitCount, ef.splitCount);
      if (ef.extraJade) r.extraJade += ef.extraJade;
      if (ef.overclockDurAdd) r.overclockDurAdd += ef.overclockDurAdd;
      if (ef.regenPer6s) r.regenPer6s += ef.regenPer6s;
      if (ef.novaOnHit) r.novaOnHit = true;
      if (ef.healOnGate) r.healOnGate += ef.healOnGate;
      if (ef.comboHoldAdd) r.comboHoldAdd += ef.comboHoldAdd;
      if (ef.executeAdd) r.executeAdd += ef.executeAdd;
      if (ef.laneRelief) r.laneRelief += ef.laneRelief;
      if (ef.ultChargeRate) r.ultChargeRate += ef.ultChargeRate;
      if (ef.ultDmgAdd) r.ultDmgMult += ef.ultDmgAdd;
      if (ef.gateBonusSword) r.gateBonusSword += ef.gateBonusSword;
      if (ef.powerPerSword) r.powerPerSword += ef.powerPerSword;

      if (ef.maxHpAdd) {
        r.maxHp += ef.maxHpAdd;
        r.hp = Math.min(r.maxHp, r.hp + ef.maxHpAdd);
      }
      if (ef.instantHeal) r.hp = Math.min(r.maxHp, r.hp + ef.instantHeal);
      if (ef.maxArmorAdd) r.maxArmor = Math.min(8, r.maxArmor + ef.maxArmorAdd);
      if (ef.armorGain) r.armor = Math.min(r.maxArmor, r.armor + ef.armorGain);
      if (ef.swordsAdd) {
        r.swordCount = Math.min(r.maxSwords, r.swordCount + ef.swordsAdd);
        this.syncArrayTier();
      }

      if (item.cat === 'retainer') {
        r.retainers.push(item.id);
        this.pushToast(`剑侍入阵 · ${item.short}`, 'buff');
      } else if (item.cat === 'rune') {
        r.runes.push(item.id);
        this.pushToast(`剑印铭刻 · ${item.short}`, 'buff');
      } else if (item.cat === 'artifact') {
        r.artifactId = item.id;
        this.pushToast(`法宝祭出 · ${item.short}`, 'gold');
      } else if (item.cat === 'armor') {
        r.armorItemId = item.id;
        applyCommanderArmorVisual(this.commander, item.id);
        this.pushToast(`灵甲换装 · ${item.short}`, 'gold');
      } else if (item.cat === 'beast') {
        r.beastId = item.id;
        this.pushToast(`灵兽护法 · ${item.short}`, 'buff');
      }
    }

    this.rebuildCompanion3D();
    this.rebuildLoadoutHUD();
  }

  rebuildCompanion3D() {
    while (this.companionGroup.children.length > 0) {
      this.companionGroup.remove(this.companionGroup.children[0]);
    }
    const r = this.run;
    r.retainerMeshes = [];

    const pz = this.playerZ;
    const slots = [
      [-1.55, 0.15, pz + 0.75],
      [1.55, 0.15, pz + 0.75],
      [-2.65, 0.2, pz + 1.5],
      [2.65, 0.2, pz + 1.5],
    ];
    r.retainers.slice(0, 4).forEach((retId, idx) => {
      const m = buildCatalogItem3D(retId);
      m.scale.setScalar(0.85);
      m.rotation.y = Math.PI;
      m.userData.offset = slots[idx];
      this.companionGroup.add(m);
      r.retainerMeshes.push(m);
    });

    r.artifactMesh = null;
    if (r.artifactId) {
      const art = buildCatalogItem3D(r.artifactId);
      art.scale.setScalar(0.62);
      this.companionGroup.add(art);
      r.artifactMesh = art;
    }

    r.beastMesh = null;
    r.beastPrevPos = new THREE.Vector3(r.x, 3.05, pz);
    if (r.beastId) {
      const bst = buildCatalogItem3D(r.beastId);
      bst.scale.setScalar(0.76);
      this.companionGroup.add(bst);
      r.beastMesh = bst;
    }
  }

  rebuildLoadoutHUD() {
    const r = this.run;
    const rigEl = document.getElementById('rig');
    const mainIt = ITEM_BY_ID[r.mainWeaponId] || CATALOG_ITEMS[0];
    const totalArts = 1 + r.fusedWeapons.length;

    let html = `
      <div class="rig-main-card chamfer-xs">
        <img src="${this.thumbs[mainIt.id] || './assets/emblem.jpg'}" alt="${mainIt.name}" />
        <span class="rig-tier-badge">${r.mainTier}阶</span>
        <div class="rig-main-meta">
          <span class="rig-main-name">${mainIt.short}</span>
          <span class="rig-main-sub">${totalArts > 1 ? `${totalArts}重剑诀融合` : '自动凝剑'}</span>
        </div>
      </div>
    `;

    const slotIds = [
      ...r.fusedWeapons.slice(0, 2),
      r.armorItemId,
      r.artifactId,
      r.beastId,
    ].filter(Boolean).slice(0, 4);

    for (const sid of slotIds) {
      const it = ITEM_BY_ID[sid];
      if (!it) continue;
      html += `
        <div class="rig-slot-card chamfer-xs" title="${it.name}">
          <img src="${this.thumbs[it.id] || './assets/emblem.jpg'}" alt="${it.short}" />
        </div>
      `;
    }
    rigEl.innerHTML = html;
  }

  // ==========================================================================
  // SPAWNERS: GATES, BREAKABLE TREASURE PEDESTALS, WAVES, HAZARDS & BOSSES
  // ==========================================================================
  spawnGatePair() {
    const r = this.run;
    r.gateCount += 1;
    const zSpawn = -56;
    const isEquipWave = r.gateCount % 3 === 0;

    const makeMathSpec = (forceNegative = false) => {
      const roll = Math.random();
      if (roll < 0.68 || forceNegative) {
        const val = forceNegative
          ? -(3 + Math.floor(Math.random() * 3))
          : 2 + Math.floor(Math.random() * 3);
        return {
          kind: 'math',
          stat: 'swords',
          val,
          hitProgress: 0,
          hitsNeeded: 4,
          headerText: val < 0 ? '凶煞剑劫' : '周天飞剑',
          titleText: `${val > 0 ? `+${val}` : val}`,
        };
      }
      if (roll < 0.85) {
        const val = 10 + Math.floor(Math.random() * 6);
        return {
          kind: 'math',
          stat: 'power',
          val,
          hitProgress: 0,
          hitsNeeded: 4,
          headerText: '剑意淬炼',
          titleText: `+${val}%`,
        };
      }
      const val = 10 + Math.floor(Math.random() * 6);
      return {
        kind: 'math',
        stat: 'rate',
        val,
        hitProgress: 0,
        hitsNeeded: 4,
        headerText: '御风攻速',
        titleText: `+${val}%`,
      };
    };

    const makeItemSpec = () => {
      const item = CATALOG_ITEMS[Math.floor(Math.random() * CATALOG_ITEMS.length)];
      const cat = CATEGORIES.find((c) => c.id === item.cat);
      return {
        kind: 'item',
        itemId: item.id,
        headerText: cat ? `传承 · ${cat.badge}` : '天门法器',
        titleText: item.name,
      };
    };

    const pairId = `pair_${r.gateCount}`;
    let leftSpec;
    let rightSpec;

    if (isEquipWave) {
      leftSpec = makeItemSpec();
      rightSpec = Math.random() < 0.52 ? makeItemSpec() : makeMathSpec(false);
      if (rightSpec.itemId === leftSpec.itemId) {
        const alt = CATALOG_ITEMS[(CATALOG_ITEMS.indexOf(ITEM_BY_ID[leftSpec.itemId]) + 7) % CATALOG_ITEMS.length];
        rightSpec.itemId = alt.id;
        rightSpec.titleText = alt.name;
      }
    } else {
      const negLeft = Math.random() < 0.5;
      leftSpec = makeMathSpec(negLeft);
      rightSpec = makeMathSpec(!negLeft);
    }

    for (const [laneX, spec] of [[-3.08, leftSpec], [3.08, rightSpec]]) {
      const mesh = createSpiritGate3D(spec);
      mesh.position.set(laneX, 0, zSpawn);
      this.battleRoot.add(mesh);
      r.gates.push({ pairId, x: laneX, z: zSpawn, width: 5.5, spec, mesh, claimed: false });
    }
  }

  // NEW PLAYABILITY MECHANIC: Breakable Jade-Gold Treasure Pedestals (破阵灵匣)!
  spawnBreakablePedestal() {
    const r = this.run;
    const rewards = [
      { kind: 'storm', label: '追踪剑雨', color: '#3ef0e0' },
      { kind: 'swords', label: '飞剑 +4', color: '#ffd24a' },
      { kind: 'fusion', label: '剑诀融合', color: '#c68aff' },
      { kind: 'armor', label: '灵甲回春', color: '#38e596' },
    ];
    const rw = rewards[Math.floor(Math.random() * rewards.length)];
    const x = (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 1.4);
    const z = -54;
    const hp = Math.round(135 * (1 + r.distance / 320));

    const mesh = buildBreakablePedestal3D(rw.kind);
    mesh.position.set(x, 0, z);
    this.battleRoot.add(mesh);

    r.pedestals.push({
      x,
      z,
      hp,
      maxHp: hp,
      reward: rw,
      flashTimer: 0,
      mesh,
    });
  }

  spawnEnemyWave(overrideCount = null, forceFastEscort = false) {
    const r = this.run;
    r.waveCount += 1;
    const scale = 1 + r.distance / 340 + Math.pow(r.distance / 900, 1.55);
    const desired = overrideCount || Math.min(12, 5 + Math.floor(r.waveCount / 2));
    const maxLive = this.isMobile ? 20 : 28;
    const available = Math.max(0, maxLive - r.enemies.length);
    if (available <= 0) return;
    const count = Math.min(desired, available);
    const hpCompensate = desired > count ? desired / count : 1;

    for (let i = 0; i < count; i++) {
      const laneSide = i % 2 === 0 ? -1 : 1;
      const x = laneSide * (1.0 + Math.random() * 4.0);
      const z = (forceFastEscort ? -38 : -52) - Math.floor(i / 2) * 2.8 - Math.random() * 1.4;

      let kind = 'soldier';
      let hp = 48 * scale * hpCompensate;
      let speed = 7.4 + Math.min(4.8, r.distance * 0.0028);
      let radius = 0.68;
      let score = 120;

      const roll = Math.random();
      if (!forceFastEscort && i === 0 && r.waveCount % 4 === 0) {
        kind = 'jadeCarrier';
        hp = 105 * scale * hpCompensate;
        speed = 6.3 + Math.min(2.4, r.distance * 0.0015);
        radius = 0.8;
        score = 280;
      } else if (!forceFastEscort && roll < 0.28 && r.distance > 45) {
        kind = 'heavy';
        hp = 185 * scale * hpCompensate;
        speed = 5.6 + Math.min(2.6, r.distance * 0.0018);
        radius = 1.05;
        score = 270;
      } else if (forceFastEscort || roll < 0.52) {
        kind = 'crawler';
        hp = 38 * scale * hpCompensate;
        speed = 10.2 + Math.min(4.2, r.distance * 0.0025);
        radius = 0.65;
        score = 140;
      }

      const mesh = acquireEnemy3D(kind);
      mesh.position.set(x, 0, z);
      this.battleRoot.add(mesh);

      r.enemies.push({
        kind,
        x,
        z,
        hp,
        maxHp: hp,
        speed,
        radius,
        score,
        flashTimer: 0,
        hitPitch: 0,
        slowTimer: 0,
        burnTimer: 0,
        stunTimer: 0,
        mesh,
      });
    }
  }

  spawnRedZoneHazard(forcedX = null, forcedSafeX = null, showSafe = true) {
    const r = this.run;
    const laneChoices = [-3.45, 0, 3.45];
    const hx = forcedX !== null ? forcedX : laneChoices[Math.floor(Math.random() * laneChoices.length)];
    const width = 3.85;
    const duration = Math.max(1.18, 1.48 - r.distance * 0.00025);

    const escapeDir = forcedSafeX !== null ? (forcedSafeX >= hx ? 1 : -1) : (hx >= 0 ? -1 : 1);
    const safeX = forcedSafeX !== null ? forcedSafeX : hx + escapeDir * (width * 0.5 + 1.45);

    const group = new THREE.Group();

    const stripMat = new THREE.MeshBasicMaterial({
      map: this.redZoneTex,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    });
    const strip = new THREE.Mesh(SHARED_GEO.hazardStrip, stripMat);
    strip.position.set(hx, 0.045, -18);
    group.add(strip);

    const sweepLine = new THREE.Mesh(
      SHARED_GEO.hazardSweep,
      getBasicMat(0xffe45e, 1, true)
    );
    sweepLine.position.set(hx, 0.06, -38);
    group.add(sweepLine);

    let safeStrip = null;
    if (showSafe) {
      const safeMat = new THREE.MeshBasicMaterial({
        map: escapeDir < 0 ? this.safeLeftTex : this.safeRightTex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        depthWrite: false,
      });
      safeStrip = new THREE.Mesh(SHARED_GEO.safeStrip, safeMat);
      safeStrip.position.set(safeX, 0.042, -6);
      group.add(safeStrip);
    }

    this.battleRoot.add(group);
    r.hazards.push({
      x: hx,
      halfW: width * 0.5,
      escapeDir,
      timer: duration,
      maxTime: duration,
      wasPlayerInside: Math.abs(r.x - hx) <= width * 0.5 + 0.3,
      dodged: false,
      group,
      stripMat,
      sweepLine,
      safeStrip,
    });
  }

  spawnBossShockwave(targetX, targetZ) {
    const r = this.run;
    const radius = 3.45;
    const duration = 1.15;

    const group = new THREE.Group();
    group.position.set(targetX, 0.05, targetZ);

    const outerRing = new THREE.Mesh(
      SHARED_GEO.shockOuter,
      new THREE.MeshBasicMaterial({ color: 0xff495c, transparent: true, opacity: 0.88, side: THREE.DoubleSide, forceSinglePass: true })
    );
    group.add(outerRing);

    const fillDisc = new THREE.Mesh(
      SHARED_GEO.shockFill,
      new THREE.MeshBasicMaterial({ color: 0xff3b52, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true })
    );
    fillDisc.scale.setScalar(0.05);
    group.add(fillDisc);

    const goldRing = new THREE.Mesh(
      SHARED_GEO.shockGold,
      new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, forceSinglePass: true })
    );
    goldRing.scale.setScalar(0.05);
    group.add(goldRing);

    this.battleRoot.add(group);
    r.shockwaves.push({ x: targetX, z: targetZ, radius, timer: duration, maxTime: duration, group, fillDisc, goldRing });
  }

  spawnBoss() {
    const r = this.run;
    for (let i = r.gates.length - 1; i >= 0; i--) {
      if (r.gates[i].z < -4) {
        this.removeBattleObj(r.gates[i].mesh);
        r.gates.splice(i, 1);
      }
    }

    const bossIdx = r.bossKills % BOSS_ROSTER.length;
    const cfg = BOSS_ROSTER[bossIdx];
    const mult = 1 + r.bossKills * 1.05;
    const maxHp = Math.round(2150 * mult);
    const shieldHp = Math.round(680 * mult);

    const mesh = buildBoss3D(cfg);
    mesh.position.set(0, 0, -44);
    this.battleRoot.add(mesh);

    r.boss = {
      cfg,
      x: 0,
      z: -44,
      targetZ: -17.0,
      phase: 0,
      hp: maxHp,
      maxHp,
      shieldLayers: cfg.shields,
      shieldHp,
      maxShieldHp: shieldHp,
      activeCoreIdx: 1,
      coreCycleTimer: 3.2,
      attackTimer: 1.85,
      attackCount: 0,
      mesh,
    };

    document.getElementById('stageCrest').classList.add('hidden');
    document.getElementById('bossHud').classList.remove('hidden');
    document.getElementById('bossNameText').textContent = cfg.title;
    const thumbKey = `boss_${cfg.id}`;
    if (this.thumbs[thumbKey]) {
      document.getElementById('bossThumbImg').src = this.thumbs[thumbKey];
    }
    this.sound.playBossWarn();
    this.pushToast(`魔尊降临 · ${cfg.name}`, 'danger');
  }

  // ==========================================================================
  // AUTO-AIM, HOMING SWORD STORM, 3D LIGHTNING ARCS & COMBAT
  // ==========================================================================
  findAutoAimTarget(originX, originZ) {
    if (this.save.settings.autoAim === false) return null;
    const r = this.run;
    if (r.boss) {
      const node = r.boss.mesh.userData.shieldCoreNodes[r.boss.activeCoreIdx];
      const cx = r.boss.x + (r.boss.shieldLayers > 0 && node ? node.localX : 0);
      return { x: cx, z: r.boss.z };
    }
    let best = null;
    let bestScore = Infinity;
    for (const ped of r.pedestals) {
      if (ped.z >= originZ - 0.5 || ped.z < originZ - 36) continue;
      const dx = Math.abs(ped.x - originX);
      if (dx > 2.8) continue;
      const metric = (originZ - ped.z) + dx * 2.0;
      if (metric < bestScore) {
        bestScore = metric;
        best = ped;
      }
    }
    for (const e of r.enemies) {
      if (e.z >= originZ - 0.5 || e.z < originZ - 42) continue;
      const dx = Math.abs(e.x - originX);
      const dz = originZ - e.z;
      if (dx > 5.8) continue;
      const metric = dz + dx * 2.4;
      if (metric < bestScore) {
        bestScore = metric;
        best = e;
      }
    }
    return best;
  }

  spawnLightningArc(x1, y1, z1, x2, y2, z2) {
    if (!this.run) return;
    if (this.run.lightningFx.length >= 24) this.run.lightningFx.shift();
    const steps = 5;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = i === 0 || i === steps ? 0 : 0.45;
      pts.push(
        THREE.MathUtils.lerp(x1, x2, t) + (Math.random() - 0.5) * jitter,
        THREE.MathUtils.lerp(y1, y2, t) + (Math.random() - 0.5) * jitter,
        THREE.MathUtils.lerp(z1, z2, t)
      );
    }
    this.run.lightningFx.push({ pts, age: 0, maxAge: 0.14 });
  }

  fireSwordVolleys() {
    const r = this.run;
    const baseDmg = 18 * this.getEffectivePower();
    const activeArts = [r.mainWeaponId, ...r.fusedWeapons];
    const arrayStreams = Math.min(5, 1 + Math.floor(r.swordCount / 8) + Math.min(2, r.mainTier - 1));
    const aimTarget = this.findAutoAimTarget(r.x, this.playerZ - 1.0);

    let aimAngle = 0;
    if (aimTarget) {
      const dx = aimTarget.x - r.x;
      const dz = (this.playerZ - 1.0) - aimTarget.z;
      if (dz > 1.5) {
        aimAngle = THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.36, 0.36);
      }
    }
    r.lastAimAngle = aimAngle;

    activeArts.forEach((artId, idx) => {
      const item = ITEM_BY_ID[artId];
      if (!item || !item.weapon) return;
      const w = item.weapon;
      const isPrimary = idx === 0;
      const dmg = baseDmg * w.dmgMult * (isPrimary ? 1 : 0.72);

      if (idx === 0) this.sound.playSwordShot(w.pattern);

      if (w.pattern === 'fan') {
        const count = w.pellets + (isPrimary ? Math.min(4, r.mainTier - 1) : 0);
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0 : i / (count - 1) - 0.5;
          const angle = aimAngle * 0.65 + t * w.spread * 2;
          this.spawnProjectile({
            x: r.x + t * 0.7,
            z: this.playerZ - 1.1,
            vx: Math.sin(angle) * w.speed,
            vz: -Math.cos(angle) * w.speed,
            dmg,
            color: w.color,
            pierce: w.pierce + r.pierceAdd,
            pattern: 'fan',
          });
        }
      } else if (w.pattern === 'wheel') {
        const wheels = isPrimary ? Math.min(3, 1 + Math.floor((r.mainTier - 1) / 2)) : 1;
        for (let i = 0; i < wheels; i++) {
          const off = (i - (wheels - 1) / 2) * 1.1;
          this.spawnProjectile({
            x: r.x + off,
            z: this.playerZ - 1.2,
            vx: Math.sin(aimAngle) * w.speed * 0.75,
            vz: -Math.cos(aimAngle) * w.speed,
            dmg,
            color: w.color,
            pierce: w.pierce + r.pierceAdd,
            radius: 0.85,
            pattern: 'wheel',
          });
        }
      } else {
        const streams = isPrimary ? arrayStreams : Math.max(1, Math.floor(arrayStreams * 0.6));
        for (let i = 0; i < streams; i++) {
          const off = (i - (streams - 1) / 2) * 0.54;
          const ang = aimAngle + off * 0.025;
          this.spawnProjectile({
            x: r.x + off,
            z: this.playerZ - 1.05 + Math.abs(off) * 0.16,
            vx: Math.sin(ang) * w.speed,
            vz: -Math.cos(ang) * w.speed,
            dmg,
            color: w.color,
            pierce: w.pierce + r.pierceAdd,
            chain: w.chain || 0,
            splash: w.splash || 0,
            shieldBonus: w.shieldBonus || 1,
            pattern: w.pattern,
          });
        }
      }
    });
  }

  spawnProjectile({
    x,
    z,
    vx,
    vz,
    dmg,
    color = 0x20dcd0,
    pierce = 0,
    radius = 0.44,
    chain = 0,
    splash = 0,
    shieldBonus = 1,
    pattern = 'stream',
    isSplit = false,
    homing = false,
  }) {
    const r = this.run;
    if (!r) return;
    const maxProj = this.isMobile ? 120 : 156;
    if (r.projectiles.length >= maxProj) {
      if (isSplit) return;
      r.projectiles.shift();
    }

    r.projectiles.push({
      x,
      z,
      startZ: z,
      vx,
      vz,
      rotY: Math.atan2(-vx, -vz),
      dmg,
      color,
      pierce,
      radius,
      chain,
      splash,
      shieldBonus,
      pattern,
      isSplit,
      homing,
      hitSet: new Set(),
    });
  }

  triggerUltimate(showHint = true) {
    const r = this.run;
    if (!r || !r.active || this.paused) return;
    if (r.ultCharge < 100) {
      if (showHint && r.elapsedSec >= (r.nextChargeHint || 0)) {
        this.pushToast('剑罚蓄力中 · 蓄满后释放', 'buff');
        r.nextChargeHint = r.elapsedSec + 2.2;
      }
      return;
    }

    r.ultCharge = 0;
    r.invulnTimer = Math.max(r.invulnTimer, 2.4);
    r.stormTimer = Math.max(r.stormTimer, 2.2);
    this.triggerShake(0.45, 0.45);
    this.sound.playUltimate();
    this.pushToast('神通 · 九霄剑罚降世!', 'gold');

    for (const h of r.hazards) this.removeBattleObj(h.group);
    r.hazards = [];
    for (const sw of r.shockwaves) this.removeBattleObj(sw.group);
    r.shockwaves = [];

    const fxGroup = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffdf6b, transparent: true, opacity: 0.78 });
    for (const s of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 26, 10), beamMat);
      beam.position.set(s * 2.6, 12, -16);
      fxGroup.add(beam);
    }

    const giantSword = createDetailedSwordMesh({
      bladeHex: 0xffdf6b,
      coreHex: 0xffffff,
      guardHex: 0x3ef0e0,
      length: 9.5,
      width: 1.75,
      glow: 1.1,
    });
    giantSword.rotation.z = Math.PI;
    giantSword.position.set(0, 18, -15);
    fxGroup.add(giantSword);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: 0x3ef0e0, transparent: true, opacity: 0.32, wireframe: true })
    );
    dome.position.set(0, 0.05, -15);
    fxGroup.add(dome);

    this.battleRoot.add(fxGroup);
    r.ultFx.push({ group: fxGroup, giantSword, dome, age: 0, maxAge: 1.25 });

    const ultDmg = 260 * this.getEffectivePower() * r.ultDmgMult;
    for (let i = r.enemies.length - 1; i >= 0; i--) {
      this.damageEnemy(r.enemies[i], ultDmg, true);
    }
    if (r.boss) {
      this.damageBoss(ultDmg * 1.35, 1.5, true);
    }
  }

  damagePedestal(ped, dmg) {
    const r = this.run;
    ped.hp -= dmg;
    ped.flashTimer = 0.06;
    setEnemyFlash(ped.mesh, true);
    this.sound.playHit(true);
    this.spawnHitMarker(ped.x, 1.3, ped.z, true);

    if (ped.hp <= 0) {
      const idx = r.pedestals.indexOf(ped);
      if (idx !== -1) r.pedestals.splice(idx, 1);
      this.removeBattleObj(ped.mesh);
      this.spawnBurst(ped.x, 1.2, ped.z, 0xffd24a, 14);
      this.spawnRingBurst(ped.x, 0.25, ped.z, 0x3ef0e0, 3.2);
      this.sound.playGateClaim(true);
      r.score += 520;

      const rk = ped.reward.kind;
      if (rk === 'storm') {
        r.stormTimer = Math.max(r.stormTimer, 3.6);
        this.pushToast('破阵灵匣 · 万剑追踪风暴!', 'buff');
        this.addFloatText(ped.x, 2.2, ped.z, '万剑追踪风暴!', '#3ef0e0', 22, true);
      } else if (rk === 'swords') {
        r.swordCount = Math.min(r.maxSwords, r.swordCount + 4);
        this.syncArrayTier();
        this.rebuildLoadoutHUD();
        this.pushToast('破阵灵匣 · 飞剑 +4', 'gold');
        this.addFloatText(ped.x, 2.2, ped.z, '飞剑 +4!', '#ffd24a', 22, true);
      } else if (rk === 'armor') {
        r.armor = Math.min(r.maxArmor, r.armor + 1);
        r.hp = Math.min(r.maxHp, r.hp + 18);
        this.pushToast('破阵灵匣 · 灵甲 +1 · 回血 +18', 'buff');
        this.addFloatText(ped.x, 2.2, ped.z, '+1灵甲 +18血', '#38e596', 20, true);
      } else {
        const mains = CATALOG_ITEMS.filter((x) => x.cat === 'main' && x.id !== r.mainWeaponId && !r.fusedWeapons.includes(x.id));
        const pick = mains.length ? mains[Math.floor(Math.random() * mains.length)] : CATALOG_ITEMS[Math.floor(Math.random() * CATALOG_ITEMS.length)];
        this.acquireItem(pick.id);
        this.addFloatText(ped.x, 2.2, ped.z, `获 ${pick.short}!`, '#ffd24a', 21, true);
      }
    }
  }

  damageEnemy(enemy, amount, isCrit = false) {
    const r = this.run;
    let dmg = amount;
    if (r.executeAdd > 0 && enemy.hp < enemy.maxHp * 0.5) {
      dmg *= 1 + r.executeAdd;
    }
    enemy.hp -= dmg;
    enemy.flashTimer = 0.075;
    enemy.z -= enemy.kind === 'heavy' ? 0.08 : 0.22;
    enemy.hitPitch = -0.28;
    setEnemyFlash(enemy.mesh, true);
    if (r.slowPct > 0) enemy.slowTimer = 1.8;
    if (r.burnMult > 0) enemy.burnTimer = 2.5;

    this.sound.playHit(false);
    this.spawnHitMarker(enemy.x, 1.15, enemy.z, isCrit);
    const now = performance.now();
    if (isCrit || !this.lastHitBurstAt || now - this.lastHitBurstAt >= 42) {
      this.lastHitBurstAt = now;
      this.spawnBurst(enemy.x, 1.0, enemy.z, isCrit ? 0xffd24a : 0x3ef0e0, isCrit ? 4 : 2);
    }
    this.addFloatText(enemy.x, 1.65, enemy.z, `${Math.round(dmg)}`, isCrit ? '#ffd24a' : '#ffffff', isCrit ? 20 : 15, false, enemy);

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
  }

  killEnemy(enemy) {
    const r = this.run;
    const idx = r.enemies.indexOf(enemy);
    if (idx === -1) return;
    r.enemies.splice(idx, 1);
    this.battleRoot.remove(enemy.mesh);
    releaseEnemy3D(enemy.kind, enemy.mesh);

    this.spawnBurst(enemy.x, 0.9, enemy.z, enemy.kind === 'jadeCarrier' ? 0x3ef0e0 : 0xff5a3c, 10);
    this.spawnRingBurst(enemy.x, 0.12, enemy.z, enemy.kind === 'jadeCarrier' ? 0x3ef0e0 : 0xffc842, 1.85);

    r.combo += 1;
    r.maxCombo = Math.max(r.maxCombo, r.combo);
    r.comboTimer = 3.4 + r.comboHoldAdd;
    const mult = this.getComboMultiplier(r.combo);
    r.score += Math.round(enemy.score * mult);

    r.kills += 1;
    r.cycleKills += 1;
    r.ultCharge = Math.min(100, r.ultCharge + 2.4 * r.ultChargeRate);

    if (enemy.kind === 'jadeCarrier') {
      this.awardJade(2);
      r.hp = Math.min(r.maxHp, r.hp + 12);
      this.addFloatText(enemy.x, 2.0, enemy.z, '+2★仙玉 · +12气血', '#3ef0e0', 18, true);
    }

    if (enemy.x < 0) {
      if (r.breachLeftTimer > 0) {
        r.breachKillsNeededL -= 1;
        if (r.breachKillsNeededL <= 0) {
          r.breachLeftTimer = 0;
          r.laneLeft = 3;
          this.pushToast('左路防线稳固!', 'buff');
        }
      } else if (r.laneLeft > 0 && r.kills % 2 === 0) {
        r.laneLeft = Math.max(0, r.laneLeft - 1);
      }
    } else {
      if (r.breachRightTimer > 0) {
        r.breachKillsNeededR -= 1;
        if (r.breachKillsNeededR <= 0) {
          r.breachRightTimer = 0;
          r.laneRight = 3;
          this.pushToast('右路防线稳固!', 'buff');
        }
      } else if (r.laneRight > 0 && r.kills % 2 === 0) {
        r.laneRight = Math.max(0, r.laneRight - 1);
      }
    }

    if (r.cycleKills >= 30) {
      r.cycleKills -= 30;
      const jadeGain = 1 + r.extraJade;
      this.awardJade(jadeGain);
      r.overclockTimer = Math.max(r.overclockTimer, 2.4 + r.overclockDurAdd);
      r.stormTimer = Math.max(r.stormTimer, 2.4);
      this.sound.playOverclock();
      this.pushToast(`剑意超频 · 获 ★${jadeGain} 仙玉`, 'gold');
    }
  }

  damageBoss(amount, shieldMult = 1, alignedCore = false) {
    const r = this.run;
    const b = r.boss;
    if (!b) return;

    const coreNode = b.mesh.userData.shieldCoreNodes[b.activeCoreIdx];
    const hitX = b.x + (coreNode ? coreNode.localX : 0);

    if (b.shieldLayers > 0) {
      const alignBonus = alignedCore ? 1.55 : 0.72;
      const sDmg = amount * shieldMult * alignBonus * (1 + r.shieldBreakAdd);
      b.shieldHp -= sDmg;
      this.sound.playHit(true);
      this.spawnHitMarker(hitX, 2.4, b.z + 1.4, alignedCore);
      this.addFloatText(hitX, 3.2, b.z + 1.5, `${Math.round(sDmg)}`, alignedCore ? '#ffd24a' : '#68faf0', alignedCore ? 20 : 15, false, b);

      if (b.shieldHp <= 0) {
        b.shieldLayers -= 1;
        this.spawnRingBurst(b.x, 2.6, b.z, 0x3ef0e0, 5.5);
        this.triggerShake(0.35, 0.35);
        this.sound.playGateClaim(true);
        if (b.shieldLayers > 0) {
          b.shieldHp = b.maxShieldHp;
          b.activeCoreIdx = (b.activeCoreIdx + 1) % 3;
          this.pushToast('击碎一层魔尊灵盾!', 'buff');
        } else {
          b.mesh.userData.shieldDome.visible = false;
          b.mesh.userData.shieldWire.visible = false;
          this.pushToast('灵盾击碎 · 阵眼核心暴露!', 'gold');
        }
      }
      return;
    }

    const coreDmg = amount * (1.2 + r.bossMultAdd);
    b.hp -= coreDmg;
    this.sound.playHit(false);
    this.spawnHitMarker(b.x, 2.6, b.z + 1.4, true);
    this.addFloatText(b.x, 3.1, b.z + 1.4, `${Math.round(coreDmg)}`, '#ffd24a', 21, false, b);

    if (b.hp <= 0) {
      this.defeatBoss();
    }
  }

  defeatBoss() {
    const r = this.run;
    const b = r.boss;
    if (!b) return;

    this.removeBattleObj(b.mesh);
    r.boss = null;
    r.bossKills += 1;
    r.score += Math.round(3500 * (1 + r.bossKills * 0.5));
    this.lb.recordCheckpoint(r.distance, r.score, r.bossKills);
    this.awardJade(12);

    this.spawnBurst(b.x, 2.5, b.z, 0xffd24a, 24);
    this.spawnRingBurst(b.x, 1.2, b.z, 0xffd24a, 6.5);
    this.triggerShake(0.5, 0.5);
    this.sound.playUltimate();
    document.getElementById('bossHud').classList.add('hidden');
    document.getElementById('stageCrest').classList.remove('hidden');

    r.realmIdx += 1;
    this.applyRealmVisuals(r.realmIdx);

    const chestGroup = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.05, 1.1),
      getMat(0xf4b938, { standard: true, metal: 0.8, rough: 0.22, emissive: 0xb87012, emissiveIntensity: 0.35 })
    );
    box.position.y = 0.55;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 1.0 })
    );
    gem.position.set(0, 1.25, 0);
    chestGroup.add(box, gem);
    chestGroup.position.set(0, 0, b.z);
    this.battleRoot.add(chestGroup);

    r.chest = { x: 0, z: b.z, mesh: chestGroup };
    r.nextBossDist = r.distance + 550;
    this.pushToast('魔尊伏诛 +12★仙玉 · 秘匣降世!', 'gold');
  }

  openDraftModal(eyebrow = '魔尊伏诛 · 天门秘匣开启') {
    document.getElementById('draftEyebrow').textContent = eyebrow;
    this.populateDraftCards();
    this.openModal('modalDraft');
  }

  populateDraftCards() {
    const btnReroll = document.getElementById('btnRerollDraft');
    btnReroll.disabled = this.save.jade < 10;
    btnReroll.textContent = `★10 换一批 (${this.save.jade})`;

    const pool = CATALOG_ITEMS.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    this.activeDraftChoices = pool;
    const wrap = document.getElementById('draftCards');
    wrap.innerHTML = '';

    pool.forEach((it, idx) => {
      const cat = CATEGORIES.find((c) => c.id === it.cat);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.innerHTML = `
        <img src="${this.thumbs[it.id] || './assets/emblem.jpg'}" alt="${it.name}" />
        <div class="draft-body">
          <div class="draft-head-line">
            <div class="draft-title">${it.name}</div>
            <span class="draft-tag">${cat ? cat.badge : '突破'}</span>
          </div>
          <div class="draft-desc">${it.desc}</div>
          <div class="draft-key-hint"><span class="key-copy">按 ${idx + 1} 或</span>点击选择</div>
        </div>
      `;
      card.addEventListener('click', () => {
        this.sound.playGateClaim(true);
        this.acquireItem(it.id);
        this.closeModal();
      });
      wrap.appendChild(card);
    });
  }

  hurtCommander(rawDmg, reason = '妖阵重创') {
    const r = this.run;
    if (r.invulnTimer > 0) return;

    r.invulnTimer = 0.85;
    r.hurtBlinkTimer = 0.55;
    r.combo = 0;
    this.triggerShake(0.32, 0.35);

    if (r.armor > 0) {
      r.armor -= 1;
      this.sound.playHit(true);
      this.addFloatText(r.x, 2.2, this.playerZ, '灵甲抵御!', '#3ef0e0', 20, true);
      this.pushToast('护体灵甲抵消致命伤', 'buff');
      this.spawnRingBurst(r.x, 1.0, this.playerZ, 0x3ef0e0, 3.2);
      if (r.novaOnHit) {
        this.spawnRingBurst(r.x, 1.0, this.playerZ, 0xff7b36, 5.5);
        for (let i = r.enemies.length - 1; i >= 0; i--) {
          if (r.enemies[i].z > -10) this.damageEnemy(r.enemies[i], 95 * this.getEffectivePower(), true);
        }
      }
      return;
    }

    const dmg = Math.max(4, Math.round(rawDmg * (1 - r.dmgReduce)));
    r.hp = Math.max(0, r.hp - dmg);
    r.damageTaken += dmg;
    r.lastDamageSource = reason;
    this.sound.playGateClaim(false);
    this.addFloatText(r.x, 2.2, this.playerZ, `-${dmg}`, '#ff4d60', 22, true);
    this.pushToast(`${reason} -${dmg}`, 'danger');

    if (r.hp <= 0) {
      this.finishRun(reason);
    }
  }

  awardJade(n) {
    if (n <= 0) return;
    this.run.jadeEarned += n;
    this.save.jade += n;
    this.save.totalJade += n;
    persistSave(this.save);
  }

  getComboMultiplier(combo) {
    if (combo >= 60) return 2.25;
    if (combo >= 40) return 2.0;
    if (combo >= 25) return 1.75;
    if (combo >= 15) return 1.5;
    if (combo >= 6) return 1.25;
    return 1.0;
  }

  // ==========================================================================
  // SETTLEMENT & POSTER
  // ==========================================================================
  computeBuildTag(r) {
    const mainIt = ITEM_BY_ID[r.mainWeaponId] || CATALOG_ITEMS[0];
    const parts = [mainIt.short || mainIt.name];
    const extra = r.collectedIds
      .map((id) => ITEM_BY_ID[id])
      .filter((it) => it && it.id !== mainIt.id);
    const beast = extra.find((it) => it.cat === 'beast');
    const secMain = extra.find((it) => it.cat === 'main');
    const art = extra.find((it) => it.cat === 'artifact' || it.cat === 'armor' || it.cat === 'rune');
    if (secMain) parts.push(secMain.short || secMain.name);
    else if (beast) parts.push(beast.short || beast.name);
    else if (art) parts.push(art.short || art.name);
    else parts.push(this.getArrayTierObj(r.swordCount).name.replace(/^\d阶\s*/, ''));
    return parts.slice(0, 2).join(' × ');
  }

  finishRun(reasonTitle = '御剑结算') {
    const r = this.run;
    if (!r || !r.active) return;
    r.active = false;
    this.sound.stopBgm();

    const isNewBest = r.score > this.save.bestScore;
    this.save.runsPlayed += 1;
    this.save.bestScore = Math.max(this.save.bestScore, r.score);
    this.save.bestDist = Math.max(this.save.bestDist, Math.floor(r.distance));
    this.save.totalKills += r.kills;
    this.save.totalBosses += r.bossKills;

    const mainIt = ITEM_BY_ID[r.mainWeaponId] || CATALOG_ITEMS[0];
    const tier = this.getArrayTierObj(r.swordCount);
    const buildTag = this.computeBuildTag(r);

    const now = new Date();
    const dateStr = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.save.history.unshift({
      name: this.save.nickname || '本机剑主',
      score: r.score,
      dist: Math.floor(r.distance),
      bosses: r.bossKills,
      swords: r.swordCount,
      buildTag,
      date: dateStr,
    });
    this.save.history = this.save.history.slice(0, 12);
    persistSave(this.save);

    document.getElementById('overEyebrow').textContent = `无尽天门 / ${Math.floor(r.distance)} m`;
    document.getElementById('overBuildLabel').textContent = `${mainIt.name} · ${tier.name}`;
    document.getElementById('overScoreVal').textContent = r.score.toLocaleString();
    document.getElementById('overNewBestTag').classList.toggle('hidden', !isNewBest);
    document.getElementById('overMetaLine').textContent =
      `${fmtDuration(r.elapsedSec)} · 推进 ${Math.floor(r.distance)} m · 共承受 ${r.damageTaken} 伤害`;
    document.getElementById('overWeaponImg').src = this.thumbs[mainIt.id] || './assets/emblem.jpg';
    document.getElementById('overTotalJade').textContent = `${this.save.jade} 仙玉`;
    document.getElementById('overJadeGain').textContent = `本局获得 +${r.jadeEarned} 仙玉`;
    document.getElementById('overCauseLine').textContent =
      `${reasonTitle} · 历史最高 ${this.save.bestScore.toLocaleString()} 分，伏诛魔尊 ×${this.save.totalBosses}`;

    const tiles = [
      ['伏诛魔尊', `${r.bossKills}`],
      ['斩灭妖物', `${r.kills}`],
      ['最高连斩', `${r.maxCombo}`],
      ['极限御剑', `${r.extremeDodges}`],
      ['周天飞剑', `${r.swordCount} 柄`],
      ['本局仙玉', `★ ${r.jadeEarned}`],
    ];
    document.getElementById('overStatsGrid').innerHTML = tiles
      .map(([k, v]) => `<div class="stat-tile"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');

    document.getElementById('overLoadoutRow').innerHTML = r.collectedIds
      .slice(0, 8)
      .map((id) => {
        const it = ITEM_BY_ID[id];
        return it ? `<span class="fusion-chip">${it.name}</span>` : '';
      })
      .join('');

    // Prepare Live Competitive Rank Bar & Play-First Claim-Later Box
    const rankBar = document.getElementById('overRankBar');
    const rankText = document.getElementById('overRankText');
    const rankDelta = document.getElementById('overRankDelta');
    const claimRow = document.getElementById('overClaimRow');
    rankBar.className = 'over-rank-bar chamfer-xs';
    rankDelta.classList.add('hidden');
    const needClaim = !this.save.nickname && r.score > 0;
    claimRow.classList.toggle('hidden', !needClaim);
    if (needClaim) {
      document.getElementById('overClaimInput').value = '';
    }
    rankText.textContent = this.lb.apiBase ? '正在核验并同步至全服天门榜...' : '本局战绩已计入本机天门剑榜';

    this.openModal('modalOver');

    // Async submit verified run to live global leaderboard
    this.lb.recordCheckpoint(r.distance, r.score, r.bossKills);
    this.lb
      .submitRun({
        nickname: this.save.nickname,
        score: r.score,
        dist: Math.floor(r.distance),
        bosses: r.bossKills,
        kills: r.kills,
        maxCombo: r.maxCombo,
        extremeDodges: r.extremeDodges,
        swords: r.swordCount,
        buildTag,
        weaponId: mainIt.id,
        durationSec: Math.max(1, Math.floor(r.elapsedSec)),
      })
      .then((res) => {
        if (!res) return;
        if (res.ok && res.verified) {
          if (res.claimed && res.allRank) {
            const gapMsg = res.nextTarget
              ? ` · 距「${res.nextTarget.name}」仅差 ${res.nextTarget.gap.toLocaleString()} 分`
              : ' · 已登顶全服第一！';
            rankText.textContent = `全服总榜 第 ${res.allRank} 名${gapMsg}`;
            if (res.rankDelta > 0) {
              rankDelta.textContent = `↑ 上升 ${res.rankDelta} 名`;
              rankDelta.classList.remove('hidden');
            } else if (res.weekRank) {
              rankDelta.textContent = `本周第 ${res.weekRank} 名`;
              rankDelta.classList.remove('hidden');
            }
          } else {
            rankText.textContent = '战绩已通过全服核验！在下方输入道号即可公开登榜';
            claimRow.classList.remove('hidden');
          }
        } else if (res.queued) {
          rankBar.classList.add('retry');
          rankText.textContent = '网络繁忙，本局战绩已暂存本机（30天内重开自动补传核验）';
        } else if (res.verified === false) {
          rankBar.classList.add('retry');
          rankText.textContent = `本局未入全服榜：${res.reason || '核验未通过'}（已存本机）`;
        } else {
          // Local/offline single-file preview mode: display local merged rank
          const localView = this.lb.getBoardView('all', this.save);
          if (localView.me && localView.me.rank) {
            const gapMsg = localView.me.nextTarget
              ? ` · 距上一名仅差 ${localView.me.nextTarget.gap.toLocaleString()} 分`
              : ' · 登顶本机榜首！';
            rankText.textContent = `剑榜排位 第 ${localView.me.rank} 名${gapMsg}`;
          }
        }
        this.renderEntryLeaderboard();
      });
  }

  async openPosterModal() {
    const r = this.run;
    if (!r) return;
    const tier = this.getArrayTierObj(r.swordCount);
    const url = await generateBattlePoster({
      coverImgEl: document.getElementById('coverImg'),
      emblemImgEl: document.querySelector('.creator-avatar'),
      thumbs: this.thumbs,
      nickname: this.save.nickname || '九霄剑主',
      score: r.score,
      distance: r.distance,
      kills: r.kills,
      bossKills: r.bossKills,
      maxCombo: r.maxCombo,
      extremeDodges: r.extremeDodges,
      jadeEarned: r.jadeEarned,
      swordCount: r.swordCount,
      tierName: tier.name,
      equippedIds: r.collectedIds,
    });
    this.posterOriginModal = 'modalOver';
    this.lastPosterDataUrl = url;
    this.lastPosterFilename = `剑阵天门_战报_${r.score}.png`;
    this.lastShareCopyText = `我在《剑阵天门 · SWORDFRONT》御使 ${r.swordCount} 柄飞剑推进 ${Math.floor(r.distance)}m，斩获 ${r.score.toLocaleString()} 分！(@RainG999)`;
    document.getElementById('posterModalEyebrow').textContent = '1080 × 1440 高清战报 · @RainG999';
    document.getElementById('posterModalTitle').textContent = '本局战绩海报';
    document.getElementById('posterPreviewImg').src = url;
    this.openModal('modalPoster');
  }

  // ==========================================================================
  // FRAME UPDATE SIMULATION (60 FPS)
  // ==========================================================================
  startLoop() {
    if (this.animating) return;
    this.animating = true;
    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.nextFrame);
  }

  loop(now) {
    const frameMs = Math.max(1, Math.min(80, now - this.lastFrameTime));
    const rawDt = Math.min(0.05, frameMs / 1000);
    this.lastFrameTime = now;

    if (this.turntable && this.turntable.active) {
      this.turntable.update(rawDt);
    }

    if (this.screen === 'match' && this.run) {
      if (!this.paused && !this._perfFreeze) {
        this._pausedRendered = false;
        // Rolling Adaptive FPS Guard: automatically trims particle density & DPR if mobile frame times dip
        this.avgFrameMs = this.avgFrameMs * 0.92 + frameMs * 0.08;
        if (this.avgFrameMs > 27) {
          this.slowFrameAccum += rawDt;
          if (this.slowFrameAccum > 1.5) {
            this.slowFrameAccum = 0;
            this.perfScale = Math.max(0.42, this.perfScale - 0.2);
            if (this.dprScale > 0.76) {
              this.dprScale = Math.max(0.75, this.dprScale - 0.12);
              this.handleResize();
            }
          }
        } else {
          this.slowFrameAccum = Math.max(0, this.slowFrameAccum - rawDt * 0.5);
        }

        const timeScale = this.run.slowMoTimer > 0 ? 0.42 : 1.0;
        if (this.run.slowMoTimer > 0) this.run.slowMoTimer -= rawDt;
        this.stepBattle(rawDt * timeScale, rawDt, now * 0.001);
        this.renderer.render(this.scene, this.camera);
        this._perfSampleAccum = (this._perfSampleAccum || 0) + rawDt;
        if (this._perfSampleAccum >= 0.4) {
          this._perfSampleAccum = 0;
          const info = this.renderer.info;
          const pf = {
            fps: Math.round(1000 / Math.max(1, this.avgFrameMs)),
            calls: info.render.calls,
            tris: info.render.triangles,
            geos: info.memory.geometries,
            enemies: this.run.enemies.length,
            projs: this.run.projectiles.length,
            swords: this.run.swordCount,
          };
          window.__sfPerf = pf;
          if (this.showPerfOverlay) {
            if (!this._perfEl) {
              const el = document.createElement('div');
              el.id = 'perfHud';
              el.style.cssText = 'position:fixed;left:8px;top:94px;z-index:99;padding:3px 7px;background:rgba(6,14,26,0.82);color:#3ef0e0;font:700 11px monospace;cursor:pointer;border:1px solid rgba(62,240,224,0.35);';
              el.addEventListener('click', () => {
                this._perfFreeze = !this._perfFreeze;
                this._pausedRendered = false;
              });
              document.body.appendChild(el);
              this._perfEl = el;
            }
            this._perfEl.textContent = `FPS:${pf.fps} DC:${pf.calls} Tris:${Math.round(pf.tris / 1000)}k Geo:${pf.geos} E:${pf.enemies} P:${pf.projs} S:${pf.swords}`;
          }
        }
        this.renderInkOverlay();
      } else if (!this._pausedRendered) {
        this._pausedRendered = true;
        this.renderer.render(this.scene, this.camera);
        this.renderInkOverlay();
      }
    }

    // The entry screen uses CSS animation only.
    this.animating = this.screen === 'match' || !!this.turntable?.active;
    if (this.animating) requestAnimationFrame(this.nextFrame);
  }

  stepBattle(dt, realDt, elapsedSec) {
    const r = this.run;
    r.elapsedSec += realDt;
    const pz = this.playerZ;

    // 1. Snappy Spring Steering & True Directional Character Turning!
    const keyDir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (keyDir !== 0) {
      const moveSpd = 15.2 * r.moveSpeedMult * this.save.settings.sens;
      this.targetX = Math.max(-5.25, Math.min(5.25, this.targetX + keyDir * moveSpd * realDt));
    }

    const prevX = r.x;
    r.x += (this.targetX - r.x) * Math.min(1, realDt * 22 * r.moveSpeedMult);
    r.vx = (r.x - prevX) / Math.max(0.001, realDt);

    const bobY = Math.sin(elapsedSec * 5.2) * 0.06;
    this.commander.position.set(r.x, bobY, pz);

    // Properly Lean (Roll) AND Turn (Yaw) INTO the Direction of Travel!
    const bank = THREE.MathUtils.clamp(-r.vx * 0.026, -0.36, 0.36);
    this.commander.rotation.z = bank;
    this.commander.rotation.y = bank * 0.72;
    if (r.hurtBlinkTimer > 0) r.hurtBlinkTimer -= realDt;
    this.commander.visible = !(r.hurtBlinkTimer > 0) || Math.floor(elapsedSec * 22) % 2 === 0;

    // Expressive Head Look-Ahead & Sword-Command Arm Gestures
    const cu = this.commander.userData;
    const aimYaw = -(r.lastAimAngle || 0);
    if (cu.head) cu.head.rotation.y = bank * 0.45 + aimYaw * 0.55;
    if (cu.bodyRig) cu.bodyRig.rotation.y = 0.14 + aimYaw * 0.35; // Athletic Xianxia sword-surfing stance!
    if (cu.armR && cu.armL) {
      const castBeat = Math.sin(elapsedSec * 15) * 0.16;
      cu.armR.rotation.x = -0.58 + castBeat;
      cu.armL.rotation.x = 0.16 - castBeat * 0.6;
      cu.armL.rotation.z = 0.38 - bank * 0.55;
      cu.armR.rotation.z = -0.38 - bank * 0.55;
    }
    cu.haloGroup.rotation.z = elapsedSec * 1.15;

    // Update Continuous Silky Crimson Scarf Ribbon & Twin Cyan Sword Slipstream Wakes!
    this.scarfRibbon.update(r.x + bank * 0.2, 1.38 + bobY, pz + 0.36, r.speed, elapsedSec, realDt);
    this.wakeLeft.update(r.x - 0.34, 0.28 + bobY, pz + 0.42, r.speed, elapsedSec, realDt);
    this.wakeRight.update(r.x + 0.34, 0.28 + bobY, pz + 0.42, r.speed, elapsedSec, realDt);

    // 2. 36 Orbiting Flying Swords — Single-Draw-Call InstancedMesh Lotus-Wing Halo (万剑莲花翅阵)!
    const swCount = Math.min(36, r.swordCount);
    const bladeScale = swCount > 24 ? 0.62 : swCount > 12 ? 0.68 : 0.74;
    const sDum = this._dummyObj;
    const swYaw = aimYaw * 0.78 + bank * 0.45;
    for (let i = 0; i < swCount; i++) {
      let ox = 0;
      let oy = 1.1;
      let oz = pz;
      let cantZ = 0;
      const thrust = Math.max(0, Math.sin(elapsedSec * 15 - i * 0.55)) * 0.34;
      if (i < 12) {
        const side = i % 2 === 0 ? -1 : 1;
        const rank = Math.floor(i / 2) + 1;
        ox = side * (0.82 + rank * 0.3);
        oy = 0.78 + rank * 0.15 + Math.sin(elapsedSec * 5 + i) * 0.05;
        oz = pz + 0.26 + rank * 0.15 - thrust * 0.85;
        cantZ = -side * (0.1 + rank * 0.04);
      } else if (i < 24) {
        const j = i - 12;
        const side = j % 2 === 0 ? -1 : 1;
        const rank = Math.floor(j / 2) + 1;
        ox = side * (1.22 + rank * 0.31);
        oy = 1.46 + rank * 0.16 + Math.cos(elapsedSec * 4.5 + i) * 0.06;
        oz = pz + 0.62 + rank * 0.13 - thrust * 0.72;
        cantZ = -side * (0.18 + rank * 0.05);
      } else {
        const j = i - 24;
        const total = Math.max(1, swCount - 24);
        const ang = elapsedSec * 1.45 + (j / total) * Math.PI * 2;
        ox = Math.cos(ang) * 1.48;
        oy = 2.08 + Math.sin(ang) * 0.72;
        oz = pz + 0.94 - thrust * 0.55;
        cantZ = -Math.cos(ang) * 0.32;
      }
      sDum.position.set(r.x + ox, oy, oz);
      sDum.rotation.set(0, swYaw, bank * 0.65 + cantZ);
      sDum.scale.setScalar(bladeScale);
      sDum.updateMatrix();
      this.flyingSwordInst.setMatrixAt(i, sDum.matrix);
    }
    this.flyingSwordInst.count = swCount;
    this.flyingSwordInst.instanceMatrix.needsUpdate = true;

    // Animate Retainers & Tangent-Steering Spirit Beasts (Never Sliding Sideways!)
    if (r.retainerMeshes) {
      r.retainerMeshes.forEach((m, idx) => {
        const [ox, oy, oz] = m.userData.offset;
        m.position.set(r.x + ox, oy + Math.sin(elapsedSec * 5.5 + idx) * 0.08, oz);
        m.rotation.y = Math.PI + bank * 0.5 + aimYaw * 0.45;
        m.rotation.z = bank * 0.65;
        if (m.userData.swordArm) {
          m.userData.swordArm.position.z = 0.15 + Math.max(0, Math.sin(elapsedSec * 11 + idx * 1.5)) * 0.24;
        }
      });
    }
    if (r.artifactMesh) {
      r.artifactMesh.position.set(r.x - 0.95, 2.2 + Math.sin(elapsedSec * 4.2) * 0.12, pz + 0.15);
      r.artifactMesh.rotation.y = elapsedSec * 1.6;
    }
    if (r.beastMesh) {
      const bx = r.x + Math.cos(elapsedSec * 1.65) * 1.75;
      const by = 3.05 + Math.sin(elapsedSec * 3.3) * 0.18;
      const bz = pz - 0.5 + Math.sin(elapsedSec * 1.65) * 0.95;
      const dx = bx - r.beastPrevPos.x;
      const dz = bz - r.beastPrevPos.z;
      if (Math.hypot(dx, dz) > 0.002) {
        const targetYaw = Math.atan2(dx, dz);
        r.beastMesh.rotation.y = targetYaw;
        r.beastMesh.rotation.z = THREE.MathUtils.clamp(-dx * 4.5, -0.42, 0.42);
      }
      r.beastMesh.position.set(bx, by, bz);
      r.beastPrevPos.set(bx, by, bz);

      const bu = r.beastMesh.userData;
      if (bu.wingL && bu.wingR) {
        const flap = Math.sin(elapsedSec * 9.5) * 0.48;
        bu.wingL.rotation.z = flap;
        bu.wingR.rotation.z = -flap;
      }
      if (bu.dragonSegs) {
        bu.dragonSegs.forEach((seg, idx) => {
          seg.position.x = Math.sin(elapsedSec * 6.5 - idx * 0.85) * 0.2;
          seg.position.y = Math.cos(elapsedSec * 5.2 - idx * 0.7) * 0.09;
        });
      }
    }

    // 3. Scroll Sky-Bridge, Flanking Palaces, Cloud Sea, Spirit Motes & Hazard Chevrons
    const advance = (r.boss ? r.speed * 0.35 : r.speed) * dt;
    r.distance += advance * 0.82;
    r.score += Math.round(advance * 2.2);

    const totalBridgeSpan = this.env.segLen * this.env.segCount;
    for (const seg of this.env.segments) {
      seg.position.z += advance;
      if (seg.position.z > 35) seg.position.z -= totalBridgeSpan;
    }
    for (const puff of this.env.clouds) {
      puff.position.z += advance * 0.36;
      if (puff.position.z > 28) puff.position.z -= 198;
    }
    for (const isl of this.env.islands) {
      isl.position.z += advance;
      if (isl.position.z > 30) isl.position.z -= 224;
    }
    if (this.env.farPeaks) {
      for (const pk of this.env.farPeaks) {
        pk.position.z += advance * 0.44;
        if (pk.position.z > 36) pk.position.z -= 224;
      }
    }
    if (this.env.motes) {
      const posAttr = this.env.motes.geometry.attributes.position;
      const arr = posAttr.array;
      const moteAdv = advance * 0.72;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        arr[i3 + 2] += moteAdv;
        arr[i3 + 1] += Math.sin(elapsedSec * 1.8 + i) * dt * 0.35;
        if (arr[i3 + 2] > 14) {
          arr[i3 + 2] -= 96;
          arr[i3 + 1] = 0.8 + (i % 9) * 1.02;
        }
      }
      posAttr.needsUpdate = true;
    }
    if (this.env.cloudSeaTex) {
      this.env.cloudSeaTex.offset.y -= advance * 0.01;
    }
    if (this.env.waterfallTex) {
      this.env.waterfallTex.offset.y += realDt * 0.92;
    }
    this.redZoneTex.offset.y += realDt * 2.6;
    this.safeLeftTex.offset.y += realDt * 1.4;
    this.safeRightTex.offset.y += realDt * 1.4;

    // 4. Timers, Homing Sword Storm & Passive Systems
    r.ultCharge = Math.min(100, r.ultCharge + dt * 4.6 * r.ultChargeRate);
    if (r.invulnTimer > 0) r.invulnTimer -= dt;
    if (r.overclockTimer > 0) r.overclockTimer -= dt;
    if (r.combo > 0) {
      r.comboTimer -= dt;
      if (r.comboTimer <= 0) r.combo = 0;
    }
    if (r.trailHp > r.hp) r.trailHp = Math.max(r.hp, r.trailHp - dt * 38);
    else r.trailHp = r.hp;

    // Homing Sword Storm Barrage!
    if (r.stormTimer > 0) {
      r.stormTimer -= dt;
      r.stormFireTimer -= dt;
      if (r.stormFireTimer <= 0) {
        r.stormFireTimer = 0.16;
        for (const s of [-1, 1]) {
          this.spawnProjectile({
            x: r.x + s * 1.35,
            z: pz - 0.3,
            vx: s * 10.5,
            vz: -36,
            dmg: 24 * this.getEffectivePower(),
            color: 0xffd24a,
            pierce: 1,
            homing: true,
          });
        }
      }
    }

    if (r.regenPer6s > 0) {
      r.regenTimer += dt;
      if (r.regenTimer >= 6.5) {
        r.regenTimer = 0;
        r.hp = Math.min(r.maxHp, r.hp + r.regenPer6s);
        this.addFloatText(r.x, 2.2, pz, `+${r.regenPer6s}`, '#38e596', 17, true);
      }
    }

    if (r.laneRelief > 0) {
      r.laneReliefTimer += dt;
      if (r.laneReliefTimer >= 8.0) {
        r.laneReliefTimer = 0;
        r.laneLeft = Math.max(0, r.laneLeft - r.laneRelief);
        r.laneRight = Math.max(0, r.laneRight - r.laneRelief);
      }
    }

    if (r.breachLeftTimer > 0) {
      r.breachLeftTimer -= dt;
      if (r.breachLeftTimer <= 0) {
        r.laneLeft = 4;
        this.hurtCommander(20, '左路防线失守');
      }
    }
    if (r.breachRightTimer > 0) {
      r.breachRightTimer -= dt;
      if (r.breachRightTimer <= 0) {
        r.laneRight = 4;
        this.hurtCommander(20, '右路防线失守');
      }
    }

    // 5. Auto-Firing & Companions
    const fireInterval = 0.24 / this.getEffectiveRate();
    r.fireTimer -= dt;
    if (r.fireTimer <= 0) {
      r.fireTimer = fireInterval;
      this.fireSwordVolleys();
    }

    if (r.retainers.length > 0) {
      r.retainerFireTimer -= dt;
      if (r.retainerFireTimer <= 0) {
        r.retainerFireTimer = 0.55;
        r.retainers.slice(0, 4).forEach((retId, idx) => {
          const ox = idx % 2 === 0 ? -1.55 : 1.55;
          this.spawnProjectile({
            x: r.x + ox,
            z: pz - 0.2,
            vx: 0,
            vz: -44,
            dmg: 14 * this.getEffectivePower(),
            color: retId === 'ret_leishi' ? 0xb56dff : 0x5ce1ff,
            shieldBonus: retId === 'ret_leishi' ? 1.5 : 1,
          });
        });
      }
    }

    if (r.artifactId === 'art_hulu' || r.artifactId === 'art_ta') {
      r.artifactTimer += dt;
      const cd = r.artifactId === 'art_hulu' ? 2.2 : 4.5;
      if (r.artifactTimer >= cd) {
        r.artifactTimer = 0;
        const target = r.boss || r.enemies[0];
        if (target) {
          const dmg = (r.artifactId === 'art_hulu' ? 52 : 75) * this.getEffectivePower();
          this.spawnRingBurst(target.x, 1.2, target.z, 0xffd24a, r.artifactId === 'art_ta' ? 3.4 : 1.6);
          if (r.boss && target === r.boss) this.damageBoss(dmg, 1.3, true);
          else if (r.artifactId === 'art_ta') {
            for (let i = r.enemies.length - 1; i >= 0; i--) {
              const e = r.enemies[i];
              if (Math.hypot(e.x - target.x, e.z - target.z) < 3.4) {
                e.stunTimer = 0.9;
                this.damageEnemy(e, dmg, true);
              }
            }
          } else {
            this.damageEnemy(target, dmg, true);
          }
        }
      }
    }

    if (r.beastId === 'bst_qingluan') {
      r.beastTimer += dt;
      if (r.beastTimer >= 2.4) {
        r.beastTimer = 0;
        for (let k = -1; k <= 1; k++) {
          this.spawnProjectile({
            x: r.x + k * 1.4,
            z: pz - 0.6,
            vx: k * 2,
            vz: -46,
            dmg: 22 * this.getEffectivePower(),
            color: 0x3ef0e0,
            pierce: 1,
            homing: true,
          });
        }
      }
    }

    // 6. Director Spawning (Waves, Gates, Breakable Treasure Pedestals, 200m/400m Milestones, Bosses!)
    if (r.distance >= r.nextCheckpointDist) {
      r.nextCheckpointDist += 150;
      this.lb.recordCheckpoint(r.distance, r.score, r.bossKills);
    }
    if (!r.boss && !r.chest) {
      if (r.distance >= r.nextMilestoneDist && r.nextMilestoneDist < r.nextBossDist - 40) {
        const ms = r.nextMilestoneDist;
        r.nextMilestoneDist += 200;
        this.sound.playOverclock();
        this.openDraftModal(`推进 ${ms}m · 剑道奇遇突破`);
        return;
      }
      if (r.distance >= r.nextBossDist) {
        this.spawnBoss();
      } else {
        if (r.distance >= r.nextWaveDist) {
          this.spawnEnemyWave();
          r.nextWaveDist = r.distance + Math.max(12.5, 20.5 - r.distance * 0.0055);
        }
        if (r.distance >= r.nextGateDist) {
          this.spawnGatePair();
          r.nextGateDist = r.distance + 58;
        }
        if (r.distance >= r.nextPedestalDist) {
          this.spawnBreakablePedestal();
          r.nextPedestalDist = r.distance + 58;
        }
        if (r.distance >= r.nextHazardDist) {
          if (r.distance > 350 && Math.random() < 0.3) {
            const lanes = [-3.45, 0, 3.45];
            const safeIdx = Math.floor(Math.random() * 3);
            const safeX = lanes[safeIdx];
            let renderedSafe = false;
            lanes.forEach((lx, idx) => {
              if (idx !== safeIdx) {
                this.spawnRedZoneHazard(lx, safeX, !renderedSafe);
                renderedSafe = true;
              }
            });
          } else {
            this.spawnRedZoneHazard();
          }
          r.nextHazardDist = r.distance + Math.max(30, 52 - r.distance * 0.012);
        }
      }
    }

    // 7. Update Projectiles (Deferred Splits + O(N) In-Place Compaction -> ZERO Frozen Bullets!)
    const maxTravel = this.getEffectiveRange() * 2.45;
    const pendingSplits = [];
    for (let i = 0; i < r.projectiles.length; i++) {
      const p = r.projectiles[i];

      if (p.homing) {
        const target = r.boss || r.enemies[0];
        if (target) {
          const desiredVx = THREE.MathUtils.clamp((target.x - p.x) * 8.5, -24, 24);
          p.vx += (desiredVx - p.vx) * Math.min(1, dt * 9);
          p.rotY = Math.atan2(-p.vx, -p.vz);
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.pattern === 'wheel') p.rotY += dt * 14;

      let removeProj = Math.abs(p.startZ - p.z) > maxTravel || Math.abs(p.x) > 7.5;

      // Shoot Math Gates
      if (!removeProj) {
        for (let gi = 0; gi < r.gates.length; gi++) {
          const g = r.gates[gi];
          if (g.claimed || g.spec.kind !== 'math') continue;
          if (Math.abs(p.z - g.z) < 0.85 && Math.abs(p.x - g.x) < g.width * 0.46) {
            g.spec.hitProgress += 1;
            if (g.spec.hitProgress >= g.spec.hitsNeeded) {
              g.spec.hitProgress = 0;
              const wasNeg = g.spec.val < 0;
              g.spec.val += 1;
              if (g.spec.val === 0) g.spec.val = 1;
              const flipped = wasNeg && g.spec.val > 0;
              if (flipped) {
                g.spec.headerText = '凶煞逆转';
                this.addFloatText(g.x, 2.8, g.z, '逆转吉门!', '#3ef0e0', 22, true);
              }
              g.spec.titleText =
                g.spec.stat === 'swords'
                  ? `${g.spec.val > 0 ? `+${g.spec.val}` : g.spec.val}`
                  : `+${g.spec.val}%`;
              updateSpiritGateVisual(g.mesh, g.spec);
              this.sound.playGateTick(flipped);
            } else {
              updateSpiritGateVisual(g.mesh, g.spec);
            }
            removeProj = true;
            break;
          }
        }
      }

      // Shoot Breakable Treasure Pedestals (破阵灵匣!)
      if (!removeProj) {
        for (let k = r.pedestals.length - 1; k >= 0; k--) {
          const ped = r.pedestals[k];
          if (ped && Math.abs(p.z - ped.z) < 1.05 && Math.abs(p.x - ped.x) < 1.1) {
            this.damagePedestal(ped, p.dmg);
            removeProj = true;
            break;
          }
        }
      }

      // Boss Collision
      if (!removeProj && r.boss) {
        const b = r.boss;
        if (Math.abs(p.z - b.z) < 2.6 && Math.abs(p.x - b.x) < 3.4) {
          const coreNode = b.mesh.userData.shieldCoreNodes[b.activeCoreIdx];
          const activeCoreX = b.x + (coreNode ? coreNode.localX : 0);
          const aligned = Math.abs(p.x - activeCoreX) < 1.35;
          this.damageBoss(p.dmg, p.shieldBonus || 1, aligned);
          removeProj = true;
        }
      }

      // Enemy Collisions + Chain Lightning + Deferred Split Shots!
      if (!removeProj) {
        for (let j = r.enemies.length - 1; j >= 0; j--) {
          const e = r.enemies[j];
          if (!e || p.hitSet.has(e)) continue;
          const hitDist = e.radius + p.radius;
          if (Math.abs(p.z - e.z) < hitDist && Math.abs(p.x - e.x) < hitDist) {
            p.hitSet.add(e);
            const ex = e.x;
            const ez = e.z;
            this.damageEnemy(e, p.dmg, p.splash > 0);

            if (p.splash > 0) {
              this.spawnRingBurst(ex, 0.8, ez, 0xff6438, p.splash);
              for (let k = r.enemies.length - 1; k >= 0; k--) {
                const other = r.enemies[k];
                if (other && other !== e && Math.hypot(other.x - ex, other.z - ez) <= p.splash) {
                  this.damageEnemy(other, p.dmg * 0.65, false);
                }
              }
            }

            if (p.chain > 0) {
              let bounced = 0;
              for (let k = r.enemies.length - 1; k >= 0 && bounced < p.chain; k--) {
                const other = r.enemies[k];
                if (other && other !== e && Math.hypot(other.x - ex, other.z - ez) < 5.5) {
                  bounced++;
                  this.spawnLightningArc(ex, 1.1, ez, other.x, 1.1, other.z);
                  this.damageEnemy(other, p.dmg * 0.62, true);
                }
              }
            }

            if (!p.isSplit && r.splitCount > 0 && pendingSplits.length < 18) {
              for (const s of [-1, 1]) {
                pendingSplits.push({
                  x: ex,
                  z: ez - 0.4,
                  vx: s * 11,
                  vz: -38,
                  dmg: p.dmg * 0.42,
                  color: 0x3ef0e0,
                  isSplit: true,
                });
              }
            }

            if (p.pierce > 0) p.pierce -= 1;
            else removeProj = true;
            break;
          }
        }
      }

      if (removeProj) p.dead = true;
    }

    // O(N) In-Place Compaction + Safe Deferred Split Enqueue (Zero Index Shifts!)
    let pWrite = 0;
    for (let i = 0; i < r.projectiles.length; i++) {
      if (!r.projectiles[i].dead) r.projectiles[pWrite++] = r.projectiles[i];
    }
    r.projectiles.length = pWrite;
    for (let i = 0; i < pendingSplits.length; i++) {
      this.spawnProjectile(pendingSplits[i]);
    }

    // Pack ALL active projectiles into 3 InstancedMesh buffers (2-3 Draw Calls Total!)
    const pDum = this._dummyObj;
    const pCol = this._tmpColor;
    let bladeCnt = 0;
    let wheelCnt = 0;
    for (let i = 0; i < r.projectiles.length; i++) {
      const p = r.projectiles[i];
      if (p.pattern === 'wheel') {
        if (wheelCnt < 24) {
          pDum.position.set(p.x, 1.05, p.z);
          pDum.rotation.set(0, p.rotY, 0);
          pDum.scale.setScalar(1.0);
          pDum.updateMatrix();
          this.projWheelInst.setMatrixAt(wheelCnt, pDum.matrix);
          pCol.set(p.color);
          this.projWheelInst.setColorAt(wheelCnt, pCol);
          wheelCnt++;
        }
      } else if (bladeCnt < 160) {
        const sc = p.pattern === 'blast' ? 1.45 : p.isSplit ? 0.78 : 1.0;
        pDum.position.set(p.x, 1.05, p.z);
        pDum.rotation.set(0, p.rotY, 0);
        pDum.scale.set(sc * 0.68, sc * 0.68, sc * 0.92);
        pDum.updateMatrix();
        this.projCoreInst.setMatrixAt(bladeCnt, pDum.matrix);
        pDum.scale.set(sc, sc, sc);
        pDum.updateMatrix();
        this.projAuraInst.setMatrixAt(bladeCnt, pDum.matrix);
        pCol.set(p.color);
        this.projAuraInst.setColorAt(bladeCnt, pCol);
        bladeCnt++;
      }
    }
    this.projCoreInst.count = bladeCnt;
    this.projAuraInst.count = bladeCnt;
    this.projWheelInst.count = wheelCnt;
    if (bladeCnt > 0) {
      this.projCoreInst.instanceMatrix.needsUpdate = true;
      this.projAuraInst.instanceMatrix.needsUpdate = true;
      if (this.projAuraInst.instanceColor) this.projAuraInst.instanceColor.needsUpdate = true;
    }
    if (wheelCnt > 0) {
      this.projWheelInst.instanceMatrix.needsUpdate = true;
      if (this.projWheelInst.instanceColor) this.projWheelInst.instanceColor.needsUpdate = true;
    }

    // 8. Update Spirit Gates & Breakable Pedestals
    for (let i = r.gates.length - 1; i >= 0; i--) {
      const g = r.gates[i];
      g.z += r.speed * dt;
      g.mesh.position.z = g.z;
      if (g.mesh.userData.preview3D) g.mesh.userData.preview3D.rotation.y += dt * 1.8;

      if (!g.claimed && Math.abs(g.z - pz) < 1.15 && Math.abs(r.x - g.x) < g.width * 0.5) {
        const chosenPairId = g.pairId;
        this.applyGateEffect(g);
        for (let k = r.gates.length - 1; k >= 0; k--) {
          if (r.gates[k].pairId === chosenPairId) {
            const target = r.gates[k];
            this.spawnBurst(target.x, 1.8, target.z, target === g ? 0x3ef0e0 : 0xffd24a, 6);
            this.removeBattleObj(target.mesh);
            r.gates.splice(k, 1);
          }
        }
        i = Math.min(i, r.gates.length);
        continue;
      }

      if (g.z > pz + 2.2) {
        this.removeBattleObj(g.mesh);
        r.gates.splice(i, 1);
      }
    }

    for (let i = r.pedestals.length - 1; i >= 0; i--) {
      const ped = r.pedestals[i];
      ped.z += r.speed * 0.68 * dt;
      ped.mesh.position.z = ped.z;
      ped.mesh.userData.orbGroup.rotation.y += dt * 2.6;
      ped.mesh.userData.orbGroup.position.y = 1.65 + Math.sin(elapsedSec * 5 + i) * 0.14;
      if (ped.flashTimer > 0) {
        ped.flashTimer -= realDt;
        if (ped.flashTimer <= 0) setEnemyFlash(ped.mesh, false);
      }
      if (ped.z > pz + 2.5) {
        this.removeBattleObj(ped.mesh);
        r.pedestals.splice(i, 1);
      }
    }

    // 9. Update Articulated Enemies (Dynamic Chase Facing + Stride + Saber/Axe Chopping!)
    for (let i = r.enemies.length - 1; i >= 0; i--) {
      const e = r.enemies[i];
      if (e.flashTimer > 0) {
        e.flashTimer -= realDt;
        if (e.flashTimer <= 0) setEnemyFlash(e.mesh, false);
      }
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.hp -= 16 * r.burnMult * this.getEffectivePower() * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
      } else {
        const slowFactor = e.slowTimer > 0 ? 1 - r.slowPct : 1;
        e.z += e.speed * slowFactor * dt;
      }
      // Soft collision avoidance so demons walk cleanly around Breakable Treasure Pedestals!
      for (let pIdx = 0; pIdx < r.pedestals.length; pIdx++) {
        const ped = r.pedestals[pIdx];
        const dzp = e.z - ped.z;
        const dxp = e.x - ped.x;
        if (Math.abs(dzp) < 1.55 && Math.abs(dxp) < 1.48) {
          const pushDir = dxp >= 0 ? 1 : -1;
          e.x = THREE.MathUtils.clamp(e.x + pushDir * 4.6 * dt, -5.55, 5.55);
        }
      }
      e.mesh.position.x = e.x;
      e.mesh.position.z = e.z;

      // Turn dynamically toward Commander as demons close in!
      const distZ = pz - e.z;
      if (distZ > 1.0 && distZ < 24) {
        const chaseYaw = THREE.MathUtils.clamp(Math.atan2(r.x - e.x, distZ) * 0.55, -0.42, 0.42);
        e.mesh.rotation.y += (chaseYaw - e.mesh.rotation.y) * Math.min(1, dt * 6);
      }

      const eu = e.mesh.userData;
      const strideRate = e.kind === 'heavy' ? 8.5 : 13.5;
      const stride = Math.sin(elapsedSec * strideRate + i * 1.3);

      e.hitPitch = (e.hitPitch || 0) * Math.max(0, 1 - realDt * 12);
      const baseLean = (e.kind === 'soldier' || e.kind === 'heavy') ? 0.12 : 0;
      e.mesh.rotation.x = baseLean + e.hitPitch;

      if (e.kind === 'crawler' && eu.spiderTripA) {
        e.mesh.position.y = Math.abs(Math.sin(elapsedSec * 18 + i)) * 0.06;
        e.mesh.rotation.z = Math.sin(elapsedSec * 14 + i) * 0.07;
        const scutt = Math.sin(elapsedSec * 22 + i * 1.7);
        eu.spiderTripA.rotation.x = scutt * 0.24;
        eu.spiderTripA.position.y = Math.abs(scutt) * 0.06;
      } else if (e.kind === 'jadeCarrier') {
        e.mesh.position.y = Math.abs(Math.sin(elapsedSec * 9 + i)) * 0.15;
        e.mesh.rotation.z = Math.sin(elapsedSec * 9 + i) * 0.12;
        if (eu.haloSpin) eu.haloSpin.rotation.y += dt * 3.4;
      } else {
        e.mesh.position.y = Math.abs(stride) * (e.kind === 'heavy' ? 0.14 : 0.11);
        e.mesh.rotation.z = stride * 0.085;
        if (eu.armR) {
          const chop = Math.sin(elapsedSec * (e.kind === 'heavy' ? 6.5 : 10.5) + i);
          eu.armR.rotation.x = -0.35 + chop * 0.56;
        }
      }

      if (Math.abs(e.z - pz) < e.radius + 0.42 && Math.abs(e.x - r.x) < e.radius + 0.42) {
        this.hurtCommander(e.kind === 'heavy' ? 28 : 17, e.kind === 'heavy' ? '重甲魔将冲撞' : '魔卒近身突袭');
        this.battleRoot.remove(e.mesh);
        releaseEnemy3D(e.kind, e.mesh);
        r.enemies.splice(i, 1);
        continue;
      }

      if (e.z > pz + 5.8) {
        if (e.x < 0) {
          r.laneLeft = Math.min(10, r.laneLeft + 1);
          if (r.laneLeft >= 10 && r.breachLeftTimer <= 0) {
            r.breachLeftTimer = 4.5;
            r.breachKillsNeededL = 3;
            this.pushToast('左路失守预警 · 速斩3妖!', 'danger');
          }
        } else {
          r.laneRight = Math.min(10, r.laneRight + 1);
          if (r.laneRight >= 10 && r.breachRightTimer <= 0) {
            r.breachRightTimer = 4.5;
            r.breachKillsNeededR = 3;
            this.pushToast('右路失守预警 · 速斩3妖!', 'danger');
          }
        }
        this.battleRoot.remove(e.mesh);
        releaseEnemy3D(e.kind, e.mesh);
        r.enemies.splice(i, 1);
      }
    }

    // Pack ALL Ground Blob Shadows (Commander + Enemies + Boss) into 1 Single Draw Call!
    if (this.shadowInst) {
      const shDum = this._dummyObj;
      let shCnt = 0;
      shDum.position.set(r.x, 0.035, pz);
      shDum.rotation.set(0, 0, 0);
      shDum.scale.setScalar(1.05);
      shDum.updateMatrix();
      this.shadowInst.setMatrixAt(shCnt++, shDum.matrix);

      for (let i = 0; i < r.enemies.length && shCnt < 35; i++) {
        const e = r.enemies[i];
        const sc = e.kind === 'heavy' ? 1.15 : e.kind === 'jadeCarrier' ? 0.85 : 0.72;
        shDum.position.set(e.x, 0.032, e.z);
        shDum.scale.setScalar(sc);
        shDum.updateMatrix();
        this.shadowInst.setMatrixAt(shCnt++, shDum.matrix);
      }
      if (r.boss && shCnt < 36) {
        shDum.position.set(r.boss.x, 0.032, r.boss.z);
        shDum.scale.setScalar(2.6);
        shDum.updateMatrix();
        this.shadowInst.setMatrixAt(shCnt++, shDum.matrix);
      }
      this.shadowInst.count = shCnt;
      this.shadowInst.instanceMatrix.needsUpdate = true;
    }

    // 10. Update Boss AI, Telegraph Arm-Raise, Escorts & Shockwaves
    if (r.boss) {
      const b = r.boss;
      if (b.z < b.targetZ) {
        b.z = Math.min(b.targetZ, b.z + 12 * dt);
      } else {
        b.phase += dt * 1.38;
        b.x = Math.sin(b.phase) * 3.15;

        b.coreCycleTimer -= dt;
        if (b.coreCycleTimer <= 0) {
          b.coreCycleTimer = 3.2;
          b.activeCoreIdx = (b.activeCoreIdx + 1) % 3;
        }

        b.attackTimer -= dt;
        if (b.attackTimer <= 0) {
          b.attackTimer = Math.max(1.65, 2.25 - r.bossKills * 0.14);
          b.attackCount += 1;
          if (b.attackCount % 2 === 1) {
            this.spawnRedZoneHazard(THREE.MathUtils.clamp(r.x, -3.5, 3.5));
          } else {
            this.spawnBossShockwave(THREE.MathUtils.clamp(r.x, -3.2, 3.2), pz);
          }
          if (b.attackCount % 3 === 0) {
            this.spawnEnemyWave(2, true);
          }
        }
      }
      b.mesh.position.set(b.x, Math.sin(elapsedSec * 3.2) * 0.14, b.z);
      b.mesh.rotation.y = THREE.MathUtils.clamp((r.x - b.x) * 0.06, -0.25, 0.25);

      if (b.mesh.userData.bossArms) {
        const charging = b.attackTimer < 0.75 ? (0.75 - b.attackTimer) / 0.75 : 0;
        const idleSwing = Math.sin(elapsedSec * 3.5) * 0.14;
        b.mesh.userData.bossArms.forEach((ag, idx) => {
          ag.rotation.x = -charging * 1.35 + (idx === 0 ? idleSwing : -idleSwing);
          ag.rotation.z = (idx === 0 ? 1 : -1) * charging * 0.25;
        });
      }

      b.mesh.userData.shieldCoreNodes.forEach((node, idx) => {
        const isActive = idx === b.activeCoreIdx || b.shieldLayers <= 0;
        node.group.scale.setScalar(isActive ? 1.15 + Math.sin(elapsedSec * 9) * 0.08 : 0.72);
        node.ringOuter.rotation.z += dt * (isActive ? 3.2 : 1.0);
        node.ringInner.rotation.x -= dt * 2.4;
      });
      if (b.shieldLayers > 0) {
        b.mesh.userData.shieldDome.rotation.y += dt * 0.6;
        b.mesh.userData.shieldWire.rotation.y -= dt * 0.85;
      }
    }

    for (let i = r.shockwaves.length - 1; i >= 0; i--) {
      const sw = r.shockwaves[i];
      sw.timer -= realDt;
      const pct = Math.min(1, 1 - sw.timer / sw.maxTime);
      sw.fillDisc.scale.setScalar(Math.max(0.05, pct));
      sw.goldRing.scale.setScalar(Math.max(0.05, pct));
      if (sw.timer <= 0) {
        this.spawnRingBurst(sw.x, 0.25, sw.z, 0xffd24a, sw.radius * 1.25);
        if (Math.hypot(r.x - sw.x, pz - sw.z) <= sw.radius + 0.3) {
          this.hurtCommander(28, '魔尊震荡波');
        }
        this.removeBattleObj(sw.group);
        r.shockwaves.splice(i, 1);
      }
    }

    if (r.chest) {
      r.chest.z += r.speed * 0.85 * dt;
      r.chest.mesh.position.z = r.chest.z;
      r.chest.mesh.rotation.y += dt * 2.2;
      if (r.chest.z >= pz - 0.8) {
        this.removeBattleObj(r.chest.mesh);
        r.chest = null;
        this.openDraftModal('魔尊伏诛 · 天门秘匣开启');
      }
    }

    // 11. Red Danger Zones & 0.48s Extreme Dodge
    let activeHazardWarning = null;
    for (let i = r.hazards.length - 1; i >= 0; i--) {
      const h = r.hazards[i];
      h.timer -= realDt;
      const progress = Math.min(1, 1 - h.timer / h.maxTime);
      h.sweepLine.position.z = THREE.MathUtils.lerp(-40, pz + 2.0, progress);
      h.stripMat.opacity = 0.72 + progress * 0.22;

      const inside = Math.abs(r.x - h.x) <= h.halfW + 0.28;
      if (inside) {
        h.wasPlayerInside = true;
        activeHazardWarning = h;
      } else if (h.wasPlayerInside && !h.dodged && h.timer > 0 && h.timer <= r.dodgeWindow) {
        h.dodged = true;
        r.extremeDodges += 1;
        r.consecDodges += 1;
        r.slowMoTimer = 0.38;
        const pts = 260;
        r.score += pts;
        r.ultCharge = Math.min(100, r.ultCharge + 18);
        this.sound.playDodgeSlowMo();
        this.addFloatText(r.x, 2.3, pz, `极限御剑 +${pts}`, '#ffd24a', 23, true);
        if (r.consecDodges >= 3) {
          r.consecDodges = 0;
          r.overclockTimer = Math.max(r.overclockTimer, 2.4);
          r.stormTimer = Math.max(r.stormTimer, 2.5);
          this.pushToast('三连极限御剑 · 剑意风暴!', 'gold');
        }
      }

      if (h.timer <= 0) {
        this.spawnRingBurst(h.x, 0.35, pz, 0xff3b52, 2.8);
        if (inside) {
          r.consecDodges = 0;
          this.hurtCommander(30, '天魔红区轰击');
        }
        this.removeBattleObj(h.group);
        r.hazards.splice(i, 1);
      }
    }
    r.activeHazardWarning = activeHazardWarning;

    // 12. Zero-Allocation Dynamic LineSegments Chain Lightning (1 Draw Call for ALL arcs!)
    if (this.lightningPosAttr) {
      const lArr = this.lightningPosAttr.array;
      let vIdx = 0;
      for (let i = r.lightningFx.length - 1; i >= 0; i--) {
        const fx = r.lightningFx[i];
        fx.age += realDt;
        if (fx.age >= fx.maxAge) {
          r.lightningFx.splice(i, 1);
          continue;
        }
        const pts = fx.pts;
        for (let k = 0; k < pts.length - 3 && vIdx + 6 <= lArr.length; k += 3) {
          lArr[vIdx++] = pts[k];
          lArr[vIdx++] = pts[k + 1];
          lArr[vIdx++] = pts[k + 2];
          lArr[vIdx++] = pts[k + 3];
          lArr[vIdx++] = pts[k + 4];
          lArr[vIdx++] = pts[k + 5];
        }
      }
      this.lightningGeo.setDrawRange(0, vIdx / 3);
      if (vIdx > 0) this.lightningPosAttr.needsUpdate = true;
    }

    // Update Instanced Burst Sparks (1 Draw Call for ALL sparks!)
    const dum = this._dummyObj;
    const col = this._tmpColor;
    let bCount = 0;
    for (let i = r.bursts.length - 1; i >= 0; i--) {
      const pt = r.bursts[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        r.bursts.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.rx += dt * 7;
      pt.ry += dt * 5;
      pt.vy -= 14 * dt;
      if (bCount < 96) {
        const sc = Math.max(0.05, 1 - pt.age / pt.maxAge);
        dum.position.set(pt.x, pt.y, pt.z);
        dum.rotation.set(pt.rx, pt.ry, 0);
        dum.scale.setScalar(sc);
        dum.updateMatrix();
        this.burstInst.setMatrixAt(bCount, dum.matrix);
        col.set(pt.color);
        this.burstInst.setColorAt(bCount, col);
        bCount++;
      }
    }
    this.burstInst.count = bCount;
    if (bCount > 0) {
      this.burstInst.instanceMatrix.needsUpdate = true;
      if (this.burstInst.instanceColor) this.burstInst.instanceColor.needsUpdate = true;
    }

    // Update Instanced Shockwave Rings (1 Draw Call for ALL rings!)
    let rCount = 0;
    for (let i = r.rings.length - 1; i >= 0; i--) {
      const rg = r.rings[i];
      rg.age += dt;
      if (rg.age >= rg.maxAge) {
        r.rings.splice(i, 1);
        continue;
      }
      if (rCount < 24) {
        const t = rg.age / rg.maxAge;
        const sc = 0.25 + t * rg.maxScale;
        const fade = Math.max(0.05, 1 - t);
        dum.position.set(rg.x, rg.y, rg.z);
        dum.rotation.set(-Math.PI / 2, 0, 0);
        dum.scale.set(sc, sc, 1);
        dum.updateMatrix();
        this.ringInst.setMatrixAt(rCount, dum.matrix);
        col.set(rg.color).multiplyScalar(fade);
        this.ringInst.setColorAt(rCount, col);
        rCount++;
      }
    }
    this.ringInst.count = rCount;
    if (rCount > 0) {
      this.ringInst.instanceMatrix.needsUpdate = true;
      if (this.ringInst.instanceColor) this.ringInst.instanceColor.needsUpdate = true;
    }

    for (let i = r.ultFx.length - 1; i >= 0; i--) {
      const fx = r.ultFx[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / 0.26);
      fx.giantSword.position.y = THREE.MathUtils.lerp(18, 4.4, t);
      fx.dome.scale.setScalar(0.5 + (fx.age / fx.maxAge) * 1.4);
      if (fx.age >= fx.maxAge) {
        this.removeBattleObj(fx.group);
        r.ultFx.splice(i, 1);
      }
    }

    let sx = 0;
    let sy = 0;
    const fxScale = this.save.settings.fxScale ?? 1.0;
    if (r.shakeTimer > 0 && fxScale > 0) {
      r.shakeTimer -= realDt;
      sx = (Math.random() - 0.5) * r.shakeMag * fxScale;
      sy = (Math.random() - 0.5) * r.shakeMag * fxScale;
    }

    // Smooth Cinematic Launch Camera Swoop during first 0.85s!
    let camY = 8.8;
    let camZ = 16.2;
    if (r.introTimer > 0) {
      r.introTimer = Math.max(0, r.introTimer - realDt);
      const t = 1 - r.introTimer / 0.85;
      const ease = 1 - Math.pow(1 - t, 3);
      camY = THREE.MathUtils.lerp(4.6, 8.8, ease);
      camZ = THREE.MathUtils.lerp(11.0, 16.2, ease);
    }

    const camFollow = this.save.settings.camFollow ?? 1.0;
    this.camera.position.set(r.x * 0.34 * camFollow + sx, camY + sy, camZ);
    this.camera.lookAt(r.x * 0.2 * camFollow, 0.85, -3.6);
    this.keepCommanderInFrame();

    this._hudAccum = (this._hudAccum || 0) + realDt;
    this.updateBattleHUD(activeHazardWarning, false);
  }

  keepCommanderInFrame() {
    const cam = this.camera;

    // In camera space, pan along local X only. Keep the intro, tilt, user
    // follow setting and shake intact, without changing any world position.
    cam.updateMatrixWorld();
    const foot = this.projVec.set(this.run.x, 0.12, this.playerZ + 0.2)
      .applyMatrix4(cam.matrixWorldInverse);
    const halfWidth = -foot.z / cam.projectionMatrix.elements[0];
    // Leave room for the banking helmet, shoulders and the 124px dodge bar.
    const margin = Math.max(2.25, halfWidth * 140 / this.viewW);
    const limit = Math.max(halfWidth * 0.18, halfWidth - margin);
    const buffer = limit * 0.36;
    const excess = Math.abs(foot.x) - (limit - buffer);
    if (excess > 0) {
      // Ease into the edge without a hard stop in screen-space steering.
      cam.translateX(Math.sign(foot.x) * excess * excess / (buffer + excess));
    }
  }

  applyGateEffect(gate) {
    const r = this.run;
    const sp = gate.spec;

    if (sp.kind === 'item') {
      this.sound.playGateClaim(true);
      this.acquireItem(sp.itemId);
      if (r.healOnGate > 0) r.hp = Math.min(r.maxHp, r.hp + r.healOnGate);
      return;
    }

    const pos = sp.val > 0;
    this.sound.playGateClaim(pos);
    if (pos && r.healOnGate > 0) {
      r.hp = Math.min(r.maxHp, r.hp + r.healOnGate);
    }

    if (sp.stat === 'swords') {
      const delta = pos ? sp.val + r.gateBonusSword : sp.val;
      r.swordCount = Math.max(1, Math.min(r.maxSwords, r.swordCount + delta));
      this.syncArrayTier();
      this.rebuildLoadoutHUD();
      this.addFloatText(r.x, 2.2, this.playerZ, `飞剑 ${delta > 0 ? `+${delta}` : delta}`, pos ? '#3ef0e0' : '#ff4d60', 21, true);
    } else if (sp.stat === 'power') {
      r.powerAdd += sp.val / 100;
      this.addFloatText(r.x, 2.2, this.playerZ, `剑威 +${sp.val}%`, '#ffd24a', 20, true);
    } else if (sp.stat === 'rate') {
      r.rateAdd += sp.val / 100;
      this.addFloatText(r.x, 2.2, this.playerZ, `攻速 +${sp.val}%`, '#3ef0e0', 20, true);
    }
  }

  // ==========================================================================
  // ==========================================================================
  // V8 ZERO-THRASH CACHED HUD UPDATES (15Hz + Dirty-Checked — Zero Reflows!)
  // ==========================================================================
  cacheHudRefs() {
    const $ = (id) => document.getElementById(id);
    this.hud = {
      cmdPlate: $('cmdPlate'),
      lifeBar: $('lifeBar'),
      hpTrail: $('hpTrail'),
      hpText: $('hpText'),
      swordCountText: $('swordCountText'),
      arrayTierName: $('arrayTierName'),
      armorBox: $('armorPips'),
      comboBox: $('comboBox'),
      comboNum: $('comboNum'),
      comboMult: $('comboMult'),
      comboBar: $('comboBar'),
      distText: $('distText'),
      killCycleText: $('killCycleText'),
      killCycleFill: $('killCycleFill'),
      laneWarnRow: $('laneWarnRow'),
      laneLeftBox: $('laneLeftBox'),
      laneRightBox: $('laneRightBox'),
      laneLeftText: $('laneLeftText'),
      laneRightText: $('laneRightText'),
      bossHpFill: $('bossHpFill'),
      bossPctText: $('bossPctText'),
      bossShieldTag: $('bossShieldTag'),
      scoreText: $('scoreText'),
      ultBtn: $('btnUltimate'),
      ultRing: $('ultRing'),
      ultPctText: $('ultPctText'),
      hintBanner: $('hintBanner'),
      hintText: $('hintText'),
      toastStack: $('toastStack'),
      stageNameText: $('stageNameText'),
    };
    this._hudCache = {};
    this._hudAccum = 0;
  }

  _setHudText(key, el, val) {
    if (!el || this._hudCache[key] === val) return;
    this._hudCache[key] = val;
    el.textContent = val;
  }

  _setHudWidth(key, el, pctNum) {
    const val = `${Math.round(pctNum * 10) / 10}%`;
    if (!el || this._hudCache[key] === val) return;
    this._hudCache[key] = val;
    el.style.width = val;
  }

  updateBattleHUD(activeHazard = null, force = false) {
    const r = this.run;
    if (!r) return;
    if (!this.hud) this.cacheHudRefs();
    if (!force && this._hudAccum < 0.066) return;
    this._hudAccum = 0;

    const h = this.hud;
    const hpPct = Math.max(0, Math.min(100, (r.hp / r.maxHp) * 100));
    const trailPct = Math.max(0, Math.min(100, (r.trailHp / r.maxHp) * 100));
    const isLow = hpPct < 35;

    if (this._hudCache.isLow !== isLow) {
      this._hudCache.isLow = isLow;
      h.cmdPlate.classList.toggle('low-hp', isLow);
      h.lifeBar.classList.toggle('low', isLow);
    }
    this._setHudWidth('hpW', h.lifeBar, hpPct);
    this._setHudWidth('trailW', h.hpTrail, trailPct);
    this._setHudText('hpTxt', h.hpText, `${Math.ceil(r.hp)} / ${r.maxHp}`);

    this._setHudText('swTxt', h.swordCountText, `${r.swordCount} 柄`);
    const tier = this.getArrayTierObj(r.swordCount);
    this._setHudText('tierTxt', h.arrayTierName, tier.name.split(' ')[1] || tier.name);

    if (this._hudCache.maxArmor !== r.maxArmor || this._hudCache.armor !== r.armor) {
      this._hudCache.maxArmor = r.maxArmor;
      this._hudCache.armor = r.armor;
      if (h.armorBox.childElementCount !== r.maxArmor) {
        h.armorBox.innerHTML = Array.from({ length: r.maxArmor }, () => '<span class="armor-pip"></span>').join('');
      }
      const ch = h.armorBox.children;
      for (let i = 0; i < ch.length; i++) ch[i].classList.toggle('on', i < r.armor);
    }

    const showCombo = r.combo >= 5;
    if (this._hudCache.showCombo !== showCombo) {
      this._hudCache.showCombo = showCombo;
      h.comboBox.classList.toggle('hidden', !showCombo);
    }
    if (showCombo) {
      this._setHudText('cNum', h.comboNum, String(r.combo));
      this._setHudText('cMult', h.comboMult, `×${this.getComboMultiplier(r.combo)}`);
      const maxHold = 3.4 + r.comboHoldAdd;
      this._setHudWidth('cBar', h.comboBar, Math.max(0, (r.comboTimer / maxHold) * 100));
    }

    this._setHudText('dist', h.distText, `${Math.floor(r.distance)} m`);
    this._setHudText(
      'kCycle',
      h.killCycleText,
      r.overclockTimer > 0 ? `超频 ${r.overclockTimer.toFixed(1)}s` : `${r.cycleKills}/30`
    );
    this._setHudWidth('kFill', h.killCycleFill, r.overclockTimer > 0 ? 100 : (r.cycleKills / 30) * 100);

    const warnL = r.laneLeft >= 6 || r.breachLeftTimer > 0;
    const warnR = r.laneRight >= 6 || r.breachRightTimer > 0;
    const warnKey = (warnL ? 1 : 0) | (warnR ? 2 : 0);
    if (this._hudCache.warnKey !== warnKey) {
      this._hudCache.warnKey = warnKey;
      h.laneWarnRow.classList.toggle('hidden', !warnL && !warnR);
      h.laneLeftBox.classList.toggle('hidden', !warnL);
      h.laneRightBox.classList.toggle('hidden', !warnR);
    }
    if (warnL) {
      this._setHudText('lTxt', h.laneLeftText, r.breachLeftTimer > 0 ? `${r.breachLeftTimer.toFixed(1)}s` : `${r.laneLeft}/10`);
    }
    if (warnR) {
      this._setHudText('rTxt', h.laneRightText, r.breachRightTimer > 0 ? `${r.breachRightTimer.toFixed(1)}s` : `${r.laneRight}/10`);
    }

    if (r.boss) {
      const b = r.boss;
      const pct = Math.max(0, Math.ceil((b.hp / b.maxHp) * 100));
      this._setHudWidth('bHp', h.bossHpFill, pct);
      this._setHudText('bPct', h.bossPctText, `${pct}%`);
      if (b.shieldLayers > 0) {
        this._setHudText('bSh', h.bossShieldTag, `灵盾 ${b.shieldLayers} · ${Math.ceil((b.shieldHp / b.maxShieldHp) * 100)}%`);
        if (this._hudCache.bBroken !== false) {
          this._hudCache.bBroken = false;
          h.bossShieldTag.classList.remove('broken');
        }
      } else {
        this._setHudText('bSh', h.bossShieldTag, '阵眼暴露');
        if (this._hudCache.bBroken !== true) {
          this._hudCache.bBroken = true;
          h.bossShieldTag.classList.add('broken');
        }
      }
    }

    this._setHudText('score', h.scoreText, r.score.toLocaleString());

    const ready = r.ultCharge >= 100;
    if (this._hudCache.ultReady !== ready) {
      this._hudCache.ultReady = ready;
      h.ultBtn.classList.toggle('ready', ready);
      h.ultBtn.setAttribute('aria-label', ready ? '九霄剑罚已就绪' : '九霄剑罚蓄力中');
    }
    const ultDeg = Math.round((r.ultCharge / 100) * 360);
    if (this._hudCache.ultDeg !== ultDeg) {
      this._hudCache.ultDeg = ultDeg;
      h.ultRing.style.setProperty('--ult-deg', `${ultDeg}deg`);
    }
    this._setHudText('ultTxt', h.ultPctText, ready ? '就绪' : `${Math.floor(r.ultCharge)}%`);

    const vigDanger = !!activeHazard || hpPct < 28;
    const vigOc = !activeHazard && (r.overclockTimer > 0 || r.stormTimer > 0);
    if (this._hudCache.vigDanger !== vigDanger) {
      this._hudCache.vigDanger = vigDanger;
      this.vignetteEl.classList.toggle('danger', vigDanger);
    }
    if (this._hudCache.vigOc !== vigOc) {
      this._hudCache.vigOc = vigOc;
      this.vignetteEl.classList.toggle('overclock', vigOc);
    }

    let hintCls = 'hint-banner chamfer-xs hidden';
    let hintVal = '';
    if (activeHazard) {
      const dir = activeHazard.escapeDir < 0 ? '← 向左闪避' : '向右闪避 →';
      hintCls = 'hint-banner chamfer-xs danger';
      hintVal = `红区 ${Math.max(0, activeHazard.timer).toFixed(1)}s  ${dir}`;
    } else if (r.boss && r.boss.shieldLayers > 0) {
      hintCls = 'hint-banner chamfer-xs';
      hintVal = '横移对准金色核心 · 155% 破盾';
    } else if (r.stormTimer > 0) {
      hintCls = 'hint-banner chamfer-xs overclock';
      hintVal = `万剑追踪风暴 (${r.stormTimer.toFixed(1)}s)`;
    }
    if (this._hudCache.hintCls !== hintCls) {
      this._hudCache.hintCls = hintCls;
      h.hintBanner.className = hintCls;
    }
    if (hintVal) this._setHudText('hintVal', h.hintText, hintVal);
  }

  pushToast(msg, variant = 'gold') {
    const stack = (this.hud && this.hud.toastStack) || document.getElementById('toastStack');
    const el = document.createElement('div');
    el.className = `hud-toast chamfer-xs${variant === 'danger' ? ' danger' : variant === 'buff' ? ' buff' : ''}`;
    el.textContent = msg;
    stack.appendChild(el);
    while (stack.childElementCount > 2) {
      stack.removeChild(stack.firstElementChild);
    }
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2200);
  }

  triggerShake(mag = 0.3, dur = 0.3) {
    if (!this.run) return;
    this.run.shakeMag = Math.max(this.run.shakeMag, mag);
    this.run.shakeTimer = Math.max(this.run.shakeTimer, dur);
  }

  // Zero-Allocation InstancedMesh Burst Sparks (1 Draw Call for ALL 96 particles!)
  spawnBurst(x, y, z, colorHex, count = 8) {
    if (!this.run) return;
    const fxScale = (this.save.settings.fxScale ?? 1.0) * (this.perfScale ?? 1.0);
    const maxPts = this.isMobile ? 56 : 96;
    const rawCount = Math.round(count * Math.max(0.28, fxScale) * (this.isMobile ? 0.65 : 1.0));
    const n = Math.max(1, Math.min(rawCount, this.isMobile ? 8 : 14));
    const bursts = this.run.bursts;
    for (let i = 0; i < n; i++) {
      if (bursts.length >= maxPts) bursts.shift();
      bursts.push({
        x,
        y,
        z,
        vx: (Math.random() - 0.5) * 9.5,
        vy: 3.2 + Math.random() * 6.5,
        vz: (Math.random() - 0.5) * 9.5,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        color: colorHex,
        age: 0,
        maxAge: 0.32 + Math.random() * 0.18,
      });
    }
  }

  // Zero-Allocation InstancedMesh Shockwave Rings (1 Draw Call for ALL 24 rings!)
  spawnRingBurst(x, y, z, colorHex, maxScale = 3.2) {
    if (!this.run) return;
    const rings = this.run.rings;
    if (rings.length >= 24) rings.shift();
    rings.push({
      x,
      y,
      z,
      color: colorHex,
      maxScale,
      age: 0,
      maxAge: 0.38,
    });
  }

  spawnHitMarker(x, y, z, isCrit = false) {
    const cap = this.isMobile ? 6 : 10;
    if (this.hitMarkers.length >= cap) this.hitMarkers.shift();
    this.hitMarkers.push({ x, y, z, isCrit, age: 0, maxAge: 0.14 });
  }

  addFloatText(x, y, z, text, color = '#ffffff', size = 16, priority = false, target = null) {
    if (!priority) {
      // Collapse a short volley on one target without touching damage or hit effects.
      if (target) {
        const hit = this.floatTexts.find(ft => ft.target === target && ft.age < 0.16);
        if (hit) {
          hit.text = String(Number(hit.text) + Number(text));
          hit.x = x;
          hit.z = z;
          if (size - 2 >= hit.size) {
            hit.size = size - 2;
            hit.color = color;
          }
          return;
        }
      }
      const now = performance.now();
      const throttleMs = this.isMobile ? 110 : 62;
      if (this.lastDmgFloatAt && now - this.lastDmgFloatAt < throttleMs) return;
      this.lastDmgFloatAt = now;
      if (this.floatTexts.length >= (this.isMobile ? 6 : 12)) this.floatTexts.shift();
    }
    const jitterX = priority ? 0 : (Math.random() - 0.5) * 0.65;
    this.floatTexts.push({ x: x + jitterX, y, z, text, color, size: priority ? size : Math.max(12, size - 2), priority, target, age: 0, maxAge: priority ? 0.76 : 0.38 });
  }

  worldToScreen(x, y, z) {
    this.projVec.set(x, y, z).project(this.camera);
    if (this.projVec.z > 1) return null;
    const vw = this.viewW || window.innerWidth;
    const vh = this.viewH || window.innerHeight;
    // Consumed immediately by each ink draw, before the next projection.
    this.projVec.x = (this.projVec.x * 0.5 + 0.5) * vw;
    this.projVec.y = (-this.projVec.y * 0.5 + 0.5) * vh;
    return this.projVec;
  }

  renderInkOverlay() {
    const ctx = this.inkCtx;
    const w = this.viewW || window.innerWidth;
    const h = this.viewH || window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    const r = this.run;
    if (!r) return;

    const activeHz = r.activeHazardWarning;
    const mob = this.isMobile;

    // 1. Crisp Foot Hitbox Circle
    const footPt = this.worldToScreen(r.x, 0.12, this.playerZ + 0.2);
    if (footPt) {
      const inDanger = !!activeHz;
      const inFocus = inDanger || !!r.boss;
      const rad = inFocus ? 19 : 13;
      ctx.globalAlpha = inFocus ? 0.96 : 0.58;
      ctx.fillStyle = inDanger ? 'rgba(255, 59, 82, 0.25)' : 'rgba(62, 240, 224, 0.14)';
      ctx.beginPath();
      ctx.arc(footPt.x, footPt.y, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = inFocus ? 3.2 : 2.2;
      ctx.strokeStyle = inDanger ? '#ff3b52' : '#ffd24a';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(footPt.x, footPt.y, inFocus ? 4.2 : 3.0, 0, Math.PI * 2);
      ctx.fill();

      if (activeHz) {
        ctx.globalAlpha = 1;
        const pct = Math.max(0, Math.min(1, activeHz.timer / activeHz.maxTime));
        const barW = 124;
        const bx = footPt.x - barW / 2;
        const by = footPt.y - 2;
        ctx.fillStyle = 'rgba(12, 10, 18, 0.88)';
        ctx.fillRect(bx, by, barW, 7);
        ctx.fillStyle = activeHz.timer <= r.dodgeWindow ? '#ffd24a' : '#ff4054';
        ctx.fillRect(bx + 1, by + 1, (barW - 2) * pct, 5);
      }
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 2. Breakable Treasure Pedestal Overhead Reward & HP Counter (fast rect draw, no slow roundRect!)
    if (r.pedestals.length > 0) {
      ctx.font = '900 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      for (let i = 0; i < r.pedestals.length; i++) {
        const ped = r.pedestals[i];
        if (ped.z < -42 || ped.z > this.playerZ + 1) continue;
        const pt = this.worldToScreen(ped.x, 2.55, ped.z);
        if (!pt) continue;
        const ratio = Math.max(0, Math.min(1, ped.hp / ped.maxHp));
        ctx.fillStyle = 'rgba(8, 20, 38, 0.88)';
        ctx.fillRect(pt.x - 42, pt.y - 24, 84, 22);
        ctx.strokeStyle = ped.reward.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pt.x - 42, pt.y - 24, 84, 22);

        ctx.fillStyle = ped.reward.color;
        ctx.fillText(`${ped.reward.label} · ${Math.ceil(ped.hp)}`, pt.x, pt.y - 13);

        ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
        ctx.fillRect(pt.x - 32, pt.y + 1, 64, 5);
        ctx.fillStyle = ped.reward.color;
        ctx.fillRect(pt.x - 31, pt.y + 2, 62 * ratio, 3);
      }
    }

    // 3. Elite Enemy Overhead Badges ("重甲" / "聚宝") & Micro HP Bars
    ctx.font = '900 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    for (let i = 0; i < r.enemies.length; i++) {
      const e = r.enemies[i];
      if (e.kind !== 'heavy' && e.kind !== 'jadeCarrier') continue;
      if (e.z < -42 || e.z > this.playerZ + 1) continue;
      const pt = this.worldToScreen(e.x, e.kind === 'heavy' ? 2.75 : 2.0, e.z);
      if (!pt) continue;
      const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      const label = e.kind === 'heavy' ? '重甲' : '聚宝';
      ctx.fillStyle = 'rgba(7, 16, 30, 0.86)';
      ctx.fillRect(pt.x - 18, pt.y - 20, 36, 13);
      ctx.fillStyle = e.kind === 'heavy' ? '#ff5a68' : '#26e8da';
      ctx.fillText(label, pt.x, pt.y - 13);

      ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
      ctx.fillRect(pt.x - 24, pt.y - 5, 48, 5);
      ctx.fillStyle = e.kind === 'heavy' ? '#ff6438' : '#26e8da';
      ctx.fillRect(pt.x - 23, pt.y - 4, 46 * hpRatio, 3);
    }

    // 4. Boss Active Rotating Shield Core Reticle
    if (r.boss) {
      const b = r.boss;
      const node = b.mesh.userData.shieldCoreNodes[b.activeCoreIdx];
      const cx = b.x + (b.shieldLayers > 0 && node ? node.localX : 0);
      const cy = b.shieldLayers > 0 && node ? node.group.position.y : 2.6;
      const corePt = this.worldToScreen(cx, cy, b.z + 1.35);
      if (corePt) {
        ctx.strokeStyle = '#ffd24a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(corePt.x, corePt.y, 21, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(10, 18, 34, 0.88)';
        ctx.fillRect(corePt.x - 24, corePt.y - 44, 48, 19);
        ctx.fillStyle = '#ffd24a';
        ctx.font = '900 12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('核心', corePt.x, corePt.y - 34);

        if (b.shieldLayers > 0) {
          const sp = Math.max(0, b.shieldHp / b.maxShieldHp);
          ctx.fillStyle = 'rgba(8, 16, 28, 0.9)';
          ctx.fillRect(corePt.x - 26, corePt.y - 23, 52, 5);
          ctx.fillStyle = '#ff6b3d';
          ctx.fillRect(corePt.x - 25, corePt.y - 22, 50 * sp, 3);
        }
      }
    }

    // 5. Crisp Tactical "×" Crosshair Hitmarkers
    for (let i = this.hitMarkers.length - 1; i >= 0; i--) {
      const hm = this.hitMarkers[i];
      if (!this.paused) hm.age += 0.016;
      if (hm.age >= hm.maxAge) {
        this.hitMarkers.splice(i, 1);
        continue;
      }
      const pt = this.worldToScreen(hm.x, hm.y, hm.z);
      if (!pt) continue;
      const sz = hm.isCrit ? 10 : 6.5;
      ctx.globalAlpha = 1 - hm.age / hm.maxAge;
      ctx.strokeStyle = hm.isCrit ? '#ffd24a' : '#ffffff';
      ctx.lineWidth = hm.isCrit ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.moveTo(pt.x - sz, pt.y - sz);
      ctx.lineTo(pt.x + sz, pt.y + sz);
      ctx.moveTo(pt.x + sz, pt.y - sz);
      ctx.lineTo(pt.x - sz, pt.y + sz);
      ctx.stroke();
    }

    // 6. Floating Damage / Reward Popups (Mobile skips expensive strokeText on normal hits!)
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      if (!this.paused) {
        ft.age += 0.016;
        ft.y += 1.45 * 0.016;
      }
      if (ft.age >= ft.maxAge) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      const pt = this.worldToScreen(ft.x, ft.y, ft.z);
      if (!pt) continue;
      ctx.globalAlpha = Math.max(0, 1 - ft.age / ft.maxAge);
      ctx.font = `900 ${ft.size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      if (!mob || ft.priority) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6, 15, 28, 0.88)';
        ctx.strokeText(ft.text, pt.x, pt.y);
      } else {
        ctx.fillStyle = 'rgba(6, 15, 28, 0.78)';
        ctx.fillText(ft.text, pt.x + 1, pt.y + 1);
      }
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
    }
    ctx.globalAlpha = 1;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__swordfront = new SwordfrontGame();
});
