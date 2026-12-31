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
       outgoingLight += vec3(0.64, 0.88, 0.98) * sfRim * 0.21;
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

// ============================================================================
// PRO ENGINE STATIC BATCHING & INSTANCED GEOMETRY MERGER (26x FEWER DRAW CALLS!)
// ============================================================================
const TOON_VERTEX_MAT = new THREE.MeshToonMaterial({
  color: 0xffffff,
  vertexColors: true,
  gradientMap: TOON_GRADIENT,
});
applyStylizedRimShader(TOON_VERTEX_MAT);
TOON_VERTEX_MAT.userData.shared = true;

const BASIC_VERTEX_MAT = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  vertexColors: true,
});
BASIC_VERTEX_MAT.userData.shared = true;

function bakeMatColor(mat) {
  const c = mat && mat.color ? mat.color.clone() : new THREE.Color(0xffffff);
  if (mat && mat.emissive && mat.emissiveIntensity) {
    const k = Math.min(0.85, mat.emissiveIntensity * 0.65);
    c.r = Math.min(1, c.r + mat.emissive.r * k);
    c.g = Math.min(1, c.g + mat.emissive.g * k);
    c.b = Math.min(1, c.b + mat.emissive.b * k);
  }
  return c;
}

function mergeEntriesToGeometry(entries, bakeColor = false) {
  let totalVerts = 0;
  for (let i = 0; i < entries.length; i++) {
    const g = entries[i].geo;
    totalVerts += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = bakeColor ? new Float32Array(totalVerts * 3) : null;

  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const normMat = new THREE.Matrix3();
  let offset = 0;

  for (let i = 0; i < entries.length; i++) {
    const { geo, matrix, color } = entries[i];
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const idx = geo.index;
    const count = idx ? idx.count : posAttr.count;
    normMat.getNormalMatrix(matrix);

    const cr = color ? color.r : 1;
    const cg = color ? color.g : 1;
    const cb = color ? color.b : 1;

    for (let k = 0; k < count; k++) {
      const vi = idx ? idx.getX(k) : k;
      tmpV.fromBufferAttribute(posAttr, vi).applyMatrix4(matrix);
      const o3 = offset * 3;
      positions[o3] = tmpV.x;
      positions[o3 + 1] = tmpV.y;
      positions[o3 + 2] = tmpV.z;

      if (normAttr) {
        tmpN.fromBufferAttribute(normAttr, vi).applyMatrix3(normMat).normalize();
        normals[o3] = tmpN.x;
        normals[o3 + 1] = tmpN.y;
        normals[o3 + 2] = tmpN.z;
      } else {
        normals[o3] = 0;
        normals[o3 + 1] = 1;
        normals[o3 + 2] = 0;
      }

      if (colors) {
        colors[o3] = cr;
        colors[o3 + 1] = cg;
        colors[o3 + 2] = cb;
      }
      offset += 1;
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  merged.computeBoundingSphere();
  merged.userData = { shared: true };
  return merged;
}

function batchStaticGroup(group) {
  group.updateMatrixWorld(true);
  const invRoot = group.matrixWorld.clone().invert();
  const keepDirect = [];
  const toonOpaque = [];
  const byMat = new Map();
  const disposeLater = [];
  const tmpM = new THREE.Matrix4();

  group.traverse((ch) => {
    if (!ch.isMesh || !ch.geometry) return;
    const mat = ch.material;
    tmpM.multiplyMatrices(invRoot, ch.matrixWorld);

    // Keep shadow-receiving or textured meshes (e.g. bridge deck, scrolling waterfalls) standalone
    if (ch.receiveShadow || (mat && mat.map)) {
      keepDirect.push({ mesh: ch, matrix: tmpM.clone() });
      return;
    }

    if (!ch.geometry.userData?.shared) {
      disposeLater.push(ch.geometry);
    }

    if (
      mat &&
      (mat.isMeshToonMaterial || mat.isMeshStandardMaterial) &&
      !mat.transparent &&
      (mat.opacity ?? 1) >= 0.99 &&
      (mat.emissiveIntensity || 0) <= 1.4
    ) {
      toonOpaque.push({
        geo: ch.geometry,
        matrix: tmpM.clone(),
        color: bakeMatColor(mat),
      });
    } else if (mat) {
      let list = byMat.get(mat);
      if (!list) {
        list = [];
        byMat.set(mat, list);
      }
      list.push({ geo: ch.geometry, matrix: tmpM.clone() });
    }
  });

  // Clear child hierarchy & rebuild with batched meshes
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }

  for (const { mesh, matrix } of keepDirect) {
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.matrix.copy(matrix);
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    group.add(mesh);
  }

  if (toonOpaque.length > 0) {
    const geo = mergeEntriesToGeometry(toonOpaque, true);
    group.add(new THREE.Mesh(geo, TOON_VERTEX_MAT));
  }

  for (const [mat, list] of byMat.entries()) {
    const geo = mergeEntriesToGeometry(list, false);
    group.add(new THREE.Mesh(geo, mat));
  }

  for (let i = 0; i < disposeLater.length; i++) {
    disposeLater[i].dispose();
  }
  return group;
}

// Soft Ground Blob Shadow (1 shared texture + 1 shared disc geometry -> 1 Draw Call for ALL shadows!)
let _shadowDiscGeo = null;
let _shadowDiscMat = null;
export function getGroundShadowAsset() {
  if (!_shadowDiscGeo) {
    _shadowDiscGeo = new THREE.PlaneGeometry(2, 2);
    _shadowDiscGeo.rotateX(-Math.PI / 2);
    _shadowDiscGeo.userData = { shared: true };
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(8, 18, 32, 0.46)');
    g.addColorStop(0.58, 'rgba(8, 18, 32, 0.22)');
    g.addColorStop(1, 'rgba(8, 18, 32, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.userData = { shared: true };
    _shadowDiscMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    _shadowDiscMat.userData.shared = true;
  }
  return { geometry: _shadowDiscGeo, material: _shadowDiscMat };
}

export function createGroundShadowMesh(radius = 0.85) {
  const { geometry, material } = getGroundShadowAsset();
  const m = new THREE.Mesh(geometry, material);
  m.position.y = 0.032;
  m.scale.setScalar(radius);
  m.userData.isShadow = true;
  return m;
}

// Single-Draw-Call Instanced Flying Sword Asset (36 Swords = 1 Draw Call instead of 324!)
export function buildInstancedSwordAsset() {
  const src = new THREE.Group();
  const blade = createDetailedSwordMesh({
    bladeHex: 0x24b4dc,
    coreHex: 0x9efeff,
    guardHex: 0xf2b52c,
    hiltHex: 0x162945,
    length: 1.55,
    width: 0.25,
    glow: 0.24,
  });
  blade.rotation.x = -Math.PI / 2;
  src.add(blade);
  src.updateMatrixWorld(true);

  const entries = [];
  src.traverse((ch) => {
    if (ch.isMesh && ch.geometry) {
      entries.push({
        geo: ch.geometry,
        matrix: ch.matrixWorld.clone(),
        color: bakeMatColor(ch.material),
      });
    }
  });
  const geometry = mergeEntriesToGeometry(entries, true);
  src.traverse((ch) => {
    if (ch.isMesh && ch.geometry && !ch.geometry.userData?.shared) ch.geometry.dispose();
  });

  const material = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: TOON_GRADIENT,
    emissive: new THREE.Color(0x1da8c8),
    emissiveIntensity: 0.22,
  });
  applyStylizedRimShader(material);
  material.userData.shared = true;
  return { geometry, material };
}

// Single-Draw-Call Instanced Projectile Geometries (160 Projectiles = 2-3 Draw Calls, ultra-lean triangles!)
export function buildInstancedProjectileAssets() {
  const makeEntry = (geo, pos, rot, scale = [1, 1, 1]) => {
    const obj = new THREE.Object3D();
    obj.position.set(...pos);
    obj.rotation.set(...rot);
    obj.scale.set(...scale);
    obj.updateMatrix();
    return { geo, matrix: obj.matrix.clone() };
  };

  // 1. White Luminous Blade Core Tip (8 tris)
  const tipG = new THREE.ConeGeometry(0.14, 0.92, 4);
  const coreGeo = mergeEntriesToGeometry([makeEntry(tipG, [0, 0, -0.35], [-Math.PI / 2, 0, 0])], false);
  tipG.dispose();

  // 2. Colored Sword-Qi Tail + Crescent Shock-Arc (lean 44 tris total -> 3× lighter!)
  const tailG = new THREE.ConeGeometry(0.2, 2.3, 4);
  const arcG = new THREE.TorusGeometry(0.46, 0.065, 3, 6, Math.PI * 0.72);
  const auraGeo = mergeEntriesToGeometry(
    [
      makeEntry(tailG, [0, 0, 1.05], [Math.PI / 2, 0, 0]),
      makeEntry(arcG, [0, 0, -0.05], [-Math.PI / 2, 0, Math.PI * 0.14]),
    ],
    false
  );
  tailG.dispose();
  arcG.dispose();

  // 3. Spinning Chakra Wheel Ring (outer + inner merged)
  const wOutG = new THREE.TorusGeometry(0.58, 0.095, 4, 10);
  const wInG = new THREE.TorusGeometry(0.36, 0.05, 3, 8);
  const wheelGeo = mergeEntriesToGeometry(
    [
      makeEntry(wOutG, [0, 0, 0], [Math.PI / 2, 0, 0]),
      makeEntry(wInG, [0, 0, 0], [Math.PI / 2, 0, 0]),
    ],
    false
  );
  wOutG.dispose();
  wInG.dispose();

  return { coreGeo, auraGeo, wheelGeo };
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
// GLSL SUNLIT GUOFENG XIANXIA SKY DOME + PANORAMIC SKY VISTA BACKDROP
// ============================================================================
export function createXianxiaSkyDome(scene) {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x2c7dd4) },
      uMidColor: { value: new THREE.Color(0x76bbee) },
      uHorizonColor: { value: new THREE.Color(0xe6f2ec) },
      uSunDir: { value: new THREE.Vector3(0.32, 0.34, -0.88).normalize() },
      uSunColor: { value: new THREE.Color(0xfff9e6) },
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
        float h = clamp(dir.y * 1.45 + 0.14, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.38, h));
        col = mix(col, uTopColor, smoothstep(0.32, 0.92, h));
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 12.0) * 0.35;
        col += vec3(1.0, 0.99, 0.94) * pow(sunAmt, 160.0) * 0.72;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(160, 24, 16), skyMat);
  dome.renderOrder = -2;
  scene.add(dome);

  // Curved Wide Panoramic Xianxia Sky & Distant Misty Mountains Vista (Liyue / Shinkai Daylight!)
  let vistaMat = null;
  const imgEl = typeof document !== 'undefined' ? document.getElementById('skyVistaImg') : null;
  if (imgEl) {
    const vistaTex = new THREE.Texture(imgEl);
    vistaTex.colorSpace = THREE.SRGBColorSpace;
    vistaTex.wrapS = THREE.ClampToEdgeWrapping;
    vistaTex.wrapT = THREE.ClampToEdgeWrapping;
    vistaTex.minFilter = THREE.LinearFilter;
    vistaTex.generateMipmaps = false;
    vistaTex.userData = { shared: true };
    const markReady = () => {
      if (imgEl.naturalWidth > 0) vistaTex.needsUpdate = true;
    };
    if (imgEl.complete && imgEl.naturalWidth > 0) markReady();
    else imgEl.addEventListener('load', markReady, { once: true });

    vistaMat = new THREE.MeshBasicMaterial({
      map: vistaTex,
      color: 0xffffff,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    // Sweeps 200° across the forward horizon (-Z) and both flanks without pole distortion
    const vistaGeo = new THREE.CylinderGeometry(136, 136, 102, 40, 1, true, Math.PI * 0.44, Math.PI * 1.12);
    const vistaArc = new THREE.Mesh(vistaGeo, vistaMat);
    vistaArc.position.set(0, 14, -4);
    vistaArc.renderOrder = -1;
    scene.add(vistaArc);
  }

  return { dome, skyMat, vistaMat };
}

// ============================================================================
// ULTRA-CLEAN MATTE CELADON-SLATE IMPERIAL BRIDGE DECK & SUNLIT JADE LAKE SEA
// ============================================================================
function createSkyBridgeDeckTexture() {
  const W = 512;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Calm, spotless matte slate-stone surface (soft center highlight, subtle curb vignette for maximum readability)
  const baseGrad = ctx.createLinearGradient(0, 0, W, 0);
  baseGrad.addColorStop(0, '#2a3544');
  baseGrad.addColorStop(0.11, '#394657');
  baseGrad.addColorStop(0.5, '#485668');
  baseGrad.addColorStop(0.89, '#394657');
  baseGrad.addColorStop(1, '#2a3544');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle fine stone micro-grain (calm natural surface feel, zero noisy stripes)
  for (let i = 0; i < 620; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 1 + Math.random() * 2.2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.022)' : 'rgba(10, 18, 28, 0.04)';
    ctx.fillRect(x, y, r, r);
  }

  // Ultra-subtle architectural stone expansion joints (clean rhythm without grid clutter)
  for (let y = 0; y < H; y += 256) {
    ctx.strokeStyle = 'rgba(14, 22, 34, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(W - 24, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(215, 232, 248, 0.06)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(24, y + 2);
    ctx.lineTo(W - 24, y + 2);
    ctx.stroke();
  }

  // Sleek Recessed Stone Curbs + Crisp Minimal Warm-Gold Border Line (Clean & Refined!)
  for (const [edgeX, innerLineX] of [[0, 26], [W - 24, W - 28]]) {
    ctx.fillStyle = '#202a38';
    ctx.fillRect(edgeX, 0, 24, H);
    ctx.fillStyle = 'rgba(240, 200, 102, 0.72)';
    ctx.fillRect(innerLineX, 0, 3.5, H);
  }

  // Single Spotless Centered Dashed Pale-Ivory-Gold Guideline (zero competing track markings!)
  ctx.fillStyle = 'rgba(246, 238, 214, 0.84)';
  for (let y = 36; y < H; y += 128) {
    ctx.fillRect(W / 2 - 4, y, 8, 54);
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

  // Luminous Sunlit Turquoise-Jade Spirit Lake & Reflecting Sky Water
  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#5eaed2');
  bg.addColorStop(0.5, '#7bc8df');
  bg.addColorStop(1, '#9cdbe8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Soft painterly cloud reflections on the water
  for (let i = 0; i < 24; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const r = 46 + Math.random() * 88;
    const g = ctx.createRadialGradient(gx, gy, 6, gx, gy, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(255, 250, 236, 0.42)' : 'rgba(224, 248, 255, 0.36)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }

  // Gentle sunlit horizontal water shimmer streaks
  ctx.fillStyle = 'rgba(255, 252, 235, 0.24)';
  for (let i = 0; i < 65; i++) {
    const rx = Math.random() * 512;
    const ry = Math.random() * 512;
    ctx.fillRect(rx, ry, 18 + Math.random() * 44, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 10);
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
      forceSinglePass: additive,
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

  const torsoStatic = new THREE.Group();
  bodyRig.add(torsoStatic);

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
    torsoStatic.add(leg);
  }

  const torso = addInkOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.64, 14), royalArmor), 1.06);
  torso.scale.set(1.05, 1, 0.78);
  torso.position.y = 0.74;
  torsoStatic.add(torso);

  const chestDome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), brightPlate);
  chestDome.scale.set(1.08, 0.74, 0.84);
  chestDome.position.y = 0.82;
  torsoStatic.add(chestDome);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 16), gold);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 1.01;
  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 8, 16), gold);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = 0.48;
  torsoStatic.add(collarRing, waistRing);

  // Dorsal Spirit-Reactor Pack
  const pack = addInkOutline(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.24, 6, 12), brightPlate), 1.06);
  pack.scale.set(1.22, 1, 0.65);
  pack.position.set(0, 0.78, 0.31);
  const backCoreRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.036, 8, 16), gold);
  backCoreRing.position.set(0, 0.78, 0.45);
  const backCoreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), cyanGlow);
  backCoreOrb.position.set(0, 0.78, 0.45);
  torsoStatic.add(pack, backCoreRing, backCoreOrb);

  const frontCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), cyanGlow);
  frontCore.scale.set(1, 1.25, 0.45);
  frontCore.position.set(0, 0.8, -0.32);
  torsoStatic.add(frontCore);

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
  torsoStatic.add(collar);

  // Batch static sub-parts (drops Commander from 78 Draw Calls -> ~10 Draw Calls while keeping full articulation!)
  batchStaticGroup(mountGroup);
  batchStaticGroup(torsoStatic);
  batchStaticGroup(armL);
  batchStaticGroup(armR);
  batchStaticGroup(head);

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
const PEDESTAL_BP_CACHE = new Map();
export function buildBreakablePedestal3D(rewardKind = 'storm') {
  let bp = PEDESTAL_BP_CACHE.get(rewardKind);
  if (!bp) {
    const accentHex = rewardKind === 'storm' ? 0x3ef0e0 : rewardKind === 'fusion' ? 0xb56dff : 0xffcf48;
    const jadeMat = getMat(0x21487a, { emissive: 0x0e2442, emissiveIntensity: 0.25 });
    const goldMat = getMat(0xffcf48, { standard: true, metal: 0.8, rough: 0.22 });
    const glowMat = getMat(accentHex, { emissive: accentHex, emissiveIntensity: 1.1 });

    const baseSrc = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.95, 8), jadeMat);
    base.position.y = 0.48;
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 5, 12), goldMat);
    rimTop.rotation.x = Math.PI / 2;
    rimTop.position.y = 0.96;
    const rimBot = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.07, 5, 12), goldMat);
    rimBot.rotation.x = Math.PI / 2;
    rimBot.position.y = 0.08;
    baseSrc.add(base, rimTop, rimBot);
    const baseMerged = buildMergedPart(baseSrc);

    const orbSrc = new THREE.Group();
    if (rewardKind === 'swords') {
      const sw = createDetailedSwordMesh({ bladeHex: 0x3ef0e0, guardHex: 0xffd24a, length: 1.35, width: 0.26, glow: 0.85 });
      sw.position.y = -0.5;
      orbSrc.add(sw);
    } else {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowMat);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 5, 12), goldMat);
      halo.rotation.x = 0.8;
      orbSrc.add(crystal, halo);
    }
    const orbMerged = buildMergedPart(orbSrc);

    for (const grp of [baseMerged, orbMerged]) {
      grp.traverse((ch) => {
        if (ch.isMesh && ch.geometry) ch.geometry.userData = { shared: true };
      });
    }
    bp = { baseMerged, orbMerged };
    PEDESTAL_BP_CACHE.set(rewardKind, bp);
  }

  const g = new THREE.Group();
  const baseNode = cloneMergedPart(bp.baseMerged);
  g.add(baseNode);

  const orbGroup = cloneMergedPart(bp.orbMerged);
  orbGroup.position.y = 1.65;
  g.add(orbGroup);

  const origMats = [];
  g.traverse((ch) => {
    if (ch.isMesh && !ch.userData.isOutline) {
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
// Offline asset export only. Save the decoded WebP values under
// assets/thumbs/<key>.webp after changing catalog models or boss designs.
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
      new THREE.MeshBasicMaterial({ color: 0x3ef0e0, transparent: true, opacity: 0.48, side: THREE.DoubleSide, forceSinglePass: true })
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
    if (rect.width > 10 && rect.height > 10 && (this.width !== rect.width || this.height !== rect.height)) {
      this.width = rect.width;
      this.height = rect.height;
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
// 5. CLEAN CELESTIAL SLATE SKY-BRIDGE + LUSH GUOFENG XIANXIA FLANKING SCENERY
// ============================================================================
function createWaterfallTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(130, 232, 245, 0.25)');
  g.addColorStop(0.25, 'rgba(218, 250, 255, 0.82)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0.96)');
  g.addColorStop(0.75, 'rgba(218, 250, 255, 0.82)');
  g.addColorStop(1, 'rgba(130, 232, 245, 0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  // Flowing luminous foam streaks
  for (let i = 0; i < 28; i++) {
    const x = 16 + Math.random() * 96;
    const y = Math.random() * 256;
    const h = 28 + Math.random() * 58;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.72)' : 'rgba(122, 224, 242, 0.45)';
    ctx.fillRect(x, y, 3 + Math.random() * 5, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData = { shared: true };
  return tex;
}

export function buildSkyBridgeEnvironment(scene) {
  const envGroup = new THREE.Group();
  scene.add(envGroup);

  const sGeo = (g) => {
    g.userData = { shared: true };
    return g;
  };

  // --- Shared Clean Bridge & Architectural Palette ---
  const deckTex = createSkyBridgeDeckTexture();
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    metalness: 0.08,
    roughness: 0.72,
  });

  const ivoryStone = getMat(0xeef2f7);
  const slateCurb = getMat(0x283546);
  const darkEave = getMat(0x1f5b6b);
  const tealRoof = getMat(0x237988, { emissive: 0x0a2b34, emissiveIntensity: 0.14 });
  const vermilion = getMat(0xd6463b, { emissive: 0x420e0a, emissiveIntensity: 0.14 });
  const warmWall = getMat(0xf6efe2);
  const bronzeGold = getMat(0xf0be4a, { standard: true, metal: 0.74, rough: 0.24 });
  const cyanLineMat = getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 0.9 });
  const lanternGlow = getMat(0xffe79c, { emissive: 0xffc342, emissiveIntensity: 1.3 });
  const windowGlow = getMat(0xffdf94, { emissive: 0xffb845, emissiveIntensity: 0.65 });

  // Natural Xianxia Landscape Materials (Karst Cliffs, Emerald Meadows, Pines & Blossoming Peach Trees)
  const cliffRock = getMat(0x5b748f);
  const cliffDark = getMat(0x465d78);
  const meadowMoss = getMat(0x47a878, { emissive: 0x123824, emissiveIntensity: 0.12 });
  const pineDeep = getMat(0x277a5c);
  const pineBright = getMat(0x3a9a72);
  const barkMat = getMat(0x5c3e30);
  const peachPink = getMat(0xffb4cd, { emissive: 0x6b2840, emissiveIntensity: 0.14 });
  const peachLight = getMat(0xffdae6, { emissive: 0x5c2638, emissiveIntensity: 0.12 });
  const lotusGreen = getMat(0x389c72);

  const waterfallTex = createWaterfallTexture();
  const waterfallMat = new THREE.MeshBasicMaterial({
    map: waterfallTex,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  });
  waterfallMat.userData.shared = true;
  const mistFoamMat = getBasicMat(0xe8fbff, 0.56, true, false);

  const SEG_LEN = 26;
  const SEG_COUNT = 7;
  const BRIDGE_W = 13.4;
  const segments = [];

  // Shared Bridge Geometries (ZERO duplicate buffers across segments!)
  const deckGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W, 0.95, SEG_LEN));
  const underDeckGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W - 1.2, 1.4, SEG_LEN));
  const curbGeo = sGeo(new THREE.BoxGeometry(0.92, 0.36, SEG_LEN));
  const goldTrimGeo = sGeo(new THREE.BoxGeometry(0.18, 0.1, SEG_LEN));
  const topRailGeo = sGeo(new THREE.BoxGeometry(0.32, 0.15, SEG_LEN));
  const midRailGeo = sGeo(new THREE.BoxGeometry(0.14, 0.42, SEG_LEN - 0.3));
  const postGeo = sGeo(new THREE.BoxGeometry(0.42, 1.12, 0.42));
  const capGeo = sGeo(new THREE.BoxGeometry(0.5, 0.12, 0.5));
  const poleGeo = sGeo(new THREE.BoxGeometry(0.16, 3.2, 0.16));
  const armGeo = sGeo(new THREE.BoxGeometry(0.82, 0.1, 0.12));
  const lanternGeo = sGeo(new THREE.CylinderGeometry(0.2, 0.17, 0.38, 8));

  // Shared Grand Overhead Bridge Arch Pylon Geometries (Inspired by sleek towering suspension arches!)
  const pylonBaseGeo = sGeo(new THREE.BoxGeometry(1.75, 11.0, 1.75));
  const pylonShaftGeo = sGeo(new THREE.BoxGeometry(1.15, 15.6, 1.15));
  const pylonCollarGeo = sGeo(new THREE.BoxGeometry(1.85, 0.42, 1.85));
  const pylonRoofGeo = sGeo(new THREE.ConeGeometry(1.55, 1.1, 4));
  const archBeamGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W + 2.8, 0.85, 0.95));
  const archFriezeGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W + 2.2, 0.42, 0.55));
  const archRoofGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W + 4.2, 0.32, 1.85));
  const archTopRoofGeo = sGeo(new THREE.BoxGeometry(BRIDGE_W + 2.6, 0.28, 1.3));
  const plaqueGeo = sGeo(new THREE.BoxGeometry(2.6, 0.95, 0.24));
  const cableShortGeo = sGeo(new THREE.CylinderGeometry(0.055, 0.055, 16.5, 6));
  const cableLongGeo = sGeo(new THREE.CylinderGeometry(0.05, 0.05, 22.0, 6));

  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = new THREE.Group();
    seg.position.z = 22 - i * SEG_LEN;

    // Spotless Matte Slate Sky-Bridge Deck (no noisy neon stripes!)
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.48;
    deck.receiveShadow = true;
    seg.add(deck);

    const underDeck = new THREE.Mesh(underDeckGeo, slateCurb);
    underDeck.position.y = -1.6;
    seg.add(underDeck);

    // Sleek Dark-Slate + Crisp Warm-Gold Curb & Carved Ivory Stone Balustrades
    for (const s of [-1, 1]) {
      const xEdge = s * (BRIDGE_W * 0.5 + 0.36);

      const curb = new THREE.Mesh(curbGeo, slateCurb);
      curb.position.set(xEdge, 0.18, 0);
      seg.add(curb);

      const goldStrip = new THREE.Mesh(goldTrimGeo, bronzeGold);
      goldStrip.position.set(xEdge - s * 0.36, 0.39, 0);
      seg.add(goldStrip);

      const topRail = new THREE.Mesh(topRailGeo, ivoryStone);
      topRail.position.set(xEdge, 0.94, 0);
      seg.add(topRail);

      const midRail = new THREE.Mesh(midRailGeo, slateCurb);
      midRail.position.set(xEdge, 0.56, 0);
      seg.add(midRail);

      for (let p = 0; p < 4; p++) {
        const pz = -SEG_LEN / 2 + p * 6.5 + 1.6;
        const post = new THREE.Mesh(postGeo, ivoryStone);
        post.position.set(xEdge, 0.58, pz);
        seg.add(post);

        const cap = new THREE.Mesh(capGeo, bronzeGold);
        cap.position.set(xEdge, 1.18, pz);
        seg.add(cap);
      }

      // Single rhythmic palace lantern per segment (clean, uncrowded framing)
      const lampPole = new THREE.Mesh(poleGeo, darkEave);
      lampPole.position.set(xEdge + s * 0.1, 1.88, 3.5);
      seg.add(lampPole);

      const lampArm = new THREE.Mesh(armGeo, bronzeGold);
      lampArm.position.set(xEdge - s * 0.22, 3.4, 3.5);
      seg.add(lampArm);

      const lantern = new THREE.Mesh(lanternGeo, lanternGlow);
      lantern.position.set(xEdge - s * 0.54, 3.12, 3.5);
      seg.add(lantern);
    }

    // Grand Overhead Celestial Bridge Arch Pylon (天门飞檐牌楼桥塔 — every 52m!)
    if (i % 2 === 1) {
      const az = -4;
      for (const s of [-1, 1]) {
        const px = s * (BRIDGE_W * 0.5 + 0.9);
        const pier = new THREE.Mesh(pylonBaseGeo, slateCurb);
        pier.position.set(px, -4.8, az);
        seg.add(pier);

        const shaft = new THREE.Mesh(pylonShaftGeo, ivoryStone);
        shaft.position.set(px, 7.6, az);
        seg.add(shaft);

        const collarLow = new THREE.Mesh(pylonCollarGeo, tealRoof);
        collarLow.position.set(px, 8.6, az);
        seg.add(collarLow);

        const collarHigh = new THREE.Mesh(pylonCollarGeo, bronzeGold);
        collarHigh.position.set(px, 14.9, az);
        seg.add(collarHigh);

        const roof = new THREE.Mesh(pylonRoofGeo, tealRoof);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(px, 15.85, az);
        seg.add(roof);

        // Sweeping Golden Suspension Cables (forward & back)
        for (const dir of [-1, 1]) {
          const c1 = new THREE.Mesh(cableShortGeo, bronzeGold);
          c1.position.set(px - s * 0.16, 6.2, az + dir * 5.8);
          c1.rotation.x = dir * 0.72;
          seg.add(c1);

          const c2 = new THREE.Mesh(cableLongGeo, bronzeGold);
          c2.position.set(px - s * 0.16, 7.4, az + dir * 9.0);
          c2.rotation.x = dir * 0.92;
          seg.add(c2);
        }
      }

      // High Ornate Double-Eave Celestial Archway Span (y = 12.6, cleanly above all gameplay!)
      const mainBeam = new THREE.Mesh(archBeamGeo, vermilion);
      mainBeam.position.set(0, 12.3, az);
      seg.add(mainBeam);

      const frieze = new THREE.Mesh(archFriezeGeo, bronzeGold);
      frieze.position.set(0, 11.7, az);
      seg.add(frieze);

      const lowerEave = new THREE.Mesh(archRoofGeo, tealRoof);
      lowerEave.position.set(0, 13.0, az);
      seg.add(lowerEave);

      const upperEave = new THREE.Mesh(archTopRoofGeo, tealRoof);
      upperEave.position.set(0, 13.75, az);
      seg.add(upperEave);

      const plaque = new THREE.Mesh(plaqueGeo, bronzeGold);
      plaque.position.set(0, 12.25, az + 0.45);
      seg.add(plaque);
    }

    batchStaticGroup(seg);
    envGroup.add(seg);
    segments.push(seg);
  }

  // Luminous Sunlit Turquoise-Jade Spirit Lake Plane (reflecting bright sky & seamless horizon mist!)
  const cloudSeaTex = createCloudSeaTexture();
  const cloudSeaPlane = new THREE.Mesh(
    sGeo(new THREE.PlaneGeometry(300, 300)),
    new THREE.MeshBasicMaterial({ map: cloudSeaTex })
  );
  cloudSeaPlane.rotation.x = -Math.PI / 2;
  cloudSeaPlane.position.set(0, -8.6, -60);
  envGroup.add(cloudSeaPlane);

  // Soft Sunlit Pearl-White Cumulus Mist Clouds drifting along the water & cliffs
  const cloudMat = getMat(0xffffff, { emissive: 0xfff0d4, emissiveIntensity: 0.28, opacity: 0.9 });
  const sharedCloudGeo = sGeo(new THREE.SphereGeometry(1, 10, 8));
  const clouds = [];
  for (let i = 0; i < 12; i++) {
    const puff = new THREE.Group();
    const side = i % 2 === 0 ? -1 : 1;
    puff.position.set(side * (21 + (i % 3) * 8.5), -6.4 + (i % 2) * 1.4, 14 - i * 16.5);
    for (let k = 0; k < 3; k++) {
      const r = 2.8 + ((i + k) % 3) * 1.1;
      const m = new THREE.Mesh(sharedCloudGeo, cloudMat);
      m.scale.set(r * 1.5, k === 1 ? r * 0.72 : r * 0.5, r * 1.1);
      m.position.set((k - 1) * 2.5, k === 1 ? 0.75 : 0.1, (k - 1) * 0.8);
      puff.add(m);
    }
    batchStaticGroup(puff);
    envGroup.add(puff);
    clouds.push(puff);
  }

  // --- Shared Scenery Building-Block Geometries (Zero per-instance buffer duplication!) ---
  const cliffHexGeo = sGeo(new THREE.CylinderGeometry(3.8, 4.8, 10.5, 7));
  const cliffTallGeo = sGeo(new THREE.CylinderGeometry(2.6, 3.8, 17.5, 7));
  const cliffSideGeo = sGeo(new THREE.CylinderGeometry(2.2, 3.1, 13.0, 6));
  const mossCapGeo = sGeo(new THREE.CylinderGeometry(4.0, 3.9, 0.75, 7));
  const mossWideGeo = sGeo(new THREE.CylinderGeometry(4.8, 4.6, 0.7, 7));
  const pierColGeo = sGeo(new THREE.CylinderGeometry(0.45, 0.55, 8.8, 6));
  const quayDeckGeo = sGeo(new THREE.BoxGeometry(7.6, 0.85, 9.2));
  const quayTrimGeo = sGeo(new THREE.BoxGeometry(7.8, 0.2, 9.4));

  // Pavilion & Hall Geometries
  const pavBaseGeo = sGeo(new THREE.CylinderGeometry(2.8, 3.1, 0.7, 8));
  const pavPillarGeo = sGeo(new THREE.CylinderGeometry(0.16, 0.16, 2.7, 6));
  const pavRoofLowerGeo = sGeo(new THREE.ConeGeometry(3.75, 1.25, 8));
  const pavRoofUpperGeo = sGeo(new THREE.ConeGeometry(2.45, 1.15, 8));
  const spireGeo = sGeo(new THREE.ConeGeometry(0.24, 1.15, 6));

  const hallBody1Geo = sGeo(new THREE.BoxGeometry(5.6, 3.0, 6.2));
  const hallRoof1Geo = sGeo(new THREE.ConeGeometry(5.1, 1.45, 4));
  const hallBody2Geo = sGeo(new THREE.BoxGeometry(4.0, 2.4, 4.4));
  const hallRoof2Geo = sGeo(new THREE.ConeGeometry(3.75, 1.35, 4));
  const winBandGeo = sGeo(new THREE.BoxGeometry(5.72, 0.85, 4.6));
  const winBand2Geo = sGeo(new THREE.BoxGeometry(4.12, 0.7, 3.1));

  // Trees (Peach Blossom & Welcoming Pine), Waterfalls, Moon Bridge & Lotus
  const trunkGeo = sGeo(new THREE.CylinderGeometry(0.18, 0.34, 2.8, 6));
  const blossomGeo = sGeo(new THREE.IcosahedronGeometry(1.15, 1));
  const pineLayer1Geo = sGeo(new THREE.ConeGeometry(1.85, 0.95, 7));
  const pineLayer2Geo = sGeo(new THREE.ConeGeometry(1.38, 0.85, 7));
  const pineLayer3Geo = sGeo(new THREE.ConeGeometry(0.88, 0.72, 7));
  const waterfallGeo = sGeo(new THREE.PlaneGeometry(2.2, 13.8));
  const foamRingGeo = sGeo(new THREE.RingGeometry(0.6, 2.6, 16));
  const moonArchGeo = sGeo(new THREE.TorusGeometry(2.4, 0.34, 6, 12, Math.PI));
  const lotusPadGeo = sGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 9));
  const lotusFlowerGeo = sGeo(new THREE.ConeGeometry(0.38, 0.42, 6));
  const gatePillarGeo = sGeo(new THREE.BoxGeometry(0.32, 3.6, 0.32));
  const gateBeamGeo = sGeo(new THREE.BoxGeometry(3.8, 0.36, 0.45));
  const gateRoofGeo = sGeo(new THREE.BoxGeometry(4.4, 0.28, 0.95));

  // Helper: Sculpted Blossoming Xianxia Peach Tree (盛开仙桃古树)
  function createPeachTree(scale = 1.0) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = 1.25;
    trunk.rotation.z = 0.14;
    g.add(trunk);

    const puffs = [
      [0.15, 2.95, 0.0, 1.15, peachPink],
      [-0.85, 2.55, 0.4, 0.88, peachLight],
      [0.95, 2.65, -0.3, 0.92, peachLight],
      [0.1, 3.55, 0.25, 0.82, peachPink],
    ];
    for (const [x, y, z, s, mat] of puffs) {
      const c = new THREE.Mesh(blossomGeo, mat);
      c.position.set(x, y, z);
      c.scale.set(s * 1.15, s * 0.78, s * 1.05);
      g.add(c);
    }
    g.scale.setScalar(scale);
    return g;
  }

  // Helper: Sculpted Xianxia Welcoming Pine (迎客青松)
  function createPineTree(scale = 1.0) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = 1.35;
    trunk.rotation.z = -0.12;
    g.add(trunk);

    const l1 = new THREE.Mesh(pineLayer1Geo, pineDeep);
    l1.position.set(-0.2, 2.55, 0);
    const l2 = new THREE.Mesh(pineLayer2Geo, pineBright);
    l2.position.set(-0.1, 3.3, 0);
    const l3 = new THREE.Mesh(pineLayer3Geo, pineBright);
    l3.position.set(0.0, 3.95, 0);
    g.add(l1, l2, l3);
    g.scale.setScalar(scale);
    return g;
  }

  // --- LAYER A: 14 Close-In Lush Scenic Dioramas Anchored Right Beside Both Sides of the Bridge ---
  const islands = [];
  for (let i = 0; i < 14; i++) {
    const dio = new THREE.Group();
    const side = i % 2 === 0 ? -1 : 1;
    const kind = i % 4;
    const xDist = kind === 2 ? 12.6 : kind === 1 ? 15.2 : 13.8;
    dio.position.set(side * xDist, 0, 18 - i * 16.0);

    if (kind === 0) {
      // Diorama 0: Peach-Blossom Waterfront Cliff & Octagonal Pavilion (桃花水榭亭台)
      const rock = new THREE.Mesh(cliffHexGeo, cliffRock);
      rock.position.set(0, -3.9, 0);
      const moss = new THREE.Mesh(mossCapGeo, meadowMoss);
      moss.position.set(0, 1.55, 0);
      dio.add(rock, moss);

      const pBase = new THREE.Mesh(pavBaseGeo, ivoryStone);
      pBase.position.set(0, 2.2, 0);
      dio.add(pBase);

      for (let c = 0; c < 4; c++) {
        const ang = (c / 4) * Math.PI * 2 + Math.PI / 4;
        const pil = new THREE.Mesh(pavPillarGeo, vermilion);
        pil.position.set(Math.cos(ang) * 1.75, 3.85, Math.sin(ang) * 1.75);
        dio.add(pil);
      }
      const r1 = new THREE.Mesh(pavRoofLowerGeo, tealRoof);
      r1.position.set(0, 5.65, 0);
      const r2 = new THREE.Mesh(pavRoofUpperGeo, tealRoof);
      r2.position.set(0, 6.65, 0);
      const sp = new THREE.Mesh(spireGeo, bronzeGold);
      sp.position.set(0, 7.6, 0);
      const lan = new THREE.Mesh(lanternGeo, lanternGlow);
      lan.position.set(-side * 1.8, 4.7, 0.9);
      dio.add(r1, r2, sp, lan);

      const peach1 = createPeachTree(1.08);
      peach1.position.set(-side * 2.3, 1.65, -2.5);
      const peach2 = createPeachTree(0.82);
      peach2.position.set(side * 2.1, 1.65, 2.4);
      dio.add(peach1, peach2);
    } else if (kind === 1) {
      // Diorama 1: Cascading Jade Waterfall Karst Crag & Emerald Pines (飞瀑迎客松崖)
      const mainCrag = new THREE.Mesh(cliffTallGeo, cliffRock);
      mainCrag.position.set(side * 0.8, -0.1, 0);
      const sideCrag = new THREE.Mesh(cliffSideGeo, cliffDark);
      sideCrag.position.set(-side * 1.8, -2.4, 2.6);
      const backCrag = new THREE.Mesh(cliffSideGeo, cliffDark);
      backCrag.position.set(side * 2.4, -1.8, -2.8);
      const topMoss = new THREE.Mesh(mossCapGeo, meadowMoss);
      topMoss.position.set(side * 0.8, 8.75, 0);
      topMoss.scale.set(0.75, 1, 0.75);
      const midMoss = new THREE.Mesh(mossCapGeo, meadowMoss);
      midMoss.position.set(-side * 1.8, 4.2, 2.6);
      midMoss.scale.set(0.62, 1, 0.62);
      dio.add(mainCrag, sideCrag, backCrag, topMoss, midMoss);

      // Luminous Flowing Jade Waterfall facing the bridge + misty foam pool
      const wf = new THREE.Mesh(waterfallGeo, waterfallMat);
      wf.position.set(-side * 1.5, -1.7, -0.3);
      wf.rotation.y = side > 0 ? -Math.PI * 0.42 : Math.PI * 0.42;
      dio.add(wf);

      const foam = new THREE.Mesh(foamRingGeo, mistFoamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(-side * 1.9, -8.42, -0.3);
      dio.add(foam);

      const pineTop = createPineTree(1.22);
      pineTop.position.set(side * 0.6, 8.95, 0.2);
      const pineMid = createPineTree(0.95);
      pineMid.position.set(-side * 1.7, 4.35, 2.5);
      const peachLow = createPeachTree(0.85);
      peachLow.position.set(side * 2.1, 4.6, -2.6);
      dio.add(pineTop, pineMid, peachLow);
    } else if (kind === 2) {
      // Diorama 2: Two-Story Lakeside White-Wall Celestial Hall & Moon-Bridge (临水琼楼与拱桥)
      for (const [px, pz] of [[-2.8, -3.2], [2.8, -3.2], [-2.8, 3.2], [2.8, 3.2]]) {
        const pier = new THREE.Mesh(pierColGeo, slateCurb);
        pier.position.set(px, -4.6, pz);
        dio.add(pier);
      }
      const quay = new THREE.Mesh(quayDeckGeo, ivoryStone);
      quay.position.set(0, -0.1, 0);
      const qTrim = new THREE.Mesh(quayTrimGeo, bronzeGold);
      qTrim.position.set(0, 0.36, 0);
      dio.add(quay, qTrim);

      const b1 = new THREE.Mesh(hallBody1Geo, warmWall);
      b1.position.set(side * 0.4, 1.9, 0);
      const w1 = new THREE.Mesh(winBandGeo, windowGlow);
      w1.position.set(side * 0.4, 2.1, 0);
      const rf1 = new THREE.Mesh(hallRoof1Geo, tealRoof);
      rf1.rotation.y = Math.PI / 4;
      rf1.position.set(side * 0.4, 4.1, 0);

      const b2 = new THREE.Mesh(hallBody2Geo, vermilion);
      b2.position.set(side * 0.4, 5.5, 0);
      const w2 = new THREE.Mesh(winBand2Geo, windowGlow);
      w2.position.set(side * 0.4, 5.55, 0);
      const rf2 = new THREE.Mesh(hallRoof2Geo, tealRoof);
      rf2.rotation.y = Math.PI / 4;
      rf2.position.set(side * 0.4, 7.35, 0);
      const fin = new THREE.Mesh(spireGeo, bronzeGold);
      fin.position.set(side * 0.4, 8.35, 0);
      dio.add(b1, w1, rf1, b2, w2, rf2, fin);

      // Charming Arched White-Jade Moon Bridge & Blossom Tree on outer side
      const arch = new THREE.Mesh(moonArchGeo, ivoryStone);
      arch.position.set(-side * 1.4, -0.4, 6.2);
      arch.rotation.y = Math.PI / 2;
      dio.add(arch);

      const peach = createPeachTree(0.96);
      peach.position.set(-side * 2.1, 0.35, -3.3);
      dio.add(peach);
    } else {
      // Diorama 3: Lotus Lake Terrace, Vermilion Paifang & Ancient Spirit Sword Shrine (莲池古剑仙坛)
      const rock = new THREE.Mesh(cliffHexGeo, cliffRock);
      rock.position.set(0, -4.6, 0);
      rock.scale.set(1.18, 0.86, 1.18);
      const moss = new THREE.Mesh(mossWideGeo, meadowMoss);
      moss.position.set(0, 0.1, 0);
      dio.add(rock, moss);

      // Vermilion Paifang Ceremonial Arch
      const gateGroup = new THREE.Group();
      gateGroup.position.set(-side * 1.4, 0.45, 1.4);
      gateGroup.rotation.y = side > 0 ? -Math.PI * 0.36 : Math.PI * 0.36;
      const gpL = new THREE.Mesh(gatePillarGeo, vermilion);
      gpL.position.set(-1.35, 1.8, 0);
      const gpR = new THREE.Mesh(gatePillarGeo, vermilion);
      gpR.position.set(1.35, 1.8, 0);
      const gBeam = new THREE.Mesh(gateBeamGeo, bronzeGold);
      gBeam.position.set(0, 3.25, 0);
      const gRoof = new THREE.Mesh(gateRoofGeo, tealRoof);
      gRoof.position.set(0, 3.65, 0);
      gateGroup.add(gpL, gpR, gBeam, gRoof);
      dio.add(gateGroup);

      // Ancient Giant Spirit Sword Monument slanted into moss stones
      const monolith = createDetailedSwordMesh({
        bladeHex: 0x3f88b8,
        coreHex: 0x62fff2,
        guardHex: 0xf4c24a,
        length: 9.2,
        width: 1.45,
        glow: 0.45,
      });
      monolith.position.set(side * 1.2, 0.3, -1.2);
      monolith.rotation.z = side * 0.16;
      dio.add(monolith);

      const pine = createPineTree(1.0);
      pine.position.set(side * 2.8, 0.35, 1.6);
      const peach = createPeachTree(0.92);
      peach.position.set(-side * 2.0, 0.35, -2.6);
      dio.add(pine, peach);

      // Floating Emerald Lotus Pads & Pink Lotus Blossoms on the Turquoise Water Below
      for (const [lx, lz, hasFlower] of [[-side * 3.4, -3.5, true], [-side * 2.2, 4.6, true], [-side * 4.2, 1.2, false]]) {
        const pad = new THREE.Mesh(lotusPadGeo, lotusGreen);
        pad.position.set(lx, -8.45, lz);
        dio.add(pad);
        if (hasFlower) {
          const fl = new THREE.Mesh(lotusFlowerGeo, peachPink);
          fl.position.set(lx, -8.18, lz);
          dio.add(fl);
        }
      }
    }

    batchStaticGroup(dio);
    envGroup.add(dio);
    islands.push(dio);
  }

  // --- LAYER B: 8 Tall Distant Liyue / Guilin Karst Pinnacles & Summit Pagodas (Midground Parallax!) ---
  const farPeakGeo = sGeo(new THREE.CylinderGeometry(3.4, 7.6, 30, 7));
  const farSpireGeo = sGeo(new THREE.CylinderGeometry(2.0, 5.2, 24, 6));
  const farMossGeo = sGeo(new THREE.CylinderGeometry(3.7, 3.5, 1.4, 7));
  const farTowerGeo = sGeo(new THREE.BoxGeometry(2.6, 4.2, 2.6));
  const farRoofGeo = sGeo(new THREE.ConeGeometry(3.1, 1.5, 4));

  const farRockMat = getMat(0x6e91b0);
  const farMossMat = getMat(0x52a88c);
  const farPeaks = [];

  for (let i = 0; i < 8; i++) {
    const pk = new THREE.Group();
    const side = i % 2 === 0 ? -1 : 1;
    const xDist = 30 + (i % 3) * 8.5;
    const hScale = 0.88 + (i % 3) * 0.28;
    pk.position.set(side * xDist, -8.6, 16 - i * 28);

    const m1 = new THREE.Mesh(farPeakGeo, farRockMat);
    m1.position.y = 15 * hScale;
    m1.scale.set(1.0, hScale, 1.0);
    pk.add(m1);

    const m2 = new THREE.Mesh(farSpireGeo, farRockMat);
    m2.position.set(side * 5.2, 11 * hScale, -4.5);
    m2.scale.set(0.95, hScale * 0.88, 0.95);
    pk.add(m2);

    const cap = new THREE.Mesh(farMossGeo, farMossMat);
    cap.position.y = 30 * hScale + 0.4;
    pk.add(cap);

    if (i % 2 === 0) {
      const tw = new THREE.Mesh(farTowerGeo, warmWall);
      tw.position.y = 30 * hScale + 2.6;
      const rf = new THREE.Mesh(farRoofGeo, tealRoof);
      rf.rotation.y = Math.PI / 4;
      rf.position.y = 30 * hScale + 5.2;
      pk.add(tw, rf);
    }

    batchStaticGroup(pk);
    envGroup.add(pk);
    farPeaks.push(pk);
  }

  // --- Single-Draw-Call Vertex-Colored Golden Spirit Fireflies & Soft Pink Peach Petals! ---
  const moteCount = 68;
  const motePos = new Float32Array(moteCount * 3);
  const moteCol = new Float32Array(moteCount * 3);
  const cGold = new THREE.Color(0xffe694);
  const cPetal = new THREE.Color(0xffc0d6);
  for (let i = 0; i < moteCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    motePos[i * 3] = side * (6.0 + Math.random() * 12.5);
    motePos[i * 3 + 1] = 0.8 + Math.random() * 10.5;
    motePos[i * 3 + 2] = 10 - Math.random() * 96;
    const c = i % 2 === 0 ? cPetal : cGold;
    moteCol[i * 3] = c.r;
    moteCol[i * 3 + 1] = c.g;
    moteCol[i * 3 + 2] = c.b;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteCol, 3));

  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 32;
  moteCanvas.height = 32;
  const mctx = moteCanvas.getContext('2d');
  const mgrad = mctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  mgrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mgrad.addColorStop(0.45, 'rgba(255, 245, 240, 0.85)');
  mgrad.addColorStop(1, 'rgba(255, 240, 230, 0)');
  mctx.fillStyle = mgrad;
  mctx.fillRect(0, 0, 32, 32);
  const moteTex = new THREE.CanvasTexture(moteCanvas);
  moteTex.userData = { shared: true };

  const moteMat = new THREE.PointsMaterial({
    vertexColors: true,
    map: moteTex,
    size: 0.62,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  envGroup.add(motes);

  return {
    segments,
    clouds,
    islands,
    farPeaks,
    motes,
    cloudSeaTex,
    waterfallTex,
    segLen: SEG_LEN,
    segCount: SEG_COUNT,
    bridgeWidth: BRIDGE_W,
    cyanLineMat,
  };
}

// ============================================================================
// 6. SLEEK HOLOGRAPHIC CYBER-JADE SPIRIT GATES (Batched Shared Geometries!)
// ============================================================================
let _gateSharedGeos = null;
const CATALOG_PREVIEW_CACHE = new Map();

function getGateSharedGeos() {
  if (_gateSharedGeos) return _gateSharedGeos;
  const W = 5.65;
  const H = 3.8;

  const postSrc = new THREE.Group();
  const dummyMat = getBasicMat(0xffffff);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, H, 0.2), dummyMat);
    post.position.set(s * (W * 0.5), H * 0.5, 0);
    postSrc.add(post);
  }
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(W + 0.22, 0.15, 0.22), dummyMat);
  topRail.position.set(0, H, 0);
  postSrc.add(topRail);
  batchStaticGroup(postSrc);
  const postsGeo = postSrc.children[0].geometry;
  postsGeo.userData = { shared: true };

  const neonSrc = new THREE.Group();
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, H - 0.14, 0.25), dummyMat);
    rail.position.set(s * (W * 0.5 - 0.11), H * 0.5, 0);
    neonSrc.add(rail);
  }
  const topNeon = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.085, 0.26), dummyMat);
  topNeon.position.set(0, H - 0.085, 0);
  neonSrc.add(topNeon);
  batchStaticGroup(neonSrc);
  const neonGeo = neonSrc.children[0].geometry;
  neonGeo.userData = { shared: true };

  const curtainGeo = new THREE.PlaneGeometry(W - 0.24, H - 0.18);
  curtainGeo.userData = { shared: true };

  const floorGeo = new THREE.PlaneGeometry(W + 0.15, 1.3);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.userData = { shared: true };

  const signGeo = new THREE.PlaneGeometry(W - 0.34, H - 0.32);
  signGeo.userData = { shared: true };

  _gateSharedGeos = { postsGeo, neonGeo, curtainGeo, floorGeo, signGeo };
  return _gateSharedGeos;
}

function getBatchedCatalogPreview(itemId) {
  let merged = CATALOG_PREVIEW_CACHE.get(itemId);
  if (!merged) {
    const src = buildCatalogItem3D(itemId);
    merged = buildMergedPart(src);
    merged.traverse((ch) => {
      if (ch.isMesh && ch.geometry) ch.geometry.userData = { shared: true };
    });
    CATALOG_PREVIEW_CACHE.set(itemId, merged);
  }
  return cloneMergedPart(merged);
}

export function createSpiritGate3D(spec) {
  const group = new THREE.Group();
  const H = 3.8;
  const gGeo = getGateSharedGeos();

  const darkObsidian = getMat(0x1d365a);
  const frameGlowMat = new THREE.MeshBasicMaterial({ color: 0x2de6d6 });

  group.add(new THREE.Mesh(gGeo.postsGeo, darkObsidian));
  group.add(new THREE.Mesh(gGeo.neonGeo, frameGlowMat));

  const curtainMat = new THREE.MeshBasicMaterial({
    color: 0x1fc9bc,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  });
  const curtain = new THREE.Mesh(gGeo.curtainGeo, curtainMat);
  curtain.position.set(0, H * 0.5, 0);
  group.add(curtain);

  const floorPoolMat = new THREE.MeshBasicMaterial({
    color: 0x2de6d6,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  });
  const floorPool = new THREE.Mesh(gGeo.floorGeo, floorPoolMat);
  floorPool.position.set(0, 0.03, 0.22);
  group.add(floorPool);

  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 360;
  const tex = new THREE.CanvasTexture(signCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const signPlane = new THREE.Mesh(
    gGeo.signGeo,
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  signPlane.position.set(0, H * 0.5, 0.06);
  // Draw after transparent floor warnings, which may cross the sign in projection.
  signPlane.renderOrder = 1;
  group.add(signPlane);

  let preview3D = null;
  if (spec.itemId) {
    preview3D = getBatchedCatalogPreview(spec.itemId);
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
  ctx.fillStyle = isNeg ? 'rgba(65, 10, 20, 0.66)' : isItem ? 'rgba(32, 24, 10, 0.42)' : 'rgba(8, 36, 52, 0.66)';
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
    ctx.shadowBlur = 8;
    // Use a true minus with the same visual weight and alignment as the plus.
    // Cap the width of long percentage values clear of the side arrows.
    const number = spec.titleText.replace(/^-/, '−');
    ctx.font = 'bold 136px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.strokeStyle = isNeg ? '#4c0b18' : '#062934';
    ctx.lineWidth = 9;
    ctx.strokeText(number, 256, 176, 360);
    ctx.fillText(number, 256, 176, 360);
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
    ctx.font = '800 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(isNeg ? '射击逆转吉门' : '射击继续增幅', 256, 314);
  }

  signTex.needsUpdate = true;
}

// ============================================================================
// 7. CEL-SHADED SCULPTED ENEMIES WITH INK OUTLINES & ARTICULATED LIMBS
// ============================================================================
// 7. ARTICULATED & BATCHED ENEMIES WITH ZERO-ALLOCATION OBJECT POOL
// ============================================================================
const ENEMY_BLUEPRINTS = new Map();
const ENEMY_POOL = new Map();

function buildMergedPart(group, matOverride = null) {
  group.updateMatrixWorld(true);
  const invRoot = group.matrixWorld.clone().invert();
  const entries = [];
  const tmpM = new THREE.Matrix4();

  group.traverse((ch) => {
    if (!ch.isMesh || !ch.geometry || ch.userData.isOutline) return;
    const mat = ch.material;
    tmpM.multiplyMatrices(invRoot, ch.matrixWorld);
    entries.push({
      geo: ch.geometry,
      matrix: tmpM.clone(),
      color: bakeMatColor(mat),
    });
  });

  const out = new THREE.Group();
  if (entries.length > 0) {
    const geo = mergeEntriesToGeometry(entries, true);
    out.add(new THREE.Mesh(geo, matOverride || TOON_VERTEX_MAT));
  }
  group.traverse((ch) => {
    if (ch.isMesh && ch.geometry && !ch.geometry.userData?.shared) {
      ch.geometry.dispose();
    }
  });
  return out;
}

function getEnemyBlueprint(kind) {
  if (ENEMY_BLUEPRINTS.has(kind)) return ENEMY_BLUEPRINTS.get(kind);

  const darkIron = getMat(0x263147);
  const gunmetal = getMat(0x3a4a66);
  const crimson = getMat(0xe83b4e, { emissive: 0x6b101b, emissiveIntensity: 0.28 });
  const bronze = getMat(0xf2ba42, { standard: true, metal: 0.78, rough: 0.24 });
  const eyeGlow = getMat(0xffdc56, { emissive: 0xffbf2e, emissiveIntensity: 1.25 });
  const magmaGlow = getMat(0xff6b2e, { emissive: 0xff4b1a, emissiveIntensity: 1.15 });

  const bp = { kind, parts: {} };

  if (kind === 'crawler') {
    const violet = getMat(0x8838f0, { emissive: 0x3b1270, emissiveIntensity: 0.3 });
    const magentaGlow = getMat(0xff4df2, { emissive: 0xff36e8, emissiveIntensity: 1.2 });

    const bodySrc = new THREE.Group();
    const cephalon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), violet);
    cephalon.scale.set(1.15, 0.72, 1.05);
    cephalon.position.set(0, 0.5, 0.14);
    const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), darkIron);
    abdomen.scale.set(1.08, 0.78, 1.28);
    abdomen.position.set(0, 0.58, -0.42);
    const reactor = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), magentaGlow);
    reactor.position.set(0, 0.82, -0.42);
    bodySrc.add(cephalon, abdomen, reactor);
    addExpressiveEyes(bodySrc, { y: 0.52, z: 0.52, sep: 0.16, w: 0.12, h: 0.08, tilt: 0.25, mat: eyeGlow, faceDir: 1 });
    const midEye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), magentaGlow);
    midEye.position.set(0, 0.62, 0.54);
    bodySrc.add(midEye);
    for (const s of [-1, 1]) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), bronze);
      fang.rotation.x = Math.PI * 0.78;
      fang.position.set(s * 0.14, 0.34, 0.58);
      bodySrc.add(fang);
    }
    bp.parts.body = buildMergedPart(bodySrc);

    // Group 6 spider legs into 2 alternating animated tripod assemblies (6× fewer draw calls!)
    const tripA = new THREE.Group();
    const tripB = new THREE.Group();
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const lg = new THREE.Group();
        lg.position.set(s * 0.4, 0.44, 0.24 - k * 0.34);
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.34, 3, 6), darkIron);
        upper.position.set(s * 0.2, 0.08, 0);
        upper.rotation.z = s * 1.15;
        const lower = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.48, 5), violet);
        lower.position.set(s * 0.44, -0.18, 0);
        lower.rotation.z = s * 0.22;
        lg.add(upper, lower);
        tripA.add(lg);
      }
    }
    bp.parts.tripA = buildMergedPart(tripA);
  } else if (kind === 'heavy') {
    const bodySrc = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.48, 1.05, 8), darkIron);
    torso.scale.set(1.15, 1, 0.85);
    torso.position.y = 1.24;
    const chestArmor = new THREE.Mesh(new THREE.SphereGeometry(0.66, 8, 6), crimson);
    chestArmor.scale.set(1.12, 0.76, 0.82);
    chestArmor.position.y = 1.38;
    const furnaceRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 5, 10), bronze);
    furnaceRing.position.set(0, 1.36, 0.52);
    const furnaceCore = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), magmaGlow);
    furnaceCore.position.set(0, 1.36, 0.5);
    bodySrc.add(torso, chestArmor, furnaceRing, furnaceCore);

    const head = new THREE.Group();
    head.position.set(0, 2.08, 0.08);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.46, 9, 7), crimson);
    cranium.scale.set(1.04, 0.95, 1.02);
    const jawMask = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 0.34, 7), darkIron);
    jawMask.position.set(0, -0.2, 0.14);
    const faceDark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.4, 0.22, 8, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      getMat(0x110b12)
    );
    faceDark.position.y = 0.02;
    const helmRidge = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 4, 8, Math.PI), bronze);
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
    bodySrc.add(head);

    for (const s of [-1, 1]) {
      const armSrc = new THREE.Group();
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.44, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65), crimson);
      sh.rotation.z = -s * 0.35;
      const shRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 4, 8), bronze);
      shRim.rotation.x = Math.PI / 2;
      shRim.rotation.y = -s * 0.35;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), bronze);
      spike.position.set(s * 0.22, 0.34, 0);
      spike.rotation.z = -s * 0.48;
      const bicep = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.46, 3, 6), gunmetal);
      bicep.position.y = -0.34;
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), darkIron);
      fist.position.set(0, -0.68, 0.12);
      armSrc.add(sh, shRim, spike, bicep, fist);
      if (s > 0) {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 5), darkIron);
        shaft.rotation.x = Math.PI * 0.36;
        shaft.position.set(0.05, -0.58, 0.65);
        const axeBlade = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 4), magmaGlow);
        axeBlade.scale.set(0.24, 1, 1.25);
        axeBlade.position.set(0.05, -0.25, 1.32);
        axeBlade.rotation.x = Math.PI * 0.85;
        armSrc.add(shaft, axeBlade);
        bp.parts.armR = { merged: buildMergedPart(armSrc), pos: [s * 0.88, 1.56, 0] };
      } else {
        armSrc.position.set(s * 0.88, 1.56, 0);
        armSrc.rotation.x = -0.22;
        bodySrc.add(armSrc);
      }

      const legSrc = new THREE.Group();
      legSrc.position.set(s * 0.38, 0.72, 0);
      legSrc.rotation.x = s * 0.18;
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 3, 6), darkIron);
      thigh.position.y = -0.32;
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.16, 5, 5), bronze);
      knee.position.set(0, -0.36, 0.18);
      legSrc.add(thigh, knee);
      bodySrc.add(legSrc);
    }
    bp.parts.body = buildMergedPart(bodySrc);
  } else if (kind === 'jadeCarrier') {
    const goldMat = getMat(0xffcf45, { standard: true, metal: 0.76, rough: 0.22, emissive: 0xc27d0e, emissiveIntensity: 0.26 });
    const cyan = getMat(0x3ef0e0, { emissive: 0x3ef0e0, emissiveIntensity: 1.1 });

    const bodySrc = new THREE.Group();
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.56, 9, 7), goldMat);
    belly.scale.set(1.08, 0.92, 1.0);
    belly.position.y = 0.72;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.075, 5, 10), crimson);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.06;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), goldMat);
    head.position.set(0, 1.32, 0.08);
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.37, 0.22, 8, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
      getMat(0x0b1d36)
    );
    face.position.set(0, 1.32, 0.08);
    bodySrc.add(belly, collar, head, face);
    addExpressiveEyes(bodySrc, { y: 1.34, z: 0.48, sep: 0.14, w: 0.16, h: 0.08, tilt: -0.15, mat: cyan, faceDir: 1 });
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 5), cyan);
      ear.position.set(s * 0.28, 1.68, 0.05);
      ear.rotation.z = -s * 0.38;
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), darkIron);
      foot.position.set(s * 0.28, 0.18, 0);
      bodySrc.add(ear, foot);
    }
    bp.parts.body = buildMergedPart(bodySrc);

    const haloSrc = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), cyan);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.045, 4, 10), goldMat);
    ring.rotation.x = Math.PI / 2;
    haloSrc.add(orb, ring);
    bp.parts.haloSpin = { merged: buildMergedPart(haloSrc), pos: [0, 1.92, 0] };
  } else {
    const bodySrc = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 0.62, 7), darkIron);
    torso.scale.set(1.06, 1, 0.82);
    torso.position.y = 0.84;
    const chestPlate = new THREE.Mesh(new THREE.SphereGeometry(0.36, 7, 6), gunmetal);
    chestPlate.scale.set(1.08, 0.72, 0.86);
    chestPlate.position.y = 0.94;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), magmaGlow);
    core.position.set(0, 0.92, 0.31);
    bodySrc.add(torso, chestPlate, core);

    const head = new THREE.Group();
    head.position.set(0, 1.44, 0.06);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), crimson);
    dome.scale.set(1.04, 0.92, 1.02);
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.24, 6), darkIron);
    jaw.position.set(0, -0.18, 0.1);
    const visorBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.31, 0.16, 8, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      getMat(0x100b14)
    );
    visorBand.position.y = 0.01;
    const mohawk = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 4, 8, Math.PI), bronze);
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
    bodySrc.add(head);

    for (const s of [-1, 1]) {
      const armSrc = new THREE.Group();
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), crimson);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 2, 5), darkIron);
      arm.position.y = -0.2;
      const saber = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.72, 4), magmaGlow);
      saber.position.set(0, -0.34, 0.34);
      saber.rotation.x = Math.PI * 0.44;
      armSrc.add(pauldron, arm, saber);
      if (s > 0) {
        bp.parts.armR = { merged: buildMergedPart(armSrc), pos: [s * 0.46, 1.04, 0] };
      } else {
        armSrc.position.set(s * 0.46, 1.04, 0);
        armSrc.rotation.x = -0.25;
        bodySrc.add(armSrc);
      }

      const legSrc = new THREE.Group();
      legSrc.position.set(s * 0.2, 0.52, 0);
      legSrc.rotation.x = s * 0.22;
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 2, 5), darkIron);
      leg.position.y = -0.24;
      const shinPad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), crimson);
      shinPad.position.set(0, -0.24, 0.08);
      legSrc.add(leg, shinPad);
      bodySrc.add(legSrc);
    }
    bp.parts.body = buildMergedPart(bodySrc);
  }

  ENEMY_BLUEPRINTS.set(kind, bp);
  return bp;
}

function cloneMergedPart(mergedGroup) {
  const g = new THREE.Group();
  for (const ch of mergedGroup.children) {
    if (ch.isMesh) {
      g.add(new THREE.Mesh(ch.geometry, ch.material));
    }
  }
  return g;
}

export function buildEnemy3D(kind) {
  const bp = getEnemyBlueprint(kind);
  const g = new THREE.Group();

  const body = cloneMergedPart(bp.parts.body);
  g.add(body);

  let armR = null;
  let spiderTripA = null;
  let haloSpin = null;

  if (bp.parts.tripA) {
    spiderTripA = cloneMergedPart(bp.parts.tripA);
    g.add(spiderTripA);
  }
  if (bp.parts.armR) {
    armR = cloneMergedPart(bp.parts.armR.merged);
    armR.position.set(...bp.parts.armR.pos);
    g.add(armR);
  }
  if (bp.parts.haloSpin) {
    haloSpin = cloneMergedPart(bp.parts.haloSpin.merged);
    haloSpin.position.set(...bp.parts.haloSpin.pos);
    g.add(haloSpin);
  }

  if (kind === 'soldier' || kind === 'heavy') {
    g.rotation.x = 0.12;
  }

  const origMats = [];
  g.traverse((ch) => {
    if (ch.isMesh && !ch.userData.isOutline && !ch.userData.isShadow) {
      origMats.push([ch, ch.material]);
    }
  });
  g.userData = { kind, pooled: true, armR, spiderTripA, haloSpin, origMats };
  return g;
}

export function acquireEnemy3D(kind) {
  const bucket = ENEMY_POOL.get(kind);
  if (bucket && bucket.length > 0) {
    const m = bucket.pop();
    m.visible = true;
    m.position.set(0, 0, 0);
    m.rotation.set(kind === 'soldier' || kind === 'heavy' ? 0.12 : 0, 0, 0);
    setEnemyFlash(m, false);
    return m;
  }
  return buildEnemy3D(kind);
}

export function releaseEnemy3D(kind, mesh) {
  if (!mesh) return;
  setEnemyFlash(mesh, false);
  mesh.visible = false;
  if (!ENEMY_POOL.has(kind)) ENEMY_POOL.set(kind, []);
  const bucket = ENEMY_POOL.get(kind);
  if (bucket.length < 32) {
    bucket.push(mesh);
  }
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
