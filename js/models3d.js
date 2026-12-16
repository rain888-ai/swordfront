// ============================================================================
// 《剑阵天门 · SWORDFRONT》 V4 — Guofeng Xianxia Cel-Shaded Art Direction
// - 3-Step Stylized MeshToonMaterial + Subtle BackSide Ink Outlines
// - GLSL Golden-Hour Sunrise Celestial Sky Dome (matching cover.jpg 1:1!)
// - Sunlit Carved White-Jade & Bronze Sky-Bridge Deck + Warm Cloud Sea
// - Continuous 18-Segment Dynamic Cloth Ribbon Scarf & Slipstream Sword Wake
// - Breakable Jade-Gold Treasure Pedestals (破阵灵匣) & 3D Lightning Bolts
// ============================================================================

import * as THREE from 'three';
import { CATALOG_ITEMS, ITEM_BY_ID, BOSS_ROSTER } from './catalog.js';

// Shared 4-Step Stylized Anime/Donghua Cel-Shading Gradient Ramp (Crisp Cool Shadow -> Warm Sunlit Highlight!)
function createToonGradientMap() {
  const data = new Uint8Array([
    102, 118, 152, 255, // Deep cool celestial shadow
    164, 178, 206, 255, // Rich cool-mid band
    224, 232, 244, 255, // Clean sunlit midtone
    255, 250, 238, 255, // Warm golden key highlight
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const TOON_GRADIENT = createToonGradientMap();
const MAT_CACHE = new Map();
const BASIC_MAT_CACHE = new Map();

function applyStylizedRimShader(mat) {
  mat.customProgramCacheKey = () => 'sf_toon_rim_v1';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float sfRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
       outgoingLight += vec3(0.46, 0.80, 0.96) * sfRim * 0.28;
       #include <opaque_fragment>`
    );
  };
}

export function getBasicMat(hex, opacity = 1, doubleSide = false, additive = false) {
  const key = `B_${hex}_${opacity}_${doubleSide ? 1 : 0}_${additive ? 1 : 0}`;
  if (BASIC_MAT_CACHE.has(key)) return BASIC_MAT_CACHE.get(key);
  const mat = new THREE.MeshBasicMaterial({
    color: hex,
    transparent: opacity < 1 || additive,
    opacity,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !(opacity < 1 || additive),
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.userData.shared = true;
  BASIC_MAT_CACHE.set(key, mat);
  return mat;
}

export function getMat(hex, opts = {}) {
  const useStandard = opts.standard === true || (opts.metal ?? 0) > 0.72;
  const key = `${useStandard ? 'S' : 'T'}_${hex}_${opts.metal ?? 0.3}_${opts.rough ?? 0.4}_${opts.emissive ?? 0}_${opts.emissiveIntensity ?? 0}_${opts.opacity ?? 1}_${opts.doubleSide ? 1 : 0}`;
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);

  let mat;
  if (useStandard) {
    mat = new THREE.MeshStandardMaterial({
      color: hex,
      metalness: opts.metal ?? 0.75,
      roughness: opts.rough ?? 0.24,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  } else {
    mat = new THREE.MeshToonMaterial({
      color: hex,
      gradientMap: TOON_GRADIENT,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    applyStylizedRimShader(mat);
  }
  mat.userData.shared = true;
  MAT_CACHE.set(key, mat);
  return mat;
}

export const HIT_FLASH_MAT = new THREE.MeshToonMaterial({
  color: 0xfff5d6,
  gradientMap: TOON_GRADIENT,
  emissive: 0xffd670,
  emissiveIntensity: 0.72,
});
HIT_FLASH_MAT.userData.shared = true;
const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: 0x0b1528, side: THREE.BackSide });
OUTLINE_MAT.userData.shared = true;

// Subtle Donghua Ink Outline (inverted-hull BackSide shell on hero/enemy silhouette meshes)
function addInkOutline(mesh, scale = 1.052) {
  const outline = new THREE.Mesh(mesh.geometry, OUTLINE_MAT);
  outline.scale.setScalar(scale);
  outline.userData.isOutline = true;
  mesh.add(outline);
  return mesh;
}

// Safely dispose non-shared geometries, materials & textures when removing dynamic entities
export function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry && !child.geometry.userData?.shared) {
      child.geometry.dispose();
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m || m.userData?.shared) continue;
        if (m.map && !m.map.userData?.shared) m.map.dispose();
        m.dispose();
      }
    }
  });
}

export function setCastShadow(obj, cast = true, receive = false) {
  obj.traverse((child) => {
    if (child.isMesh && !child.userData.isOutline) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function createCurvedHorn(mat, len = 0.72, radius = 0.11, curveDir = 1) {
  const g = new THREE.Group();
  const s1 = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.76, radius, len * 0.42, 10), mat);
  s1.position.y = len * 0.21;
  g.add(s1);

  const p2 = new THREE.Group();
  p2.position.y = len * 0.39;
  p2.rotation.z = -curveDir * 0.34;
  p2.rotation.x = -0.18;
  const s2 = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.44, radius * 0.76, len * 0.36, 10), mat);
  s2.position.y = len * 0.18;
  p2.add(s2);

  const p3 = new THREE.Group();
  p3.position.y = len * 0.34;
  p3.rotation.z = -curveDir * 0.38;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.44, len * 0.34, 10), mat);
  tip.position.y = len * 0.17;
  p3.add(tip);

  p2.add(p3);
  g.add(p2);
  return g;
}

function addExpressiveEyes(parent, { y = 0, z = 0.42, sep = 0.16, w = 0.2, h = 0.095, tilt = 0.24, mat, faceDir = 1 } = {}) {
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(h * 0.46, w * 0.55, 4, 8), mat);
    eye.rotation.z = Math.PI / 2 - s * tilt * faceDir;
    eye.scale.set(1, 1, 0.45);
    eye.position.set(s * sep, y, z * faceDir);
    parent.add(eye);
  }
}

// ============================================================================
// GLSL GOLDEN-HOUR GUOFENG XIANXIA SKY DOME (Matches cover.jpg Sunlit Clouds!)
// ============================================================================
export function createXianxiaSkyDome(scene) {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x28568f) },
      uMidColor: { value: new THREE.Color(0x7fb4dc) },
      uHorizonColor: { value: new THREE.Color(0xfce1b3) },
      uSunDir: { value: new THREE.Vector3(-0.36, 0.22, -0.9).normalize() },
      uSunColor: { value: new THREE.Color(0xfff5d6) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y * 1.4 + 0.12, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.38, h));
        col = mix(col, uTopColor, smoothstep(0.32, 0.92, h));
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.45;
        col += vec3(1.0, 0.98, 0.9) * pow(sunAmt, 180.0) * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(145, 24, 16), skyMat);
  scene.add(dome);
  return { dome, skyMat };
}

// ============================================================================
// PROCEDURAL SUNLIT WHITE-JADE CARVED BRIDGE DECK & WARM CLOUD SEA TEXTURES
// ============================================================================
function createSkyBridgeDeckTexture() {
  const W = 512;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Rich Celestial Lapis-Jade Carved Flagstone Deck (Matches cover.jpg — High-Contrast Pop for Glowing Swords & FX!)
  const baseGrad = ctx.createLinearGradient(0, 0, W, 0);
  baseGrad.addColorStop(0, '#1c324f');
  baseGrad.addColorStop(0.14, '#29466b');
  baseGrad.addColorStop(0.5, '#345880');
  baseGrad.addColorStop(0.86, '#29466b');
  baseGrad.addColorStop(1, '#1c324f');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle carved stone & celestial jade specular veins
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * W;
    const w = 5 + Math.random() * 18;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 218, 255, 0.065)' : 'rgba(8, 20, 38, 0.14)';
    ctx.fillRect(x, 0, w, H);
  }

  // Flagstone Slab Joints with crisp sunlit top bevel & cool deep groove
  for (let y = 0; y < H; y += 128) {
    ctx.strokeStyle = 'rgba(7, 16, 30, 0.58)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(164, 216, 255, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y + 3.5);
    ctx.lineTo(W, y + 3.5);
    ctx.stroke();
  }

  // Ornate Gilded Bronze Cloud-Fretwork Side Curbs (matching cover.jpg!)
  for (const xStart of [14, W - 54]) {
    ctx.fillStyle = '#1b2d47';
    ctx.fillRect(xStart, 0, 40, H);
    ctx.strokeStyle = '#e8b343';
    ctx.lineWidth = 3;
    ctx.strokeRect(xStart + 3, 0, 34, H);
    ctx.fillStyle = 'rgba(255, 206, 86, 0.78)';
    for (let y = 14; y < H; y += 28) {
      ctx.fillRect(xStart + 8, y, 24, 9);
    }
  }

  // Crisp Turquoise-Jade Lane Guide Spirit Veins
  ctx.fillStyle = 'rgba(62, 240, 224, 0.48)';
  for (const lx of [162, 350]) {
    for (let y = 20; y < H; y += 96) {
      ctx.fillRect(lx - 2.5, y, 5, 46);
    }
  }

  // Luminous Golden-Jade Taoist Center Spine & Lotus Medallions
  ctx.fillStyle = 'rgba(255, 208, 84, 0.76)';
  for (let y = 18; y < H; y += 64) {
    ctx.fillRect(W / 2 - 3, y, 6, 32);
  }

  for (const my of [256, 768]) {
    ctx.save();
    ctx.translate(W / 2, my);
    ctx.fillStyle = 'rgba(62, 240, 224, 0.08)';
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(62, 240, 224, 0.56)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 208, 84, 0.78)';
    ctx.lineWidth = 2.8;
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-23, -23, 46, 46);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.userData = { shared: true };
  return tex;
}

function createCloudSeaTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Vibrant Sunlit Dawn Azure & Golden-Peach Cloud Sea
  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#3a689e');
  bg.addColorStop(0.5, '#6fa0ce');
  bg.addColorStop(1, '#f4c694');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 32; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const r = 48 + Math.random() * 90;
    const g = ctx.createRadialGradient(gx, gy, 8, gx, gy, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(255, 232, 186, 0.52)' : 'rgba(244, 250, 255, 0.44)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 10);
  tex.userData = { shared: true };
  return tex;
}

export function createRedZoneTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(242, 34, 58, 0.9)');
  g.addColorStop(0.12, 'rgba(220, 24, 48, 0.64)');
  g.addColorStop(0.88, 'rgba(220, 24, 48, 0.64)');
  g.addColorStop(1, 'rgba(242, 34, 58, 0.9)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);

  ctx.strokeStyle = 'rgba(255, 228, 92, 0.95)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let y = 38; y < 512; y += 92) {
    ctx.beginPath();
    ctx.moveTo(46, y);
    ctx.lineTo(128, y + 36);
    ctx.lineTo(210, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#ff7080';
  ctx.fillRect(0, 0, 9, 512);
  ctx.fillRect(247, 0, 9, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5.5);
  tex.userData = { shared: true };
  return tex;
}

export function createSafeEscapeTexture(dirSign = -1) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(28, 224, 206, 0.18)';
  ctx.fillRect(10, 0, 236, 512);

  ctx.fillStyle = 'rgba(62, 240, 224, 0.94)';
  ctx.fillRect(8, 0, 7, 512);
  ctx.fillRect(241, 0, 7, 512);

  ctx.fillStyle = '#4bfcf0';
  ctx.strokeStyle = '#09243b';
  ctx.lineWidth = 5;
  for (let y = 110; y < 512; y += 190) {
    ctx.save();
    ctx.translate(128, y);
    if (dirSign > 0) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.moveTo(-58, 0);
    ctx.lineTo(-10, -34);
    ctx.lineTo(-10, -14);
    ctx.lineTo(54, -14);
    ctx.lineTo(54, 14);
    ctx.lineTo(-10, 14);
    ctx.lineTo(-10, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.2);
  tex.userData = { shared: true };
  return tex;
}

// ============================================================================
// DYNAMIC CONTINUOUS RIBBON TRAIL (For Silky Red Scarf & Cyan Sword Wake!)
// ============================================================================
export class DynamicRibbon3D {
  constructor({ segments = 16, widthStart = 0.42, widthEnd = 0.04, color = 0xe82e3d, opacity = 0.96, additive = false } = {}) {
    this.segments = segments;
    this.widthStart = widthStart;
    this.widthEnd = widthEnd;
    this.points = Array.from({ length: segments }, () => new THREE.Vector3());

    const vertCount = segments * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices = [];
    for (let i = 0; i < segments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geo.setIndex(indices);

    this.mat = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1 || additive,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: !additive,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  reset(x, y, z) {
    for (let i = 0; i < this.segments; i++) {
      this.points[i].set(x, y, z + i * 0.14);
    }
    this.syncGeo(0);
  }

  update(anchorX, anchorY, anchorZ, speedZ, windPhase, dt) {
    const pts = this.points;
    pts[0].set(anchorX, anchorY, anchorZ);

    // Advect ribbon smoothly behind flight direction (+Z) with organic wind flutter!
    const segStep = 0.15;
    for (let i = 1; i < this.segments; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      cur.z = prev.z + segStep;
      const follow = Math.min(1, dt * (24 - i * 0.65));
      const flutter = Math.sin(windPhase * 11.5 - i * 0.52) * (0.018 * i);
      cur.x += (prev.x + flutter - cur.x) * follow;
      cur.y += (prev.y - 0.015 + Math.cos(windPhase * 9.5 - i * 0.48) * 0.018 - cur.y) * follow;
    }
    this.syncGeo(windPhase);
  }

  syncGeo(windPhase) {
    const pos = this.geo.attributes.position.array;
    const pts = this.points;
    for (let i = 0; i < this.segments; i++) {
      const t = i / (this.segments - 1);
      const halfW = THREE.MathUtils.lerp(this.widthStart, this.widthEnd, t) * 0.5;
      const twist = Math.sin(windPhase * 7 - i * 0.4) * 0.25 * t;
      const ox = Math.cos(twist) * halfW;
      const oy = Math.sin(twist) * halfW;
      const p = pts[i];
      const idx = i * 6;
      pos[idx] = p.x - ox;
      pos[idx + 1] = p.y - oy;
      pos[idx + 2] = p.z;
      pos[idx + 3] = p.x + ox;
      pos[idx + 4] = p.y + oy;
      pos[idx + 5] = p.z;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

// ============================================================================
// HELPER: DETAILED CEL-SHADED SWORD MESH
// ============================================================================
export function createDetailedSwordMesh({
  bladeHex = 0x3ef0e0,
  coreHex = 0xeaffff,
  guardHex = 0xffd24a,
  hiltHex = 0x16243b,
  length = 1.6,
  width = 0.24,
  glow = 0.55,
} = {}) {
  const g = new THREE.Group();

  const shaftLen = length * 0.68;
  const shaftGeo = new THREE.CylinderGeometry(width * 0.38, width * 0.5, shaftLen, 4);
  shaftGeo.scale(1.35, 1, 0.34);
  const bladeMat = getMat(bladeHex, { emissive: bladeHex, emissiveIntensity: glow });
  const shaft = new THREE.Mesh(shaftGeo, bladeMat);
  shaft.position.y = shaftLen * 0.5 + 0.16;
  g.add(shaft);

  const tipLen = length * 0.32;
  const tipGeo = new THREE.ConeGeometry(width * 0.38, tipLen, 4);
  tipGeo.scale(1.35, 1, 0.34);
  const tip = new THREE.Mesh(tipGeo, bladeMat);
  tip.position.y = 0.16 + shaftLen + tipLen * 0.5;
  g.add(tip);

  const coreMat = getMat(coreHex, { emissive: coreHex, emissiveIntensity: glow + 0.35 });
  const core = new THREE.Mesh(new THREE.BoxGeometry(width * 0.26, shaftLen * 0.86, width * 0.24), coreMat);
  core.position.y = shaft.position.y;
  g.add(core);

  const guardMat = getMat(guardHex, { standard: true, metal: 0.78, rough: 0.24, emissive: guardHex, emissiveIntensity: 0.16 });
  const guardCenter = new THREE.Mesh(new THREE.OctahedronGeometry(width * 0.52, 0), guardMat);
  guardCenter.scale.set(1.3, 0.75, 0.65);
  guardCenter.position.y = 0.16;
  g.add(guardCenter);

  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.95, width * 0.26, width * 0.28), guardMat);
    wing.position.set(s * width * 0.72, 0.19, 0);
    wing.rotation.z = s * 0.32;
    g.add(wing);
  }

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(width * 0.22, 0), coreMat);
  gem.position.set(0, 0.16, width * 0.22);
  g.add(gem);

  const hiltMat = getMat(hiltHex, { standard: false });
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.16, width * 0.19, 0.32, 8), hiltMat);
  hilt.position.y = -0.02;
  g.add(hilt);

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(width * 0.24, 0), guardMat);
  pommel.position.y = -0.21;
  g.add(pommel);

  return g;
}

// ============================================================================
// 1. CEL-SHADED CHIBI SWORD COMMANDER V4 (Proper Surfing Alignment + Ink Outlines!)
// ============================================================================
export function buildCommander3D() {
  const root = new THREE.Group();

  const royalArmor = getMat(0x204782, { emissive: 0x0a1c3a, emissiveIntensity: 0.2 });
  const brightPlate = getMat(0x326ec2, { emissive: 0x0e2854, emissiveIntensity: 0.22 });
  const darkJoint = getMat(0x16243d);
  const gold = getMat(0xffcf48, { standard: true, metal: 0.78, rough: 0.24, emissive: 0xd98a12, emissiveIntensity: 0.16 });
  const cyanGlow = getMat(0x4bf7e8, { emissive: 0x3ef0e0, emissiveIntensity: 1.05 });
  const crimson = getMat(0xf03846, { emissive: 0x8f1520, emissiveIntensity: 0.28, doubleSide: true });
  const skin = getMat(0xf7d2ad);

  // --- A. Properly Centered Hovering Broadsword Mount (Tip Slicing Forward -Z, No Awkward Rear Anchor!) ---
  const mountGroup = new THREE.Group();
  mountGroup.position.y = 0.26;
  root.add(mountGroup);

  const mountSword = createDetailedSwordMesh({
    bladeHex: 0x26659e,
    coreHex: 0x70fcf0,
    guardHex: 0xffcf48,
    hiltHex: 0x182b47,
    length: 2.7,
    width: 0.52,
    glow: 0.58,
  });
  mountSword.rotation.x = -Math.PI / 2;
  // Centered neatly under boots so tip extends forward (-Z) and crossguard sits right at rear heel!
  mountSword.position.set(0, 0, 0.56);
  mountGroup.add(mountSword);

  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 1.85), cyanGlow);
    rail.position.set(s * 0.31, 0.02, -0.35);
    mountGroup.add(rail);
  }

  // --- B. Sculpted Articulated Chibi Body (Heroic Dynamic Sword-Surfing Stance!) ---
  const bodyRig = new THREE.Group();
  bodyRig.position.y = 0.34;
  root.add(bodyRig);

  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.24, 0, s * 0.16);
    const shin = addInkOutline(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.22, 6, 10), royalArmor), 1.08);
    shin.position.y = 0.24;
    const knee = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), gold);
    knee.position.set(0, 0.35, -0.12);
    const boot = addInkOutline(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.18, 6, 10), brightPlate), 1.07);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, 0.09, -0.04);
    leg.add(shin, knee, boot);
    bodyRig.add(leg);
  }

  const torso = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.64, 14), royalArmor), 1.06);
  torso.scale.set(1.05, 1, 0.78);
  torso.position.y = 0.74;
  bodyRig.add(torso);

  const chestDome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), brightPlate);
  chestDome.scale.set(1.08, 0.74, 0.84);
  chestDome.position.y = 0.82;
  bodyRig.add(chestDome);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 16), gold);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 1.01;
  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 8, 16), gold);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = 0.48;
  bodyRig.add(collarRing, waistRing);

  // Dorsal Spirit-Reactor Pack
  const pack = addInkOutline(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.24, 6, 12), brightPlate), 1.06);
  pack.scale.set(1.22, 1, 0.65);
  pack.position.set(0, 0.78, 0.31);
  const backCoreRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.036, 8, 16), gold);
  backCoreRing.position.set(0, 0.78, 0.45);
  const backCoreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), cyanGlow);
  backCoreOrb.position.set(0, 0.78, 0.45);
  bodyRig.add(pack, backCoreRing, backCoreOrb);

  const frontCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), cyanGlow);
  frontCore.scale.set(1, 1.25, 0.45);
  frontCore.position.set(0, 0.8, -0.32);
  bodyRig.add(frontCore);

  // Articulated Arms & Curved Dome Pauldrons
  let armL = null;
  let armR = null;
  for (const s of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.position.set(s * 0.49, 0.9, 0);
    armGroup.rotation.z = -s * 0.38;
    armGroup.rotation.x = s > 0 ? -0.45 : 0.12;

    const pauldron = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), brightPlate), 1.06);
    pauldron.scale.set(1.15, 0.92, 1.15);
    pauldron.position.y = 0.04;
    const pauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.036, 6, 14), gold);
    pauldronRim.rotation.x = Math.PI / 2;
    pauldronRim.position.y = -0.02;
    const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 5), cyanGlow);
    crystal.position.set(s * 0.08, 0.22, 0);
    crystal.rotation.z = -s * 0.32;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.24, 6, 10), darkJoint);
    forearm.position.y = -0.24;
    const gauntlet = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 6, 12), gold);
    gauntlet.rotation.x = Math.PI / 2;
    gauntlet.position.y = -0.34;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), royalArmor);
    hand.position.y = -0.43;

    armGroup.add(pauldron, pauldronRim, crystal, forearm, gauntlet, hand);
    bodyRig.add(armGroup);
    if (s < 0) armL = armGroup;
    else armR = armGroup;
  }

  // --- C. Sculpted Cel-Shaded Rounded Winged Helmet with Crisp Ink Outline ---
  const head = new THREE.Group();
  head.position.y = 1.5;
  bodyRig.add(head);

  const helmDome = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), royalArmor), 1.05);
  helmDome.scale.set(1.04, 0.94, 1.02);
  head.add(helmDome);

  const crownArch = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.08, 8, 18, Math.PI * 1.15), gold);
  crownArch.rotation.y = Math.PI / 2;
  crownArch.rotation.z = -0.08;
  crownArch.position.y = 0.05;
  head.add(crownArch);

  const backCyanArc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.042, 6, 14, Math.PI * 0.56), cyanGlow);
  backCyanArc.rotation.x = Math.PI / 2;
  backCyanArc.rotation.z = Math.PI * 0.22;
  backCyanArc.position.y = -0.04;
  head.add(backCyanArc);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), skin);
  chin.scale.set(0.92, 0.72, 0.85);
  chin.position.set(0, -0.22, -0.22);
  head.add(chin);

  const visorMask = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.44, 0.24, 16, 1, false, Math.PI * 0.65, Math.PI * 0.7),
    getMat(0x071122)
  );
  visorMask.position.y = -0.01;
  head.add(visorMask);

  addExpressiveEyes(head, { y: -0.01, z: 0.47, sep: 0.17, w: 0.21, h: 0.095, tilt: 0.24, mat: cyanGlow, faceDir: -1 });

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.13, 12), gold);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(s * 0.48, -0.02, 0.02);
    const earCore = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 12), cyanGlow);
    earCore.rotation.z = Math.PI / 2;
    earCore.position.set(s * 0.49, -0.02, 0.02);

    const wingHorn = createCurvedHorn(gold, 0.86, 0.12, s);
    wingHorn.position.set(s * 0.36, 0.24, 0.06);
    wingHorn.rotation.z = -s * 0.42;
    wingHorn.rotation.x = 0.22;

    const wingGem = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.22, 4, 6), cyanGlow);
    wingGem.position.set(s * 0.45, 0.44, 0.05);
    wingGem.rotation.z = -s * 0.48;

    head.add(ear, earCore, wingHorn, wingGem);
  }

  const tiara = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.54, 4), gold);
  tiara.scale.set(1.1, 1, 0.55);
  tiara.position.set(0, 0.45, -0.34);
  tiara.rotation.x = 0.25;
  const browGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), cyanGlow);
  browGem.position.set(0, 0.24, -0.49);
  head.add(tiara, browGem);

  // Crimson Neck Collar (smooth dynamic cloth ribbon attaches directly here in world space!)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 8, 16), crimson);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.07;
  bodyRig.add(collar);

  // Back Dharma Halo Ring
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 1.54, 0.42);
  root.add(haloGroup);

  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.034, 8, 24),
    getMat(0xffd24a, { standard: true, metal: 0.82, rough: 0.2, emissive: 0xffb326, emissiveIntensity: 0.55 })
  );
  haloGroup.add(haloRing);

  // Toggleable Visual 3D Armor Morph Hardpoint (Sculpted Wing-Pauldrons + Booster Ring)
  const armorOverlay = new THREE.Group();
  armorOverlay.position.y = 0.34;
  armorOverlay.visible = false;
  root.add(armorOverlay);

  const heavyShoulderMat = new THREE.MeshToonMaterial({
    color: 0xffc83d,
    gradientMap: TOON_GRADIENT,
    emissive: 0x3ef0e0,
    emissiveIntensity: 0.24,
  });
  const heavyGlowMat = new THREE.MeshBasicMaterial({ color: 0x3ef0e0 });

  for (const s of [-1, 1]) {
    const megaSh = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), heavyShoulderMat), 1.06);
    megaSh.scale.set(1.25, 0.9, 1.25);
    megaSh.position.set(s * 0.72, 1.02, 0.04);
    megaSh.rotation.z = -s * 0.28;

    const wingBlade1 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.05, 4), heavyGlowMat);
    wingBlade1.position.set(s * 1.05, 1.38, 0.32);
    wingBlade1.rotation.z = -s * 0.95;
    wingBlade1.rotation.y = -s * 0.3;

    const wingBlade2 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.78, 4), heavyShoulderMat);
    wingBlade2.position.set(s * 0.96, 1.08, 0.36);
    wingBlade2.rotation.z = -s * 1.18;
    wingBlade2.rotation.y = -s * 0.3;

    armorOverlay.add(megaSh, wingBlade1, wingBlade2);
  }
  const boosterRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 18), heavyGlowMat);
  boosterRing.position.set(0, 0.82, 0.56);
  armorOverlay.add(boosterRing);

  setCastShadow(root, true, false);

  root.userData = {
    mountGroup,
    bodyRig,
    head,
    armL,
    armR,
    haloGroup,
    armorOverlay,
    heavyShoulderMat,
    heavyGlowMat,
  };
  return root;
}

export function applyCommanderArmorVisual(commander, armorItemId) {
  const { armorOverlay, heavyShoulderMat, heavyGlowMat } = commander.userData;
  if (!armorItemId) {
    armorOverlay.visible = false;
    return;
  }
  const item = ITEM_BY_ID[armorItemId];
  armorOverlay.visible = true;
  if (item) {
    const cMain = new THREE.Color(item.color);
    const cAcc = new THREE.Color(item.accent);
    heavyShoulderMat.color.copy(cAcc);
    heavyShoulderMat.emissive.copy(cMain);
    heavyGlowMat.color.copy(cMain);
  }
}

// ============================================================================
// 2. BREAKABLE JADE-GOLD TREASURE PEDESTAL (破阵灵匣 — High Replayability!)
// ============================================================================
export function buildBreakablePedestal3D(rewardKind = 'storm') {
  const g = new THREE.Group();
  const accentHex = rewardKind === 'storm' ? 0x3ef0e0 : rewardKind === 'fusion' ? 0xb56dff : 0xffcf48;
  const jadeMat = getMat(0x21487a, { emissive: 0x0e2442, emissiveIntensity: 0.25 });
  const goldMat = getMat(0xffcf48, { standard: true, metal: 0.8, rough: 0.22 });
  const glowMat = getMat(accentHex, { emissive: accentHex, emissiveIntensity: 1.1 });

  const base = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.95, 8), jadeMat), 1.04);
  base.position.y = 0.48;
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 6, 16), goldMat);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.y = 0.96;
  const rimBot = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.07, 6, 16), goldMat);
  rimBot.rotation.x = Math.PI / 2;
  rimBot.position.y = 0.08;
  g.add(base, rimTop, rimBot);

  // Floating spinning treasure centerpiece above pedestal!
  const orbGroup = new THREE.Group();
  orbGroup.position.y = 1.65;
  if (rewardKind === 'swords') {
    const sw = createDetailedSwordMesh({ bladeHex: 0x3ef0e0, guardHex: 0xffd24a, length: 1.35, width: 0.26, glow: 0.85 });
    sw.position.y = -0.5;
    orbGroup.add(sw);
  } else {
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowMat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 6, 18), goldMat);
    halo.rotation.x = 0.8;
    orbGroup.add(crystal, halo);
  }
  g.add(orbGroup);

  const origMats = [];
  g.traverse((ch) => {
    if (ch.isMesh && !ch.userData.isOutline) {
      ch.castShadow = true;
      origMats.push([ch, ch.material]);
    }
  });
  g.userData = { orbGroup, origMats };
  return g;
}

// ============================================================================
// 3. BESPOKE CEL-SHADED 3D MODELS FOR ALL 30 CATALOG ITEMS
// ============================================================================
export function buildCatalogItem3D(itemId) {
  const item = ITEM_BY_ID[itemId] || CATALOG_ITEMS[0];
  const cMain = new THREE.Color(item.color).getHex();
  const cAcc = new THREE.Color(item.accent).getHex();
  const group = new THREE.Group();

  if (item.cat === 'main') {
    if (item.id === 'qingming') {
      const sw = createDetailedSwordMesh({ bladeHex: 0x3ef0e0, coreHex: 0xffffff, guardHex: 0xffd24a, length: 2.1, width: 0.34, glow: 0.65 });
      sw.position.y = -0.9;
      sw.rotation.z = -0.38;
      group.add(sw);
    } else if (item.id === 'liuguang') {
      for (let i = -2; i <= 2; i++) {
        const sw = createDetailedSwordMesh({ bladeHex: 0x5ce1ff, coreHex: 0xe8ffff, guardHex: 0xffbe45, length: 1.55, width: 0.22, glow: 0.6 });
        sw.position.set(i * 0.22, -0.55 + Math.abs(i) * 0.04, 0);
        sw.rotation.z = -i * 0.24;
        group.add(sw);
      }
    } else if (item.id === 'zixiao') {
      const sw = createDetailedSwordMesh({ bladeHex: 0xb56dff, coreHex: 0x67f8ff, guardHex: 0xffd24a, length: 2.15, width: 0.36, glow: 0.75 });
      sw.position.y = -0.92;
      sw.rotation.z = -0.32;
      group.add(sw);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 20), getMat(0x67f8ff, { emissive: 0x67f8ff, emissiveIntensity: 0.9 }));
      ring.rotation.x = 0.8;
      group.add(ring);
    } else if (item.id === 'chiyan') {
      const sw = createDetailedSwordMesh({ bladeHex: 0xff5a2e, coreHex: 0xffe47a, guardHex: 0xd9941c, length: 2.05, width: 0.56, glow: 0.68 });
      sw.position.y = -0.9;
      sw.rotation.z = -0.35;
      group.add(sw);
    } else {
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.08, 8, 24), getMat(0xffd24a, { standard: true, metal: 0.8, rough: 0.2, emissive: 0xffa826, emissiveIntensity: 0.45 }));
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 8, 22), getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.8 }));
      ring2.rotation.y = 0.5;
      group.add(ring1, ring2);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 4), getMat(i % 2 ? 0xffd24a : 0x3ef0e0, { emissive: i % 2 ? 0xffa826 : 0x3ef0e0, emissiveIntensity: 0.6 }));
        const a = (i * Math.PI) / 2;
        blade.position.set(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0);
        blade.rotation.z = a - Math.PI / 2;
        group.add(blade);
      }
    }
  } else if (item.cat === 'retainer') {
    const navy = getMat(0x224985);
    const trim = getMat(cAcc, { standard: true, metal: 0.8, rough: 0.22 });
    const glow = getMat(cMain, { emissive: cMain, emissiveIntensity: 1.0 });

    const body = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.58, 12), navy), 1.06);
    body.position.y = -0.22;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 6, 14), trim);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = -0.4;

    const head = new THREE.Group();
    head.position.y = 0.4;
    const dome = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), getMat(0x3166b5)), 1.06);
    dome.scale.set(1.02, 0.94, 1.0);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.36, 0.2, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      getMat(0x081326)
    );
    head.add(dome, visor);
    addExpressiveEyes(head, { y: 0.0, z: 0.39, sep: 0.13, w: 0.16, h: 0.075, tilt: 0.22, mat: glow, faceDir: 1 });

    const crest = createCurvedHorn(trim, 0.54, 0.09, 1);
    crest.position.set(0, 0.32, -0.05);
    crest.rotation.x = -0.35;
    head.add(crest);
    for (const s of [-1, 1]) {
      const earFin = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 6), glow);
      earFin.position.set(s * 0.42, 0.12, -0.05);
      earFin.rotation.z = -s * 0.65;
      head.add(earFin);
    }

    const miniSword = createDetailedSwordMesh({ bladeHex: cMain, guardHex: cAcc, length: 1.35, width: 0.22, glow: 0.68 });
    miniSword.position.set(0.54, -0.46, 0.15);
    miniSword.rotation.z = -0.28;
    group.add(body, belt, head, miniSword);
    group.userData = { swordArm: miniSword };
  } else if (item.cat === 'rune') {
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.085, 8, 8), getMat(cAcc, { standard: true, metal: 0.82, rough: 0.2, emissive: cAcc, emissiveIntensity: 0.28 }));
    const innerPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.12, 8), getMat(0x1b3c68));
    innerPlate.rotation.x = Math.PI / 2;
    const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), getMat(cMain, { emissive: cMain, emissiveIntensity: 0.95 }));
    group.add(frame, innerPlate, coreGem);
    for (let i = 0; i < 4; i++) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4), getMat(cMain, { emissive: cMain, emissiveIntensity: 0.72 }));
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      tip.position.set(Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0);
      tip.rotation.z = a - Math.PI / 2;
      group.add(tip);
    }
  } else if (item.cat === 'artifact') {
    if (item.id === 'art_hulu') {
      const bot = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), getMat(0xf4b632, { standard: true, metal: 0.76, rough: 0.22 })), 1.04);
      bot.position.y = -0.32;
      const waist = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 16), getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.9 }));
      waist.rotation.x = Math.PI / 2;
      waist.position.y = 0.14;
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), getMat(0xf4b632, { standard: true, metal: 0.76, rough: 0.22 }));
      top.position.y = 0.42;
      const stopper = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 8), getMat(0xff5b36, { emissive: 0xff5b36, emissiveIntensity: 0.72 }));
      stopper.position.y = 0.88;
      group.add(bot, waist, top, stopper);
    } else if (item.id === 'art_ta') {
      for (let t = 0; t < 4; t++) {
        const s = 1 - t * 0.18;
        const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * s, 0.42 * s, 0.28, 6), getMat(0x26528a));
        wall.position.y = -0.58 + t * 0.38;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.62 * s, 0.2, 6), getMat(0xffce45, { standard: true, metal: 0.8, rough: 0.22 }));
        roof.position.y = -0.4 + t * 0.38;
        group.add(wall, roof);
      }
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 6), getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.95 }));
      spire.position.y = 0.92;
      group.add(spire);
    } else if (item.id === 'art_leigu') {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.62, 16), getMat(0x47287a));
      drum.rotation.x = Math.PI / 2;
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.66, 16), getMat(0xffd24a, { standard: true, metal: 0.75, rough: 0.24 }));
      face.rotation.x = Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.05, 8, 20), getMat(0xb56dff, { emissive: 0xb56dff, emissiveIntensity: 0.85 }));
      group.add(drum, face, ring);
    } else if (item.id === 'art_fan') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), getMat(0xffd24a, { standard: true, metal: 0.82, rough: 0.2 }));
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.15, 0.08), getMat(0x7c2ae8, { emissive: 0x4b1594, emissiveIntensity: 0.35 }));
      cloth.position.set(0.42, 0.22, 0);
      const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), getMat(0xffd24a, { emissive: 0xffb326, emissiveIntensity: 0.72 }));
      emblem.position.set(0.42, 0.25, 0.07);
      group.add(pole, cloth, emblem);
    } else {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.14, 8), getMat(0xffce45, { standard: true, metal: 0.82, rough: 0.22 }));
      rim.rotation.x = Math.PI / 2;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.17, 20), getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.9 }));
      glass.rotation.x = Math.PI / 2;
      group.add(rim, glass);
    }
  } else if (item.cat === 'armor') {
    const chest = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.36, 0.82, 12), getMat(0x254d8a)), 1.05);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 8, 16), getMat(cAcc, { standard: true, metal: 0.8, rough: 0.22 }));
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.32;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), getMat(cMain, { emissive: cMain, emissiveIntensity: 0.95 }));
    core.position.z = 0.38;
    group.add(chest, trim, core);
    for (const s of [-1, 1]) {
      const sh = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), getMat(cMain, { emissive: cMain, emissiveIntensity: 0.22 })), 1.05);
      sh.position.set(s * 0.58, 0.28, 0);
      sh.rotation.z = -s * 0.32;
      group.add(sh);
    }
  } else {
    const mainMat = getMat(cMain, { emissive: cMain, emissiveIntensity: 0.4 });
    const accMat = getMat(cAcc, { standard: true, metal: 0.78, rough: 0.22, emissive: cAcc, emissiveIntensity: 0.25 });
    const eyeMat = getMat(0xffffff, { emissive: 0xfff3a6, emissiveIntensity: 1.2 });

    if (item.id === 'bst_yinglong') {
      const segs = [];
      for (let i = 0; i < 5; i++) {
        const r = 0.26 - i * 0.032;
        const s = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), i % 2 === 0 ? mainMat : accMat), 1.05);
        s.scale.set(1, 0.9, 1.35);
        s.position.set(Math.sin(i * 0.9) * 0.18, Math.cos(i * 0.7) * 0.1, 0.55 - i * 0.36);
        group.add(s);
        segs.push(s);
      }
      const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.26, 6, 10), mainMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.08, 0.78);
      group.add(snout);
      addExpressiveEyes(group, { y: 0.16, z: 0.76, sep: 0.12, w: 0.1, h: 0.055, tilt: 0.3, mat: eyeMat, faceDir: 1 });
      for (const s of [-1, 1]) {
        const horn = createCurvedHorn(accMat, 0.45, 0.055, s);
        horn.position.set(s * 0.14, 0.22, 0.52);
        horn.rotation.x = -0.5;
        group.add(horn);
      }
      group.userData = { dragonSegs: segs };
    } else if (item.id === 'bst_baihu' || item.id === 'bst_qilin') {
      const body = addInkOutline(new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.56, 8, 12), mainMat), 1.05);
      body.rotation.x = Math.PI / 2;
      const head = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), mainMat), 1.05);
      head.scale.set(1.06, 0.95, 1.05);
      head.position.set(0, 0.18, 0.48);
      const mane = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 6, 12), accMat);
      mane.position.set(0, 0.16, 0.34);
      const tail = createCurvedHorn(accMat, 0.65, 0.07, 1);
      tail.position.set(0, 0.06, -0.45);
      tail.rotation.x = -0.9;
      group.add(body, head, mane, tail);
      addExpressiveEyes(group, { y: 0.22, z: 0.76, sep: 0.12, w: 0.12, h: 0.06, tilt: 0.25, mat: eyeMat, faceDir: 1 });
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), accMat);
        ear.position.set(s * 0.2, 0.44, 0.42);
        ear.rotation.z = -s * 0.35;
        group.add(ear);
        if (item.id === 'bst_qilin') {
          const antler = createCurvedHorn(accMat, 0.48, 0.05, s);
          antler.position.set(s * 0.12, 0.42, 0.52);
          group.add(antler);
        }
      }
    } else {
      const body = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), mainMat), 1.05);
      body.scale.set(0.85, 0.78, 1.48);
      const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.26, 6, 10), mainMat);
      neck.position.set(0, 0.22, 0.42);
      neck.rotation.x = 0.42;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), mainMat);
      head.position.set(0, 0.36, 0.56);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 6), accMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.34, 0.78);
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5), accMat);
      crest.position.set(0, 0.52, 0.48);
      crest.rotation.x = -0.65;
      group.add(body, neck, head, beak, crest);

      let wingL = null;
      let wingR = null;
      for (const s of [-1, 1]) {
        const wg = new THREE.Group();
        wg.position.set(s * 0.24, 0.08, 0.02);
        for (let f = 0; f < 3; f++) {
          const feather = new THREE.Mesh(new THREE.ConeGeometry(0.14 - f * 0.02, 0.85 - f * 0.14, 4), f === 0 ? accMat : mainMat);
          feather.scale.set(1.2, 1, 0.25);
          feather.rotation.z = -s * (1.28 + f * 0.18);
          feather.position.set(s * (0.42 - f * 0.05), 0.05, -f * 0.16);
          wg.add(feather);
        }
        group.add(wg);
        if (s < 0) wingL = wg;
        else wingR = wg;
      }

      for (let t = -1; t <= 1; t++) {
        const plume = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.72, 4), t === 0 ? accMat : mainMat);
        plume.rotation.x = -Math.PI / 2 - 0.15;
        plume.position.set(t * 0.12, 0.04, -0.68);
        group.add(plume);
      }
      group.userData = { wingL, wingR };
    }
  }

  return group;
}

// ============================================================================
// 4. OFFSCREEN 3D THUMBNAIL BAKER & 360° TURNTABLE
// ============================================================================
export function bakeAllThumbnails() {
  const thumbs = {};
  const size = 144;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  let baker;
  try {
    baker = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return thumbs;
  }
  baker.setSize(size, size, false);
  baker.setClearColor(0x000000, 0);
  baker.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  cam.position.set(0.8, 0.9, 3.8);
  cam.lookAt(0, 0.05, 0);

  const amb = new THREE.AmbientLight(0xeef5ff, 1.5);
  const key = new THREE.DirectionalLight(0xfff0cc, 2.2);
  key.position.set(3, 5, 4);
  const rim = new THREE.DirectionalLight(0x3ef0e0, 1.4);
  rim.position.set(-4, 2, -3);
  scene.add(amb, key, rim);

  const cmd = buildCommander3D();
  cmd.rotation.y = Math.PI * 0.84;
  cmd.position.set(0, -1.08, 0);
  cmd.scale.setScalar(0.95);
  scene.add(cmd);
  baker.render(scene, cam);
  thumbs.commander = canvas.toDataURL('image/webp', 0.88);
  scene.remove(cmd);

  for (const item of CATALOG_ITEMS) {
    const model = buildCatalogItem3D(item.id);
    model.rotation.y = -0.42;
    model.rotation.x = 0.18;
    scene.add(model);
    baker.render(scene, cam);
    thumbs[item.id] = canvas.toDataURL('image/webp', 0.88);
    scene.remove(model);
  }

  cam.position.set(1.6, 3.8, 11.4);
  cam.lookAt(0, 2.8, 0);
  for (const bCfg of BOSS_ROSTER) {
    const boss = buildBoss3D(bCfg);
    boss.userData.shieldDome.visible = false;
    boss.userData.shieldWire.visible = false;
    boss.rotation.y = -0.22;
    scene.add(boss);
    baker.render(scene, cam);
    thumbs[`boss_${bCfg.id}`] = canvas.toDataURL('image/webp', 0.88);
    scene.remove(boss);
  }

  baker.dispose();
  return thumbs;
}

export class TurntableController {
  constructor(canvas) {
    this.canvas = canvas;
    this.active = false;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.rotY = -0.45;
    this.rotX = 0.18;
    this.model = null;

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, canvas.width / canvas.height, 0.1, 30);
    this.camera.position.set(0, 0.7, 3.9);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.AmbientLight(0xeef5ff, 1.45));
    const key = new THREE.DirectionalLight(0xfff0cc, 2.3);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight(0x3ef0e0, 1.6);
    rim.position.set(-3.5, 1.2, -3);
    this.scene.add(key, rim);

    const ped = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 0.96, 32),
      new THREE.MeshBasicMaterial({ color: 0x3ef0e0, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    );
    ped.rotation.x = -Math.PI / 2;
    ped.position.y = -1.02;
    this.scene.add(ped);
    this.pedestal = ped;

    this.bindInput();
  }

  bindInput() {
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.rotY += dx * 0.028;
      this.rotX = Math.max(-0.55, Math.min(0.75, this.rotX + dy * 0.014));
    });
    const up = () => { this.dragging = false; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  setItem(itemId) {
    if (this.model) this.scene.remove(this.model);
    this.model = buildCatalogItem3D(itemId);
    this.rotY = -0.4;
    this.rotX = 0.16;
    this.scene.add(this.model);
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 10 && rect.height > 10) {
      this.renderer.setSize(rect.width, rect.height, false);
      this.camera.aspect = rect.width / rect.height;
      this.camera.updateProjectionMatrix();
    }
  }

  update(dt) {
    if (!this.active || !this.model) return;
    this.t = (this.t || 0) + dt;
    if (!this.dragging) this.rotY += dt * 0.9;
    this.model.rotation.y = this.rotY;
    this.model.rotation.x = this.rotX;
    const u = this.model.userData || {};
    if (u.wingL && u.wingR) {
      const flap = Math.sin(this.t * 8.5) * 0.42;
      u.wingL.rotation.z = flap;
      u.wingR.rotation.z = -flap;
    }
    if (u.dragonSegs) {
      u.dragonSegs.forEach((seg, idx) => {
        seg.position.x = Math.sin(this.t * 6 - idx * 0.85) * 0.2;
      });
    }
    this.pedestal.rotation.z -= dt * 0.5;
    this.renderer.render(this.scene, this.camera);
  }
}

// ============================================================================
// 5. SUNLIT WHITE-JADE SKY-BRIDGE + WARM GOLDEN-HOUR CLOUDS + IMMORTAL PALACES
// ============================================================================
export function buildSkyBridgeEnvironment(scene) {
  const envGroup = new THREE.Group();
  scene.add(envGroup);

  const deckTex = createSkyBridgeDeckTexture();
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    metalness: 0.16,
    roughness: 0.54,
  });

  const jadeRail = getMat(0x527399);
  const carvedStone = getMat(0x284366);
  const darkRoof = getMat(0x1b3754);
  const bronzeGold = getMat(0xf0b940, { standard: true, metal: 0.78, rough: 0.22 });
  const cyanLineMat = getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.95 });
  const lanternGlow = getMat(0xffe48f, { emissive: 0xffbf3b, emissiveIntensity: 1.35 });

  const SEG_LEN = 26;
  const SEG_COUNT = 7;
  const BRIDGE_W = 13.4;
  const segments = [];

  // Shared static geometries across all 7 bridge segments to minimize GPU memory!
  const deckGeo = new THREE.BoxGeometry(BRIDGE_W, 0.9, SEG_LEN);
  const veinGeo = new THREE.BoxGeometry(0.08, 0.03, SEG_LEN);
  const curbGeo = new THREE.BoxGeometry(1.08, 0.38, SEG_LEN);
  const topRailGeo = new THREE.BoxGeometry(0.42, 0.18, SEG_LEN);
  const midPanelGeo = new THREE.BoxGeometry(0.18, 0.5, SEG_LEN - 0.4);
  const postGeo = new THREE.BoxGeometry(0.54, 1.36, 0.54);
  const capGeo = new THREE.BoxGeometry(0.64, 0.14, 0.64);
  const poleGeo = new THREE.BoxGeometry(0.22, 3.7, 0.22);
  const armGeo = new THREE.BoxGeometry(1.0, 0.13, 0.16);
  const lanternGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.44, 8);
  const colGeo = new THREE.BoxGeometry(1.0, 8.2, 1.0);
  const colRoofGeo = new THREE.ConeGeometry(1.35, 0.95, 4);

  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = new THREE.Group();
    seg.position.z = 22 - i * SEG_LEN;

    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.45;
    deck.receiveShadow = true;
    seg.add(deck);

    for (const xLine of [-3.15, 3.15]) {
      const vein = new THREE.Mesh(veinGeo, cyanLineMat);
      vein.position.set(xLine, 0.015, 0);
      seg.add(vein);
    }

    // Carved Celestial Slate & Gilded Bronze Balustrades (no static shadow-pass overhead!)
    for (const s of [-1, 1]) {
      const xEdge = s * (BRIDGE_W * 0.5 + 0.42);
      const curb = new THREE.Mesh(curbGeo, carvedStone);
      curb.position.set(xEdge, 0.19, 0);
      seg.add(curb);

      const topRail = new THREE.Mesh(topRailGeo, jadeRail);
      topRail.position.set(xEdge, 1.06, 0);
      seg.add(topRail);

      const midPanel = new THREE.Mesh(midPanelGeo, carvedStone);
      midPanel.position.set(xEdge, 0.62, 0);
      seg.add(midPanel);

      for (let p = 0; p < 4; p++) {
        const pz = -SEG_LEN / 2 + p * 6.5 + 1.5;
        const post = new THREE.Mesh(postGeo, jadeRail);
        post.position.set(xEdge, 0.68, pz);
        seg.add(post);

        const cap = new THREE.Mesh(capGeo, bronzeGold);
        cap.position.set(xEdge, 1.4, pz);
        seg.add(cap);
      }

      const lampPole = new THREE.Mesh(poleGeo, darkRoof);
      lampPole.position.set(xEdge + s * 0.12, 2.15, 0);
      seg.add(lampPole);

      const lampArm = new THREE.Mesh(armGeo, bronzeGold);
      lampArm.position.set(xEdge - s * 0.26, 3.92, 0);
      seg.add(lampArm);

      const lantern = new THREE.Mesh(lanternGeo, lanternGlow);
      lantern.position.set(xEdge - s * 0.65, 3.62, 0);
      seg.add(lantern);
    }

    // Grand Celestial Pagoda Columns & Sweeping Golden Suspension Chains
    if (i % 2 === 1) {
      for (const s of [-1, 1]) {
        const colX = s * (BRIDGE_W * 0.5 + 0.95);
        const col = new THREE.Mesh(colGeo, jadeRail);
        col.position.set(colX, 3.8, -4);
        seg.add(col);

        const colRoof = new THREE.Mesh(colRoofGeo, darkRoof);
        colRoof.rotation.y = Math.PI / 4;
        colRoof.position.set(colX, 8.4, -4);
        seg.add(colRoof);

        for (let c = 0; c < 2; c++) {
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 17 + c * 5, 6), bronzeGold);
          cable.position.set(colX - s * 0.15, 4.5 + c * 1.2, -4 - (c + 1) * 4.2);
          cable.rotation.x = 0.72 + c * 0.14;
          seg.add(cable);
        }
      }
    }

    envGroup.add(seg);
    segments.push(seg);
  }

  // Sunlit Dawn Azure-Gold Cloud-Sea Floor
  const cloudSeaTex = createCloudSeaTexture();
  const cloudSeaPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(250, 270),
    new THREE.MeshBasicMaterial({ map: cloudSeaTex })
  );
  cloudSeaPlane.rotation.x = -Math.PI / 2;
  cloudSeaPlane.position.set(0, -9.2, -55);
  envGroup.add(cloudSeaPlane);

  // Sculpted Golden-Rimmed Cumulus Cloud Clusters (Shared low-poly SphereGeometry for 60fps!)
  const cloudMat = getMat(0xfff5e4, { emissive: 0xe6a874, emissiveIntensity: 0.24 });
  const sharedCloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const puff = new THREE.Group();
    const side = i % 2 === 0 ? -1 : 1;
    puff.position.set(side * (14.5 + (i % 4) * 7.8), -5.6 - (i % 3) * 1.2, 16 - i * 12.5);
    for (let k = 0; k < 3; k++) {
      const r = 2.8 + ((i + k) % 3) * 1.15;
      const m = new THREE.Mesh(sharedCloudGeo, cloudMat);
      const yScale = k === 1 ? r * 0.86 : r * 0.62;
      m.scale.set(r * 1.42, yScale, r * 1.08);
      m.position.set((k - 1) * 2.45, k === 1 ? 0.95 : 0.15, (k - 1) * 0.9);
      puff.add(m);
    }
    envGroup.add(puff);
    clouds.push(puff);
  }

  // Liyue-Inspired Terraced Emerald-Jade Floating Sky Peaks, Vermilion-Gold Pagodas & Sword Monoliths
  const rockMat = getMat(0x475e7d);
  const mossTop = getMat(0x2f8a76, { emissive: 0x11362e, emissiveIntensity: 0.2 });
  const palaceWall = getMat(0xf2e3c6);
  const vermilion = getMat(0xd64236, { emissive: 0x450d08, emissiveIntensity: 0.18 });
  const tealRoof = getMat(0x1f6e78, { emissive: 0x0b2a30, emissiveIntensity: 0.18 });
  const islands = [];

  for (let i = 0; i < 12; i++) {
    const isl = new THREE.Group();
    const side = i % 2 === 0 ? -1 : 1;
    const xDist = 19.2 + (i % 3) * 7.5;
    isl.position.set(side * xDist, -3.5 + (i % 3) * 2.4, 12 - i * 16.5);

    const crag = new THREE.Mesh(new THREE.ConeGeometry(5.8, 12.2, 7), rockMat);
    crag.rotation.x = Math.PI;
    isl.add(crag);

    // Emerald moss & gilded jade plateau top
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.0, 1.1, 7), mossTop);
    plat.position.y = 5.4;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(5.75, 5.75, 0.24, 7), bronzeGold);
    rim.position.y = 5.0;
    isl.add(plat, rim);

    if (i % 3 === 0) {
      for (let t = 0; t < 3; t++) {
        const s = 1 - t * 0.2;
        const body = new THREE.Mesh(new THREE.BoxGeometry(3.4 * s, 2.0, 3.4 * s), t === 0 ? vermilion : palaceWall);
        body.position.y = 6.9 + t * 2.45;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(3.75 * s, 1.05, 4), t === 2 ? bronzeGold : tealRoof);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 8.25 + t * 2.45;
        isl.add(body, roof);
      }
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.5, 6), bronzeGold);
      finial.position.y = 14.8;
      isl.add(finial);
    } else if (i % 3 === 1) {
      const monolith = createDetailedSwordMesh({
        bladeHex: 0x3b76a8,
        coreHex: 0x52fff2,
        guardHex: 0xf4be42,
        length: 14.0,
        width: 2.15,
        glow: 0.55,
      });
      monolith.position.y = 5.6;
      monolith.rotation.z = side * 0.12;
      isl.add(monolith);
    } else {
      for (let t = 0; t < 3; t++) {
        const w = 4.0 - t * 0.55;
        const tier = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.84, w * 0.92, 2.2, 8), t % 2 === 0 ? palaceWall : vermilion);
        tier.position.y = 6.7 + t * 2.2;
        isl.add(tier);
      }
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), cyanLineMat);
      beacon.position.y = 14.2;
      isl.add(beacon);
    }

    envGroup.add(isl);
    islands.push(isl);
  }

  // Single-Draw-Call Floating Golden Spirit Motes (Soft Glowing Firefly Orbs, ~0 GPU Cost!)
  const moteCount = 68;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    motePos[i * 3] = side * (6.2 + Math.random() * 11.0);
    motePos[i * 3 + 1] = 0.6 + Math.random() * 9.5;
    motePos[i * 3 + 2] = 10 - Math.random() * 95;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 32;
  moteCanvas.height = 32;
  const mctx = moteCanvas.getContext('2d');
  const mgrad = mctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  mgrad.addColorStop(0, 'rgba(255, 252, 232, 1)');
  mgrad.addColorStop(0.4, 'rgba(255, 224, 126, 0.85)');
  mgrad.addColorStop(1, 'rgba(255, 196, 68, 0)');
  mctx.fillStyle = mgrad;
  mctx.fillRect(0, 0, 32, 32);
  const moteTex = new THREE.CanvasTexture(moteCanvas);
  moteTex.userData = { shared: true };

  const moteMat = new THREE.PointsMaterial({
    color: 0xffe48a,
    map: moteTex,
    size: 0.65,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  envGroup.add(motes);

  return {
    segments,
    clouds,
    islands,
    motes,
    cloudSeaTex,
    segLen: SEG_LEN,
    segCount: SEG_COUNT,
    bridgeWidth: BRIDGE_W,
    cyanLineMat,
  };
}

// ============================================================================
// 6. SLEEK HOLOGRAPHIC CYBER-JADE SPIRIT GATES
// ============================================================================
export function createSpiritGate3D(spec) {
  const group = new THREE.Group();
  const W = 5.65;
  const H = 3.8;

  const darkObsidian = getMat(0x1d365a);
  const frameGlowMat = new THREE.MeshBasicMaterial({ color: 0x2de6d6 });

  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, H, 0.2), darkObsidian);
    post.position.set(s * (W * 0.5), H * 0.5, 0);
    group.add(post);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, H - 0.14, 0.25), frameGlowMat);
    rail.position.set(s * (W * 0.5 - 0.11), H * 0.5, 0);
    group.add(rail);
  }

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(W + 0.22, 0.15, 0.22), darkObsidian);
  topRail.position.set(0, H, 0);
  group.add(topRail);

  const topNeon = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.085, 0.26), frameGlowMat);
  topNeon.position.set(0, H - 0.085, 0);
  group.add(topNeon);

  const curtainMat = new THREE.MeshBasicMaterial({
    color: 0x1fc9bc,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.24, H - 0.18), curtainMat);
  curtain.position.set(0, H * 0.5, 0);
  group.add(curtain);

  const floorPoolMat = new THREE.MeshBasicMaterial({
    color: 0x2de6d6,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const floorPool = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.15, 1.3), floorPoolMat);
  floorPool.rotation.x = -Math.PI / 2;
  floorPool.position.set(0, 0.03, 0.22);
  group.add(floorPool);

  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 360;
  const tex = new THREE.CanvasTexture(signCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const signPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W - 0.34, H - 0.32),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  signPlane.position.set(0, H * 0.5, 0.06);
  group.add(signPlane);

  let preview3D = null;
  if (spec.itemId) {
    preview3D = buildCatalogItem3D(spec.itemId);
    preview3D.scale.setScalar(0.95);
    preview3D.position.set(0, 1.98, 0.48);
    preview3D.rotation.y = 0.48;
    group.add(preview3D);
  }

  group.userData = {
    frameGlowMat,
    curtainMat,
    floorPoolMat,
    signCanvas,
    signTex: tex,
    preview3D,
  };

  updateSpiritGateVisual(group, spec);
  return group;
}

export function updateSpiritGateVisual(gateGroup, spec) {
  const { frameGlowMat, curtainMat, floorPoolMat, signCanvas, signTex } = gateGroup.userData;
  const ctx = signCanvas.getContext('2d');
  ctx.clearRect(0, 0, signCanvas.width, signCanvas.height);

  const isNeg = spec.kind === 'math' && spec.val < 0;
  const isItem = spec.kind === 'item';
  const themeHex = isItem ? '#ffd24a' : isNeg ? '#ff445a' : '#2de6d6';
  const colorNum = isItem ? 0xffc83d : isNeg ? 0xff3b52 : 0x1fc9bc;

  frameGlowMat.color.setHex(colorNum);
  curtainMat.color.setHex(colorNum);
  floorPoolMat.color.setHex(colorNum);

  // Subtle dark frosted inner backing so white text stays ultra-crisp against sunlit white-jade bridge!
  ctx.fillStyle = isNeg ? 'rgba(65, 10, 20, 0.42)' : isItem ? 'rgba(32, 24, 10, 0.42)' : 'rgba(8, 36, 52, 0.42)';
  ctx.fillRect(14, 14, 484, 332);

  ctx.strokeStyle = themeHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(14, 14, 484, 332);

  ctx.strokeStyle = themeHex;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(34, 142);
  ctx.lineTo(54, 180);
  ctx.lineTo(34, 218);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(478, 142);
  ctx.lineTo(458, 180);
  ctx.lineTo(478, 218);
  ctx.stroke();

  ctx.fillStyle = 'rgba(7, 18, 34, 0.9)';
  ctx.beginPath();
  ctx.roundRect(118, 24, 276, 52, 10);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = themeHex;
  ctx.stroke();

  ctx.fillStyle = themeHex;
  ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.headerText, 256, 51);

  if (isItem) {
    ctx.fillStyle = 'rgba(7, 18, 34, 0.9)';
    ctx.beginPath();
    ctx.roundRect(62, 266, 388, 56, 10);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 210, 74, 0.78)';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(spec.titleText, 256, 295);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 14;
    ctx.font = '900 88px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(spec.titleText, 256, 182);
    ctx.shadowBlur = 0;

    const totalPips = spec.hitsNeeded || 3;
    const curHits = spec.hitProgress || 0;
    const pipW = 42;
    const gap = 14;
    const startX = 256 - (totalPips * pipW + (totalPips - 1) * gap) / 2;
    for (let i = 0; i < totalPips; i++) {
      ctx.fillStyle = i < curHits ? '#ffd24a' : 'rgba(255,255,255,0.3)';
      ctx.fillRect(startX + i * (pipW + gap), 270, pipW, 11);
    }

    ctx.fillStyle = isNeg ? '#ffd6dc' : '#d6fffb';
    ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(isNeg ? '射击逆转吉门' : '射击继续增幅', 256, 314);
  }

  signTex.needsUpdate = true;
}

// ============================================================================
// 7. CEL-SHADED SCULPTED ENEMIES WITH INK OUTLINES & ARTICULATED LIMBS
// ============================================================================
export function buildEnemy3D(kind) {
  const g = new THREE.Group();
  const darkIron = getMat(0x263147);
  const gunmetal = getMat(0x3a4a66);
  const crimson = getMat(0xe83b4e, { emissive: 0x6b101b, emissiveIntensity: 0.28 });
  const bronze = getMat(0xf2ba42, { standard: true, metal: 0.78, rough: 0.24 });
  const eyeGlow = getMat(0xffdc56, { emissive: 0xffbf2e, emissiveIntensity: 1.25 });
  const magmaGlow = getMat(0xff6b2e, { emissive: 0xff4b1a, emissiveIntensity: 1.15 });

  let legL = null;
  let legR = null;
  let armL = null;
  let armR = null;
  let spiderLegs = null;
  let haloSpin = null;

  if (kind === 'crawler') {
    const violet = getMat(0x8838f0, { emissive: 0x3b1270, emissiveIntensity: 0.3 });
    const magentaGlow = getMat(0xff4df2, { emissive: 0xff36e8, emissiveIntensity: 1.2 });

    const cephalon = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), violet), 1.06);
    cephalon.scale.set(1.15, 0.72, 1.05);
    cephalon.position.set(0, 0.5, 0.14);

    const abdomen = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), darkIron), 1.05);
    abdomen.scale.set(1.08, 0.78, 1.28);
    abdomen.position.set(0, 0.58, -0.42);

    const reactor = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), magentaGlow);
    reactor.position.set(0, 0.82, -0.42);
    g.add(cephalon, abdomen, reactor);

    addExpressiveEyes(g, { y: 0.52, z: 0.52, sep: 0.16, w: 0.12, h: 0.08, tilt: 0.25, mat: eyeGlow, faceDir: 1 });
    const midEye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), magentaGlow);
    midEye.position.set(0, 0.62, 0.54);
    g.add(midEye);

    for (const s of [-1, 1]) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), bronze);
      fang.rotation.x = Math.PI * 0.78;
      fang.position.set(s * 0.14, 0.34, 0.58);
      g.add(fang);
    }

    spiderLegs = [];
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const lg = new THREE.Group();
        lg.position.set(s * 0.4, 0.44, 0.24 - k * 0.34);
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.34, 4, 8), darkIron);
        upper.position.set(s * 0.2, 0.08, 0);
        upper.rotation.z = s * 1.15;
        const lower = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.48, 6), violet);
        lower.position.set(s * 0.44, -0.18, 0);
        lower.rotation.z = s * 0.22;
        lg.add(upper, lower);
        g.add(lg);
        spiderLegs.push({ group: lg, side: s, idx: k });
      }
    }
  } else if (kind === 'heavy') {
    const torso = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.48, 1.05, 12), darkIron), 1.05);
    torso.scale.set(1.15, 1, 0.85);
    torso.position.y = 1.24;

    const chestArmor = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 10), crimson), 1.04);
    chestArmor.scale.set(1.12, 0.76, 0.82);
    chestArmor.position.y = 1.38;

    const furnaceRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 14), bronze);
    furnaceRing.position.set(0, 1.36, 0.52);
    const furnaceCore = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), magmaGlow);
    furnaceCore.position.set(0, 1.36, 0.5);
    g.add(torso, chestArmor, furnaceRing, furnaceCore);

    const head = new THREE.Group();
    head.position.set(0, 2.08, 0.08);
    const cranium = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), crimson), 1.05);
    cranium.scale.set(1.04, 0.95, 1.02);
    const jawMask = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 0.34, 10), darkIron);
    jawMask.position.set(0, -0.2, 0.14);
    const faceDark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.4, 0.22, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      getMat(0x110b12)
    );
    faceDark.position.y = 0.02;
    const helmRidge = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14, Math.PI), bronze);
    helmRidge.rotation.y = Math.PI / 2;
    helmRidge.position.y = 0.08;
    head.add(cranium, jawMask, faceDark, helmRidge);
    addExpressiveEyes(head, { y: 0.04, z: 0.43, sep: 0.15, w: 0.19, h: 0.09, tilt: 0.34, mat: eyeGlow, faceDir: 1 });

    for (const s of [-1, 1]) {
      const horn = createCurvedHorn(bronze, 0.85, 0.12, s);
      horn.position.set(s * 0.34, 0.18, 0.05);
      horn.rotation.z = -s * 0.65;
      horn.rotation.x = 0.25;
      head.add(horn);
    }
    g.add(head);

    for (const s of [-1, 1]) {
      const ag = new THREE.Group();
      ag.position.set(s * 0.88, 1.56, 0);

      const sh = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), crimson), 1.05);
      sh.rotation.z = -s * 0.35;
      const shRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 6, 14), bronze);
      shRim.rotation.x = Math.PI / 2;
      shRim.rotation.y = -s * 0.35;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), bronze);
      spike.position.set(s * 0.22, 0.34, 0);
      spike.rotation.z = -s * 0.48;

      const bicep = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.46, 6, 10), gunmetal);
      bicep.position.y = -0.34;
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), darkIron);
      fist.position.set(0, -0.68, 0.12);
      ag.add(sh, shRim, spike, bicep, fist);

      if (s > 0) {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 8), darkIron);
        shaft.rotation.x = Math.PI * 0.36;
        shaft.position.set(0.05, -0.58, 0.65);
        const axeBlade = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 4), magmaGlow);
        axeBlade.scale.set(0.24, 1, 1.25);
        axeBlade.position.set(0.05, -0.25, 1.32);
        axeBlade.rotation.x = Math.PI * 0.85;
        ag.add(shaft, axeBlade);
      }

      g.add(ag);
      if (s < 0) armL = ag;
      else armR = ag;

      const lg = new THREE.Group();
      lg.position.set(s * 0.38, 0.72, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 6, 10), darkIron);
      thigh.position.y = -0.32;
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), bronze);
      knee.position.set(0, -0.36, 0.18);
      lg.add(thigh, knee);
      g.add(lg);
      if (s < 0) legL = lg;
      else legR = lg;
    }
  } else if (kind === 'jadeCarrier') {
    const goldMat = getMat(0xffcf45, { standard: true, metal: 0.76, rough: 0.22, emissive: 0xc27d0e, emissiveIntensity: 0.26 });
    const cyan = getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 1.1 });

    const belly = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12), goldMat), 1.05);
    belly.scale.set(1.08, 0.92, 1.0);
    belly.position.y = 0.72;

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.075, 8, 16), crimson);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.06;

    const head = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), goldMat), 1.05);
    head.position.set(0, 1.32, 0.08);
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.37, 0.22, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      getMat(0x0b1d36)
    );
    face.position.set(0, 1.32, 0.08);
    g.add(belly, collar, head, face);

    addExpressiveEyes(g, { y: 1.34, z: 0.48, sep: 0.14, w: 0.16, h: 0.08, tilt: -0.15, mat: cyan, faceDir: 1 });

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 8), cyan);
      ear.position.set(s * 0.28, 1.68, 0.05);
      ear.rotation.z = -s * 0.38;
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), darkIron);
      foot.position.set(s * 0.28, 0.18, 0);
      g.add(ear, foot);
      if (s < 0) legL = foot;
      else legR = foot;
    }

    haloSpin = new THREE.Group();
    haloSpin.position.set(0, 1.92, 0);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), cyan);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.045, 6, 18), goldMat);
    ring.rotation.x = Math.PI / 2;
    haloSpin.add(orb, ring);
    g.add(haloSpin);
  } else {
    const torso = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 0.62, 12), darkIron), 1.06);
    torso.scale.set(1.06, 1, 0.82);
    torso.position.y = 0.84;

    const chestPlate = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), gunmetal);
    chestPlate.scale.set(1.08, 0.72, 0.86);
    chestPlate.position.y = 0.94;

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), magmaGlow);
    core.position.set(0, 0.92, 0.31);
    g.add(torso, chestPlate, core);

    const head = new THREE.Group();
    head.position.set(0, 1.44, 0.06);
    const dome = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 12), crimson), 1.06);
    dome.scale.set(1.04, 0.92, 1.02);
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.24, 10), darkIron);
    jaw.position.set(0, -0.18, 0.1);
    const visorBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.31, 0.16, 12, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      getMat(0x100b14)
    );
    visorBand.position.y = 0.01;
    const mohawk = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 12, Math.PI), bronze);
    mohawk.rotation.y = Math.PI / 2;
    mohawk.position.y = 0.06;
    head.add(dome, jaw, visorBand, mohawk);
    addExpressiveEyes(head, { y: 0.02, z: 0.34, sep: 0.12, w: 0.14, h: 0.07, tilt: 0.3, mat: eyeGlow, faceDir: 1 });

    for (const s of [-1, 1]) {
      const horn = createCurvedHorn(bronze, 0.42, 0.065, s);
      horn.position.set(s * 0.24, 0.16, 0.04);
      horn.rotation.z = -s * 0.55;
      head.add(horn);
    }
    g.add(head);

    for (const s of [-1, 1]) {
      const ag = new THREE.Group();
      ag.position.set(s * 0.46, 1.04, 0);
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), crimson);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 4, 8), darkIron);
      arm.position.y = -0.2;
      const saber = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.72, 4), magmaGlow);
      saber.position.set(0, -0.34, 0.34);
      saber.rotation.x = Math.PI * 0.44;
      ag.add(pauldron, arm, saber);
      g.add(ag);
      if (s < 0) armL = ag;
      else armR = ag;

      const lg = new THREE.Group();
      lg.position.set(s * 0.2, 0.52, 0);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 4, 8), darkIron);
      leg.position.y = -0.24;
      const shinPad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), crimson);
      shinPad.position.set(0, -0.24, 0.08);
      lg.add(leg, shinPad);
      g.add(lg);
      if (s < 0) legL = lg;
      else legR = lg;
    }
  }

  if (kind === 'soldier' || kind === 'heavy') {
    g.rotation.x = 0.12;
  }

  const origMats = [];
  g.traverse((ch) => {
    if (ch.isMesh && !ch.userData.isOutline) {
      ch.castShadow = true;
      origMats.push([ch, ch.material]);
    }
  });
  g.userData = { legL, legR, armL, armR, spiderLegs, haloSpin, origMats };
  return g;
}

export function setEnemyFlash(mesh, flashing) {
  const list = mesh.userData.origMats;
  if (!list) return;
  for (let i = 0; i < list.length; i++) {
    list[i][0].material = flashing ? HIT_FLASH_MAT : list[i][1];
  }
}

// ============================================================================
// 8. THREE UNIQUELY SCULPTED CEL-SHADED 3-CORE BOSSES
// ============================================================================
export function buildBoss3D(bossCfg) {
  const g = new THREE.Group();
  const armorMat = getMat(bossCfg.primary);
  const trimMat = getMat(bossCfg.trim, { standard: true, metal: 0.8, rough: 0.22, emissive: bossCfg.trim, emissiveIntensity: 0.34 });
  const coreMat = getMat(bossCfg.core, { emissive: bossCfg.core, emissiveIntensity: 1.3 });
  const goldCoreMat = getMat(0xffd24a, { standard: true, metal: 0.65, rough: 0.18, emissive: 0xffa826, emissiveIntensity: 1.2 });

  const torso = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.15, 2.55, 14), armorMat), 1.03);
  torso.scale.set(1.12, 1, 0.82);
  torso.position.y = 2.65;
  const chestDome = new THREE.Mesh(new THREE.SphereGeometry(1.68, 16, 12), armorMat);
  chestDome.scale.set(1.18, 0.78, 0.85);
  chestDome.position.y = 3.05;
  const waistBelt = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.18, 8, 18), trimMat);
  waistBelt.rotation.x = Math.PI / 2;
  waistBelt.position.y = 1.55;
  g.add(torso, chestDome, waistBelt);

  const shieldCoreNodes = [];
  for (const [idx, cx, cy, cz] of [
    [0, -2.25, 2.2, 1.32],
    [1, 0, 2.68, 1.48],
    [2, 2.25, 2.2, 1.32],
  ]) {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.54, 1), idx === 1 ? coreMat : goldCoreMat);
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.11, 8, 18), trimMat);
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.06, 8, 16), goldCoreMat);
    cg.add(orb, ringOuter, ringInner);
    g.add(cg);
    shieldCoreNodes.push({ group: cg, ringOuter, ringInner, localX: cx });
  }

  const head = new THREE.Group();
  head.position.set(0, 4.45, 0.25);
  g.add(head);

  if (bossCfg.id === 'minglong') {
    const skull = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.88, 16, 12), armorMat), 1.04);
    skull.scale.set(1.05, 0.88, 1.35);
    const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.9, 8, 12), armorMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.14, 0.95);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 6), trimMat);
    jaw.rotation.x = Math.PI * 0.56;
    jaw.position.set(0, -0.44, 0.88);
    head.add(skull, snout, jaw);
    addExpressiveEyes(head, { y: 0.08, z: 0.98, sep: 0.42, w: 0.42, h: 0.18, tilt: 0.34, mat: coreMat, faceDir: 1 });
    for (const s of [-1, 1]) {
      const drHorn = createCurvedHorn(trimMat, 2.0, 0.2, s);
      drHorn.position.set(s * 0.62, 0.42, -0.1);
      drHorn.rotation.z = -s * 0.42;
      drHorn.rotation.x = -0.38;
      head.add(drHorn);

      for (let w = 0; w < 3; w++) {
        const wingPin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 3.8 - w * 0.6, 4), w === 0 ? trimMat : coreMat);
        wingPin.position.set(s * (2.8 + w * 0.5), 4.2 - w * 0.55, -1.1);
        wingPin.rotation.z = -s * (0.95 + w * 0.24);
        g.add(wingPin);
      }
    }
  } else {
    const skull = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.92, 18, 14), armorMat), 1.04);
    skull.scale.set(1.05, 0.96, 1.02);
    const jawMask = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.52, 0.62, 10), trimMat);
    jawMask.position.set(0, -0.42, 0.24);
    const visorRecess = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.82, 0.44, 16, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      getMat(0x0b0810)
    );
    visorRecess.position.y = 0.05;
    const crownCrest = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.25, 4), trimMat);
    crownCrest.position.set(0, 0.98, 0.32);
    head.add(skull, jawMask, visorRecess, crownCrest);
    addExpressiveEyes(head, { y: 0.06, z: 0.88, sep: 0.32, w: 0.38, h: 0.16, tilt: 0.36, mat: coreMat, faceDir: 1 });

    for (const s of [-1, 1]) {
      const horn = createCurvedHorn(trimMat, 2.05, 0.24, s);
      horn.position.set(s * 0.72, 0.44, 0.06);
      horn.rotation.z = -s * 0.52;
      head.add(horn);
    }

    if (bossCfg.id === 'xiuluo') {
      const asuraWheel = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.14, 8, 28), goldCoreMat);
      asuraWheel.position.set(0, 3.6, -1.25);
      g.add(asuraWheel);
    }
  }

  const bossArms = [];
  for (const s of [-1, 1]) {
    const ag = new THREE.Group();
    ag.position.set(s * 2.45, 3.45, 0.1);

    const pauldron = addInkOutline(new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), trimMat), 1.04);
    pauldron.scale.set(1.15, 0.92, 1.2);
    pauldron.rotation.z = -s * 0.32;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.3, 8, 12), armorMat);
    arm.position.set(s * 0.1, -1.05, 0.2);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.45, 5), coreMat);
    claw.rotation.x = Math.PI * 0.55;
    claw.position.set(s * 0.1, -1.75, 0.85);
    ag.add(pauldron, arm, claw);
    g.add(ag);
    bossArms.push(ag);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.0, 8, 12), armorMat);
    leg.position.set(s * 0.95, 0.78, 0);
    g.add(leg);
  }

  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(4.2, 2),
    new THREE.MeshStandardMaterial({
      color: 0x3ef0e0,
      emissive: 0x22b8cf,
      emissiveIntensity: 0.52,
      transparent: true,
      opacity: 0.2,
    })
  );
  shieldDome.position.y = 2.65;
  g.add(shieldDome);

  const shieldWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(4.23, 1),
    new THREE.MeshBasicMaterial({ color: 0x8afcf4, wireframe: true, transparent: true, opacity: 0.45 })
  );
  shieldWire.position.y = 2.65;
  g.add(shieldWire);

  setCastShadow(g, true, false);
  shieldDome.castShadow = false;
  shieldWire.castShadow = false;

  g.userData = { shieldCoreNodes, shieldDome, shieldWire, bossArms };
  return g;
}
