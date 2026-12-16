// ============================================================================
// 《剑阵天门 · SWORDFRONT》 — Procedural Pentatonic Cyber-Xianxia WebAudio Engine
// ============================================================================

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxEnabled = true;
    this.bgmEnabled = true;
    this.muted = false;
    this.inBattle = false;
    this.lastShotAt = 0;
    this.lastHitAt = 0;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  syncGain() {
    if (!this.master || !this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
  }

  setMuted(m) {
    this.muted = !!m;
    this.syncGain();
  }

  tone({ freq = 440, endFreq = null, type = 'triangle', dur = 0.12, gain = 0.18, delay = 0 } = {}) {
    if (this.muted || !this.sfxEnabled || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playUiClick() {
    this.tone({ freq: 740, endFreq: 980, type: 'sine', dur: 0.065, gain: 0.13 });
  }

  playSwordShot(pattern = 'stream') {
    const now = performance.now();
    if (now - this.lastShotAt < 68) return;
    this.lastShotAt = now;
    if (pattern === 'lightning') {
      this.tone({ freq: 1180, endFreq: 520, type: 'sawtooth', dur: 0.075, gain: 0.09 });
    } else if (pattern === 'blast') {
      this.tone({ freq: 340, endFreq: 115, type: 'triangle', dur: 0.13, gain: 0.16 });
    } else {
      this.tone({ freq: 920, endFreq: 590, type: 'triangle', dur: 0.07, gain: 0.1 });
    }
  }

  playHit(isShield = false) {
    const now = performance.now();
    if (now - this.lastHitAt < 68) return;
    this.lastHitAt = now;
    if (isShield) {
      this.tone({ freq: 1320, endFreq: 880, type: 'sine', dur: 0.06, gain: 0.1 });
    } else {
      this.tone({ freq: 480, endFreq: 210, type: 'triangle', dur: 0.055, gain: 0.085 });
    }
  }

  playGateTick(flipped = false) {
    if (flipped) {
      // Red Cursed Gate reversed into Positive Jade Gate!
      [587.3, 783.9, 1174.6].forEach((f, idx) => {
        this.tone({ freq: f, type: 'triangle', dur: 0.14, gain: 0.18, delay: idx * 0.055 });
      });
    } else {
      this.tone({ freq: 880, endFreq: 1046, type: 'sine', dur: 0.06, gain: 0.11 });
    }
  }

  playGateClaim(positive = true) {
    if (positive) {
      [587.3, 880, 1174.6, 1318.5].forEach((f, idx) => {
        this.tone({ freq: f, type: 'triangle', dur: 0.18, gain: 0.17, delay: idx * 0.045 });
      });
    } else {
      this.tone({ freq: 210, endFreq: 92, type: 'sawtooth', dur: 0.24, gain: 0.2 });
    }
  }

  playDodgeSlowMo() {
    this.tone({ freq: 660, endFreq: 1320, type: 'sine', dur: 0.24, gain: 0.2 });
    this.tone({ freq: 1320, endFreq: 1760, type: 'triangle', dur: 0.22, gain: 0.16, delay: 0.08 });
  }

  playOverclock() {
    [587.3, 698.5, 880, 1174.6].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.19, gain: 0.16, delay: i * 0.05 });
    });
  }

  playUltimate() {
    this.tone({ freq: 180, endFreq: 48, type: 'sawtooth', dur: 0.55, gain: 0.26 });
    [587.3, 880, 1174.6, 1568].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.34, gain: 0.18, delay: 0.06 + i * 0.055 });
    });
  }

  playBossWarn() {
    [260, 196, 260].forEach((f, i) => {
      this.tone({ freq: f, endFreq: f * 0.78, type: 'sawtooth', dur: 0.22, gain: 0.2, delay: i * 0.18 });
    });
  }

  playTestChime() {
    this.muted = false;
    this.sfxEnabled = true;
    this.ensure();
    this.syncGain();
    [587.3, 783.9, 880, 1174.6].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.2, gain: 0.2, delay: i * 0.07 });
    });
  }

  startBgm() {
    this.inBattle = true;
    if (this.bgmTimer) return;
    // Subtle D-minor pentatonic cyber-guzheng pulse at 136 BPM eighth-notes
    const notes = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 261.63];
    const bass = [73.42, 73.42, 87.31, 98.0];
    this.bgmTimer = window.setInterval(() => {
      if (!this.inBattle || this.muted || !this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.bgmStep++;
      const leadFreq = notes[step % notes.length];
      const t0 = this.ctx.currentTime;

      // Plucked cyber-zheng note
      const o1 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(leadFreq, t0);
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.045, t0 + 0.01);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      o1.connect(g1);
      g1.connect(this.master);
      o1.start(t0);
      o1.stop(t0 + 0.2);

      // Taiko/Sub pulse every 2 steps
      if (step % 2 === 0) {
        const bFreq = bass[Math.floor(step / 4) % bass.length];
        const o2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(bFreq * 1.4, t0);
        o2.frequency.exponentialRampToValueAtTime(bFreq, t0 + 0.16);
        g2.gain.setValueAtTime(0.06, t0);
        g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.21);
        o2.connect(g2);
        g2.connect(this.master);
        o2.start(t0);
        o2.stop(t0 + 0.22);
      }
    }, 220);
  }

  stopBgm() {
    this.inBattle = false;
  }
}
