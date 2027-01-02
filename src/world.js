import * as THREE from 'three';
import { asset } from 'aura-kit/media.js';
import districtTable from '../data/districts.json' with { type: 'json' };
import islandTable from '../data/islands.json' with { type: 'json' };
import siteTable from '../data/sites.json' with { type: 'json' };
import { SKY_GROVE_SEED_BASE, SKY_GROVE_SEED_STRIDE, WORLD_SEED } from '../sim/constants.js';
import { ALTAR, createLayout } from '../sim/layout.js';
import { distToRoad, nearBridge } from '../sim/routes.js';
import { createSettlementView } from './settlement-view.js';
import { clamp, lerp, sstep } from '../sim/math.js';
import { mulberry32 } from '../sim/rng.js';
import { distToRiver, riverFrame, riverHalfW } from '../sim/river.js';
import { canalPoints } from '../sim/canals.js';
import { TASK_RULES } from '../sim/constants.js';
import { VISUAL_RIVER, nearestVisualRiver, riverCut } from './visual-river.js';
import { ISLAND_DEFS } from '../sim/sky.js';
import { PLAZA, TREE_POS, clampToIsland, groundHeight, radiusAt, rawHeight } from '../sim/terrain.js';
import { createJungle } from './jungle.js';
import { makeCanopyTexture, makeGroundTexture, mistSprite } from './look.js';
import { scaledCount } from './quality.js';
import { applyMaps, cloneModel, finishParts, instancedFromGltf, setParts, windClock } from './art-kit.js';

const TAU = Math.PI * 2;
const col = (hex) => new THREE.Color(hex);

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeGroundFallback() {
  return makeGroundTexture();
}

function makeCanopyFallback() {
  return makeCanopyTexture();
}

function makeBarkTexture() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#56463d'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 150; i++) {
      const x = Math.random() * s;
      g.strokeStyle = ['#43362f', '#6b5a4b', '#3a322f', '#7a6753'][(Math.random() * 4) | 0];
      g.globalAlpha = 0.55;
      g.lineWidth = 1 + Math.random() * 4;
      g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= s; y += 16) g.lineTo(x + Math.sin(y * 0.05 + i) * 7, y);
      g.stroke();
    }
    g.globalAlpha = 0.9;
    for (let i = 0; i < 46; i++) {
      g.fillStyle = Math.random() < 0.5 ? '#3dcaa0' : '#e8b15a';
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 1 + Math.random() * 2.4, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  });
}

function makePlazaTexture() {
  return canvasTex(512, (g, s) => {
    const c = s / 2;
    g.fillStyle = '#4f6a68'; g.fillRect(0, 0, s, s);
    for (let ring = 0; ring < 8; ring++) {
      const r0 = 40 + ring * 29, r1 = r0 + 27;
      g.strokeStyle = ring % 2 ? '#5e7d78' : '#46625f';
      g.lineWidth = 26;
      g.beginPath(); g.arc(c, c, (r0 + r1) / 2, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(22,44,46,0.75)'; g.lineWidth = 3;
      g.beginPath(); g.arc(c, c, r1, 0, TAU); g.stroke();
    }
    g.strokeStyle = 'rgba(30,54,55,0.65)'; g.lineWidth = 2.4;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU + (i % 2) * 0.08;
      g.beginPath(); g.moveTo(c + Math.cos(a) * 58, c + Math.sin(a) * 58);
      g.lineTo(c + Math.cos(a) * 250, c + Math.sin(a) * 250); g.stroke();
    }
    const grd = g.createRadialGradient(c, c, 8, c, c, 128);
    grd.addColorStop(0, '#2b7d86'); grd.addColorStop(0.55, '#163f4b'); grd.addColorStop(1, '#0f2b36');
    g.fillStyle = grd; g.beginPath(); g.arc(c, c, 124, 0, TAU); g.fill();
    g.strokeStyle = '#e7c57f'; g.lineWidth = 7; g.beginPath(); g.arc(c, c, 126, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(231,197,127,0.85)'; g.lineWidth = 3.5;
    g.beginPath(); g.arc(c, c, 102, 0, TAU); g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.save(); g.translate(c, c); g.rotate(a);
      g.fillStyle = i % 3 === 0 ? '#f6dca2' : '#6fe8df';
      g.beginPath(); g.moveTo(0, -18); g.quadraticCurveTo(20, -56, 0, -94); g.quadraticCurveTo(-20, -56, 0, -18); g.fill();
      g.restore();
    }
    g.fillStyle = '#ffe6ae'; g.beginPath(); g.arc(c, c, 17, 0, TAU); g.fill();
    g.fillStyle = 'rgba(95,170,112,0.32)';
    for (let i = 0; i < 260; i++) {
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 1 + Math.random() * 4, 0, TAU); g.fill();
    }
  });
}

function makeCloudTexture() {
  return canvasTex(128, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  });
}

export function createWorld({ scene, renderer, phone = false, quality = null, art = null }) {
  const q = quality || { foliage: phone ? 0.45 : 1, shadowMap: phone ? 1024 : 2048, shadows: true, mist: phone ? 0.5 : 1, extraFalls: phone ? 1 : 3 };
  const rng = mulberry32(WORLD_SEED);
  const dummy = new THREE.Object3D();
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  // ---------------------------------------------------------------- layout & terrain functions
  const treePos = TREE_POS;
  const plaza = PLAZA;
  const altar = ALTAR;
  const lowerY = -48;
  const PLAZA_H = rawHeight(plaza.x, plaza.z);
  const TREE_H = rawHeight(treePos.x, treePos.z);
  const riverLine = VISUAL_RIVER;
  const layout = createLayout();
  const bridges = layout.bridges;
  const roads = layout.roads;
  const bridge = bridges[0] || { x: 0, z: 0 };
  // ---------------------------------------------------------------- textures & core materials
  const groundTex = makeGroundFallback();
  const canopyTex = makeCanopyFallback();
  canopyTex.repeat.set(2, 2);
  const barkTex = makeBarkTexture();
  barkTex.repeat.set(2, 3);
  const plazaTex = makePlazaTexture();
  plazaTex.wrapS = plazaTex.wrapT = THREE.ClampToEdgeWrapping;
  const cloudTex = makeCloudTexture();
  const loader = new THREE.TextureLoader();
  const upgrade = (path, target) => loader.load(asset(path), (t) => {
    target.image = t.image;
    target.wrapS = target.wrapT = THREE.RepeatWrapping;
    target.anisotropy = maxAniso;
    target.needsUpdate = true;
  }, undefined, () => {});
  upgrade('assets/ground.jpg', groundTex);
  upgrade('assets/canopy.jpg', canopyTex);
  [groundTex, canopyTex].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; });
  if (art && art.textures && art.textures.grass_albedo) {
    groundTex.image = art.textures.grass_albedo.image;
    groundTex.needsUpdate = true;
  }
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    normalMap: art && art.textures ? art.textures.grass_normal || null : null,
    roughnessMap: art && art.textures ? art.textures.grass_rough || null : null,
    vertexColors: true, roughness: 0.95, metalness: 0,
  });
  if (groundMat.normalMap) groundMat.normalScale = new THREE.Vector2(0.85, 0.85);
  const underMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  if (art && art.textures && art.textures.canopy_albedo) {
    canopyTex.image = art.textures.canopy_albedo.image;
    canopyTex.needsUpdate = true;
  }
  if (art && art.textures && art.textures.bark_albedo) {
    barkTex.image = art.textures.bark_albedo.image;
    barkTex.needsUpdate = true;
  }
  const canopyMat = new THREE.MeshStandardMaterial({ map: canopyTex, color: 0xe7ffe8, roughness: 0.84, metalness: 0, emissive: 0x1f8a52, emissiveMap: canopyTex, emissiveIntensity: 0.06, normalMap: art && art.textures ? art.textures.canopy_normal || null : null });
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92, metalness: 0, color: 0xd9c7b4, emissive: 0x1a6a48, emissiveIntensity: 0.04, normalMap: art && art.textures ? art.textures.bark_normal || null : null });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6d8474, roughness: 0.92, metalness: 0.04, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5c3e, roughness: 0.85 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xc4ae82, roughness: 1, emissive: 0x1a6a62, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.82, metalness: 0.05 });
  // Soft teal, emerald, and warm gold. Intensities follow `tod` in `update`.
  const glowCyan = new THREE.MeshStandardMaterial({ color: 0xdffaf4, emissive: 0x1a8f84, emissiveIntensity: 0.2, roughness: 0.38 });
  const glowRose = new THREE.MeshStandardMaterial({ color: 0xe5ffe8, emissive: 0x1c8a54, emissiveIntensity: 0.18, roughness: 0.4 });
  const glowGold = new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xe8a84a, emissiveIntensity: 0.28, roughness: 0.32 });
  const glowArtParts = [];
  function addInstanced(geo, mat, cap, opts = {}) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.castShadow = !!opts.cast;
    m.receiveShadow = !!opts.receive;
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return m;
  }
  const setInst = (mesh, i, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  // ---------------------------------------------------------------- lighting, sky & fog
  const hemi = new THREE.HemisphereLight(0xd7f0c8, 0x1a3d2c, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.0);
  sun.castShadow = q.shadows !== false;
  const shadowMap = q.shadowMap || (phone ? 1024 : 2048);
  sun.shadow.mapSize.set(shadowMap, shadowMap);
  const sc = 106;
  sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
  sun.shadow.camera.near = 12; sun.shadow.camera.far = 320;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045;
  sun.target.position.set(0, 2, 0);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x9ed4a8, 0.42);
  fill.position.set(-40, 30, -30);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xb9d7ff, 0.08);
  rim.position.set(50, 28, -60);
  scene.add(rim);
  const fog = new THREE.FogExp2(0x7ec8a4, 0.00055);
  scene.fog = fog;
  scene.background = new THREE.Color(0xb7dcc0);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#1a6870') }, uHorizon: { value: new THREE.Color('#c5e6c4') },
      uSunColor: { value: new THREE.Color('#fff1cf') }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 }, uTime: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunColor; uniform vec3 uSunDir; uniform float uNight; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 base = mix(uHorizon, uTop, smoothstep(0.47, 0.9, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        base += uSunColor * (pow(sd, 150.0) * 1.1 + pow(sd, 9.0) * 0.22);
        vec2 uv = vec2(atan(d.z, d.x) * 1.6, asin(clamp(d.y, -1.0, 1.0)) * 2.2);
        vec2 cell = floor(uv * 46.0);
        float n = hash(cell);
        float tw = 0.55 + 0.45 * sin(uTime * 1.7 + n * 50.0);
        float star = step(0.985, n) * tw * smoothstep(0.02, 0.35, d.y) * uNight;
        base += vec3(0.78, 0.9, 1.0) * star;
        float cloud = hash(floor(uv * 7.0 + uTime * 0.01));
        float band = smoothstep(0.42, 0.78, cloud) * smoothstep(0.08, 0.42, d.y) * (1.0 - uNight * 0.55);
        base = mix(base, mix(uHorizon, vec3(1.0), 0.35), band * 0.28);
        gl_FragColor = vec4(base, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 18), skyMat);
  skyDome.frustumCulled = false; skyDome.renderOrder = -10;
  scene.add(skyDome);
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xe4f1ff, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const moon = new THREE.Mesh(new THREE.CircleGeometry(7, 28), moonMat);
  moon.renderOrder = -9; moon.frustumCulled = false;
  scene.add(moon);
  const TERRAIN_SEG = 128, TERRAIN_RINGS = 32;
  // Saved god-shaped terrain edits from sim state. The terrain mesh, picking,
  // and every view placement read heightHere so raised hills and hollows match.
  let terrainEdits = [];
  let terrainKey = '';
  let terrainMesh = null;
  const terrainVerts = [];
  const heightHere = (x, z) => groundHeight(x, z, terrainEdits);
  function terrainVertexY(i, s) {
    const t = i / TERRAIN_RINGS;
    const th = (s / TERRAIN_SEG) * TAU;
    const r = radiusAt(th) * t;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    let y = heightHere(x, z) - (i === TERRAIN_RINGS ? 0.22 : 0);
    const river = nearestVisualRiver(x, z);
    y -= riverCut(river.dist, river.halfW);
    return { x, y, z };
  }
  function refreshTerrainMesh() {
    if (!terrainMesh) return;
    const attr = terrainMesh.geometry.getAttribute('position');
    const arr = attr.array;
    for (let i = 0; i < terrainVerts.length; i++) {
      const v = terrainVerts[i];
      const river = nearestVisualRiver(v.x, v.z);
      arr[i * 3 + 1] = heightHere(v.x, v.z) - v.rim - riverCut(river.dist, river.halfW);
    }
    attr.needsUpdate = true;
    terrainMesh.geometry.computeVertexNormals();
  }
  function terrainMeshY(x, z) {
    const r = Math.hypot(x, z);
    let th = Math.atan2(z, x);
    if (th < 0) th += TAU;
    const R = radiusAt(th);
    const t = Math.min(1, r / Math.max(R, 1e-6));
    const fi = t * TERRAIN_RINGS;
    const fs = (th / TAU) * TERRAIN_SEG;
    const i0 = Math.min(TERRAIN_RINGS - 1, Math.floor(fi));
    const s0 = Math.floor(fs) % TERRAIN_SEG;
    const s1 = (s0 + 1) % TERRAIN_SEG;
    const a = terrainVertexY(i0, s0), b = terrainVertexY(i0, s1), c = terrainVertexY(i0 + 1, s0), d = terrainVertexY(i0 + 1, s1);
    const hit = (p, q, s) => {
      const v0x = q.x - p.x, v0z = q.z - p.z;
      const v1x = s.x - p.x, v1z = s.z - p.z;
      const v2x = x - p.x, v2z = z - p.z;
      const den = v0x * v1z - v1x * v0z;
      if (Math.abs(den) < 1e-8) return null;
      const v = (v2x * v1z - v1x * v2z) / den;
      const w = (v0x * v2z - v2x * v0z) / den;
      const u = 1 - v - w;
      if (u < -0.03 || v < -0.03 || w < -0.03) return null;
      return u * p.y + v * q.y + w * s.y;
    };
    const y = hit(a, b, c);
    return y == null ? (hit(b, d, c) ?? heightHere(x, z)) : y;
  }
  // ---------------------------------------------------------------- terrain
  {
    const SEG = TERRAIN_SEG, RINGS = TERRAIN_RINGS;
    const pos = [], colr = [], uv = [], idx = [];
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      for (let s = 0; s < SEG; s++) {
        const th = (s / SEG) * TAU;
        const R = radiusAt(th);
        const r = R * t;
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        let y = heightHere(x, z) - (i === RINGS ? 0.22 : 0);
        const river = nearestVisualRiver(x, z);
        y -= riverCut(river.dist, river.halfW);
        pos.push(x, y, z);
        terrainVerts.push({ x, z, rim: i === RINGS ? 0.22 : 0 });
        uv.push(x / 7.2, z / 7.2);
        const v = 0.96 + 0.10 * Math.sin(x * 0.31 + z * 0.17) + 0.07 * Math.cos(z * 0.4 - x * 0.13) + 0.05 * Math.sin(x * 0.09 - z * 0.11);
        const rimMix = sstep(0.82, 1.0, t);
        const bank = 1 - sstep(3.2, 18, distToRiver(x, z));
        const hx = heightHere(x + 1.1, z) - heightHere(x - 1.1, z);
        const hz = heightHere(x, z + 1.1) - heightHere(x, z - 1.1);
        const slope = Math.min(1, Math.hypot(hx, hz) * 0.55);
        const moss = 0.12 * Math.sin(x * 0.17 + z * 0.13);
        const dirt = 0.5 + 0.5 * Math.sin(x * 0.07 + z * 0.05);
        const photo = art && art.textures && art.textures.grass_albedo ? 1.08 : 1;
        colr.push(
          lerp(0.86, 0.62, rimMix) * lerp(1, 0.82, bank) * lerp(1, 0.78, slope) * v * photo * lerp(1, 1.08, dirt),
          lerp(1.08, 0.82, rimMix) * lerp(1, 1.04, bank) * lerp(1, 0.84, slope) * (v + moss) * photo,
          lerp(0.78, 0.60, rimMix) * lerp(1, 0.90, bank) * lerp(1, 0.74, slope) * v * photo,
        );
      }
    }
    for (let i = 0; i < RINGS; i++) for (let s = 0; s < SEG; s++) {
      const a = i * SEG + s, b = i * SEG + ((s + 1) % SEG), c = (i + 1) * SEG + s, d = (i + 1) * SEG + ((s + 1) % SEG);
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const terrain = new THREE.Mesh(g, groundMat);
    terrain.receiveShadow = true;
    scene.add(terrain);
    terrainMesh = terrain;
  }
  // Underside floating rock mass
  {
    const SEG = 68;
    const levels = [[1.0, -0.25, 0], [0.99, -2.4, 0.02], [0.87, -7.2, 0.07], [0.7, -14.2, 0.1], [0.48, -23.0, 0.12], [0.26, -33.0, 0.14], [0.05, -43.0, 0.06]];
    const pos = [], colr = [], idx = [];
    const cTop = col('#3e6a52'), cMid = col('#3a4550'), cLow = col('#1a2438'), cMoss = col('#1f7a56');
    for (let j = 0; j < levels.length; j++) {
      const [rf, depth, jag] = levels[j];
      for (let s = 0; s < SEG; s++) {
        const th = (s / SEG) * TAU;
        const R = radiusAt(th);
        const wob = 1 + jag * Math.sin(s * 1.7 + j * 2.3) + jag * 0.6 * Math.cos(s * 0.9 - j * 1.1);
        const rr = R * rf * wob;
        const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
        const y = (j === 0 ? groundHeight(Math.cos(th) * R, Math.sin(th) * R) - 0.15 : 0.55 + depth + 0.8 * Math.sin(s * 0.8 + j * 1.6) * Math.min(1, j * 0.4));
        pos.push(x, y, z);
        const c = new THREE.Color().copy(cTop).lerp(cMid, clamp(j / 3, 0, 1)).lerp(cLow, clamp((j - 2) / 4, 0, 1));
        if (j === 0) c.lerp(cMoss, 0.72);
        else if (j > 2 && (s + j) % 5 === 0) c.lerp(col('#1a6a62'), 0.4);
        const sh = 0.82 + 0.28 * Math.abs(Math.sin(s * 0.63 + j * 1.9));
        colr.push(c.r * sh, c.g * sh, c.b * sh);
      }
    }
    for (let j = 0; j < levels.length - 1; j++) for (let s = 0; s < SEG; s++) {
      const a = j * SEG + s, b = j * SEG + ((s + 1) % SEG), c = (j + 1) * SEG + s, d = (j + 1) * SEG + ((s + 1) % SEG);
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx); g.computeVertexNormals();
    underMat.emissive = col('#14624a');
    underMat.emissiveIntensity = 0;
    const m = new THREE.Mesh(g, underMat);
    scene.add(m);
  }
  // Lower world far below (a second living world under the clouds)
  const lowerRoot = new THREE.Group();
  lowerRoot.name = 'lower-world';
  scene.add(lowerRoot);
  {
    const lower = new THREE.Mesh(new THREE.CircleGeometry(190, 64), new THREE.MeshStandardMaterial({ color: 0x0c3a49, roughness: 0.88, metalness: 0.04 }));
    lower.rotation.x = -Math.PI / 2; lower.position.y = lowerY - 3;
    lowerRoot.add(lower);
    const lGeo = new THREE.IcosahedronGeometry(1, 1);
    const lMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    const lmesh = addInstanced(lGeo, lMat, 78);
    const tints = ['#1f6f5e', '#2a806b', '#1b5d57', '#3b8f6c', '#246e78', '#4a8d75'].map(col);
    for (let i = 0; i < 78; i++) {
      const a = rng() * TAU, r = 36 + rng() * 92;
      const s = 6.0 + rng() * 12.5;
      setInst(lmesh, i, Math.cos(a) * r, lowerY - 2 + s * 0.25, Math.sin(a) * r, s, s * 0.55, s, rng() * TAU);
      lmesh.setColorAt(i, tints[i % tints.length].clone().multiplyScalar(0.7 + rng() * 0.4));
    }
    lmesh.count = 78; lmesh.instanceMatrix.needsUpdate = true; lmesh.instanceColor.needsUpdate = true;
    lowerRoot.add(lmesh);
    const lp = [], lc = [];
    const lightCols = [new THREE.Color('#ffd27a'), new THREE.Color('#7ee0c8'), new THREE.Color('#3dcaa0')];
    for (let i = 0; i < 160; i++) {
      const a = rng() * TAU, r = 28 + rng() * 100;
      lp.push(Math.cos(a) * r, lowerY - 1 + rng() * 3, Math.sin(a) * r);
      const c = lightCols[(rng() * 3) | 0]; lc.push(c.r, c.g, c.b);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    const lpts = new THREE.Points(lg, new THREE.PointsMaterial({ size: 1.1, map: cloudTex, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    lowerRoot.add(lpts);
  }
  // ---------------------------------------------------------------- rivers, waterfall, roads, plaza
  function makeRibbon(line, halfW, yOff, material, uAcross = 1, vScale = 0.12, crown = 0, flat = 0) {
    const n = line.length;
    const pos = [], uv = [], idx = [];
    const across = 7;
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const hw = typeof halfW === 'function' ? halfW(i) : halfW;
      let level = 0;
      if (flat > 0) {
        let top = -1e9;
        for (let k = 0; k < across; k++) {
          const u = k / (across - 1);
          const off = (u - 0.5) * 2 * hw * 0.55;
          top = Math.max(top, terrainMeshY(line[i].x + nx * off, line[i].z + nz * off));
        }
        level = top + flat;
      }
      for (let k = 0; k < across; k++) {
        const u = k / (across - 1);
        const off = (u - 0.5) * 2 * hw;
        const x = line[i].x + nx * off, z = line[i].z + nz * off;
        const y = flat > 0
          ? level + crown * Math.sin(u * Math.PI)
          : groundHeight(x, z) - riverCut(nearestVisualRiver(x, z).dist, nearestVisualRiver(x, z).halfW) + yOff + crown * Math.sin(u * Math.PI);
        pos.push(x, y, z);
        uv.push(u * uAcross, (i * 0.55) * vScale);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < across - 1; k++) {
      const a = i * across + k, b = a + 1, c = a + across, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.receiveShadow = false;
    scene.add(m); return m;
  }
  makeRibbon(riverLine, (i) => riverHalfW(i) * 1.22 + 0.35, 0, new THREE.MeshStandardMaterial({ color: 0x1a7f74, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 1, 0.12, 0, 0.045);
  const waterMat = new THREE.ShaderMaterial({
    transparent: false, depthWrite: true, fog: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uDeep: { value: new THREE.Color('#0e7d74') }, uShallow: { value: new THREE.Color('#3dbeae') }, uGlow: { value: new THREE.Color('#d7fff4') }, uNrm: { value: (() => { if (art && art.textures && art.textures.water_normal) return art.textures.water_normal; const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); t.needsUpdate = true; return t; })() } },
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vWorld; uniform float uTime; uniform float uNight; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uGlow; uniform sampler2D uNrm;
      void main(){
        float across = abs(vUv.x - 0.5) * 2.0;
        float deep = 1.0 - smoothstep(0.08, 0.78, across);
        vec2 flowA = vUv * vec2(3.2, 14.0) + vec2(uTime * 0.025, -uTime * 0.11);
        vec2 flowB = vUv * vec2(5.0, 9.0) + vec2(-uTime * 0.04, -uTime * 0.07);
        vec3 n1 = texture2D(uNrm, flowA).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(uNrm, flowB).xyz * 2.0 - 1.0;
        vec3 nrm = normalize(vec3(n1.xy + n2.xy, 1.0));
        vec3 c = mix(uShallow, uDeep, deep);
        c = mix(c, vec3(0.42, 0.78, 0.70), (1.0 - deep) * 0.5);
        float flowBand = 0.5 + 0.5 * sin(vUv.y * 22.0 - uTime * 2.6 + nrm.y * 4.0);
        c *= 0.90 + flowBand * 0.16;
        float spec = pow(max(0.0, nrm.x * 0.35 + nrm.y * 0.2 + 0.55), 24.0);
        c += vec3(0.55, 0.78, 0.76) * spec * 0.10;
        float foamLine = smoothstep(0.80, 1.0, across);
        float foamWave = 0.40 + 0.60 * sin(vUv.y * 14.0 - uTime * 1.6 + nrm.x);
        c = mix(c, vec3(0.62, 0.86, 0.80), foamLine * foamWave * 0.55);
        c *= mix(1.0, 0.86, uNight);
        c += uGlow * deep * uNight * 0.16;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const riverMesh = makeRibbon(riverLine, (i) => riverHalfW(i) * 1.22, 0, waterMat, 1, 0.12, 0.02, 0.09);
  riverMesh.renderOrder = 2;
  // Dug river channels and task site markers are drawn from sim state each frame.
  const canalMeshes = [];
  function ensureCanalMesh(canal) {
    const pts = canalPoints(canal, 11);
    const mesh = makeRibbon(pts, canal.halfWidth, 0, waterMat, 1, 0.12, 0.02, 0.1);
    mesh.renderOrder = 2;
    canalMeshes.push(mesh);
    return mesh;
  }
  const taskPins = [];
  function ensureTaskPin(i) {
    while (taskPins.length <= i) {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x8fdfff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 5;
      const fillMat = new THREE.MeshBasicMaterial({ color: 0x8fdfff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
      const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 32), fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.renderOrder = 4;
      group.add(fill, ring);
      group.visible = false;
      scene.add(group);
      taskPins.push({ group, fill, ring });
    }
    return taskPins[i];
  }
  const wfMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uTint: { value: new THREE.Color('#c8f3e4') } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uNight; uniform vec3 uTint;
      void main(){
        float flow = vUv.y * 12.0 + uTime * 2.6;
        float st = sin(flow + sin(vUv.x * 14.0 + uTime * 1.3) * 1.6) * 0.5 + 0.5;
        st = smoothstep(0.35, 0.9, st);
        float side = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float fade = smoothstep(1.0, 0.28, vUv.y) * smoothstep(0.0, 0.06, vUv.y);
        vec3 c = mix(vec3(0.35, 0.82, 0.9), uTint, st);
        c += vec3(0.55, 0.75, 0.8) * pow(st, 3.0) * 0.4;
        c += vec3(0.45, 0.75, 0.62) * uNight * 0.28;
        c += vec3(1.0, 0.84, 0.5) * uNight * st * 0.08;
        gl_FragColor = vec4(c, side * fade * (0.55 + st * 0.35));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  {
    const ends = [0, riverLine.length - 1];
    for (const endIndex of ends) {
      const fr = riverFrame(endIndex);
      const dir = Math.atan2(fr.tz, fr.tx);
      const endR = radiusAt(dir) - 1.4;
      const ex = Math.cos(dir) * endR, ez = Math.sin(dir) * endR;
      const gf = new THREE.PlaneGeometry(6.4, 46, 1, 14);
      const p = gf.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, -0.018 * y * y); }
      gf.computeVertexNormals();
      const fall = new THREE.Mesh(gf, wfMat);
      const outward = endIndex === 0 ? -1 : 1;
      fall.position.set(ex + fr.tx * 1.6 * outward, groundHeight(ex, ez) - 20.5, ez + fr.tz * 1.6 * outward);
      fall.lookAt(ex + fr.tx * 24 * outward, fall.position.y, ez + fr.tz * 24 * outward);
      fall.renderOrder = 3;
      scene.add(fall);
      const lipModel = (art && art.models && (art.models.fall_top || art.models.fall_rock)) || null;
      if (lipModel) {
        const lip = cloneModel(lipModel, art.textures);
        if (lip) {
          lip.position.set(riverLine[endIndex].x, groundHeight(riverLine[endIndex].x, riverLine[endIndex].z) - 0.15, riverLine[endIndex].z);
          lip.rotation.y = dir;
          lip.scale.setScalar(art.models.fall_top ? 1.35 : 1.6);
          scene.add(lip);
        }
      }
    }
    const fr = riverFrame(riverLine.length - 1);
    const dir = Math.atan2(fr.tz, fr.tx);
    const endR = radiusAt(dir) - 1.4;
    const ex = Math.cos(dir) * endR, ez = Math.sin(dir) * endR;
    const mistMap = mistSprite();
    const mistMat = new THREE.MeshBasicMaterial({ map: mistMap, color: 0xd7f4ea, transparent: true, opacity: 0.28, depthWrite: false, fog: false });
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), mistMat);
    mist.position.set(ex + fr.tx * 3.2, groundHeight(ex, ez) - 36, ez + fr.tz * 3.2);
    mist.lookAt(ex + fr.tx * 20, mist.position.y, ez + fr.tz * 20);
    scene.add(mist);
    const extraFalls = q.extraFalls || 1;
    for (let fi = 0; fi < extraFalls; fi++) {
      const a = dir + 1.7 + fi * 1.9;
      const rr = radiusAt(a) - 1.2;
      const fx = Math.cos(a) * rr, fz = Math.sin(a) * rr;
      const extra = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 28, 1, 8), wfMat);
      extra.position.set(fx, groundHeight(fx, fz) - 13.5, fz);
      extra.lookAt(fx + Math.cos(a) * 18, extra.position.y, fz + Math.sin(a) * 18);
      extra.renderOrder = 3;
      scene.add(extra);
    }
  }
  const settlementView = createSettlementView({ scene, art });
    // Landmark sites (positions shared by landmarks, buildings, flora and jobs)
    const siteList = siteTable.map((s) => ({ key: s.key, x: s.x, z: s.z, r: s.r, name: s.name }));
    const sites = {}; siteList.forEach((s) => { sites[s.key] = s; });
    const distToSites = (x, z) => { let m = 1e9; for (const s of siteList) { const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < m) m = d; } return m; };
  // Roads and bridges are sim records. settlementView draws them.
  // Plaza
  {
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.2, 7.5, 56), pathMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(plaza.x, PLAZA_H + 0.055, plaza.z); ring.receiveShadow = true; scene.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(6.2, 56), plazaMat);
    disc.rotation.x = -Math.PI / 2; disc.position.set(plaza.x, PLAZA_H + 0.075, plaza.z); disc.receiveShadow = true; scene.add(disc);
  }
  // ---------------------------------------------------------------- fields
  const fields = layout.fields.map((f) => ({ x: f.x, z: f.z, rot: f.rot }));
  const fieldMesh = addInstanced(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), fields.length);
  fieldMesh.receiveShadow = true;
  const fieldTints = ['#7d9a4d', '#a4aa55', '#5f9a60', '#c2a75a', '#6fa75b', '#9e9f4b'].map(col);
  // Spend the prototype house draws so later decorative flora stays on the same stream.
  {
      const districts = districtTable.map((d) => ({ cx: d.cx, cz: d.cz, rMin: d.rMin, rMax: d.rMax, count: d.count }));
      const ghost = [];
      for (const d of districts) {
        let made = 0, localTries = 0;
        while (made < d.count && localTries < 3200) {
          localTries++;
          const ang = rng() * TAU, rad = d.rMin + rng() * (d.rMax - d.rMin);
          const x = d.cx + Math.cos(ang) * rad, z = d.cz + Math.sin(ang) * rad;
          if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - 7.5) continue;
          if (distToRiver(x, z) < 6.6) continue;
          if (Math.hypot(x - treePos.x, z - treePos.z) < 8.8 || Math.hypot(x - altar.x, z - altar.z) < 4.4) continue;
          if (Math.hypot(x - plaza.x, z - plaza.z) < 10.4) continue;
          if (distToSites(x, z) < 3.8) continue;
          if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 6.2)) continue;
          if (nearBridge(x, z, bridges, 6.0)) continue;
          if (ghost.some((b) => Math.hypot(b.x - x, b.z - z) < 5.3)) continue;
          rng(); rng();
          ghost.push({ x, z });
          made++;
        }
      }
  }
  const buildings = layout.buildings.map((b) => ({ ...b }));
  const obstacles = [{ x: treePos.x, z: treePos.z, r: 2.9 }, { x: altar.x, z: altar.z, r: 1.6 }];
  const fieldBases = [];
  const fieldScorch = new THREE.Color('#6a5430');
  let shownEra = 0;
  function refreshEra(era) {
    shownEra = era;
    obstacles.length = 0;
    obstacles.push({ x: treePos.x, z: treePos.z, r: 2.9 }, { x: altar.x, z: altar.z, r: 1.6 });
      for (const s of siteList) obstacles.push({ x: s.x, z: s.z, r: s.r });
    for (const b of buildings) {
      if (b.unlockEra > era) continue;
        const growth = 1 + Math.min(0.66, (era - b.unlockEra) * 0.12);
      const rBase = (1.55 + b.variant * 0.55) * growth;
      obstacles.push({ x: b.x, z: b.z, r: rBase + 0.55 });
    }
    fieldMesh.count = era >= 1 ? fields.length : 0; fieldMesh.visible = era >= 1;
    fieldMesh.instanceMatrix.needsUpdate = true; if (fieldMesh.instanceColor) fieldMesh.instanceColor.needsUpdate = true;
  }
  fields.forEach((f, i) => {
    setInst(fieldMesh, i, f.x, groundHeight(f.x, f.z) + 0.1, f.z, 3.3 + (i % 2) * 0.7, 1, 2.5, f.rot);
    fieldBases[i] = fieldTints[i % fieldTints.length].clone();
    fieldMesh.setColorAt(i, fieldBases[i]);
  });
  function applyWear(structures, era) {
    const wearOf = new Map();
    if (structures) {
      for (const s of structures) {
        if (s.kind !== 'building' && s.kind !== 'field') continue;
        const wear = s.collapsed ? 1 : Math.max(0, Math.min(1, 1 - (s.integrity == null ? 1 : s.integrity)));
        wearOf.set(s.kind + ':' + s.layoutIndex, wear);
      }
    }
    if (era >= 1) {
      for (let i = 0; i < fields.length; i++) {
        const wear = wearOf.get('field:' + i) || 0;
        if (fieldBases[i]) fieldMesh.setColorAt(i, fieldBases[i].clone().lerp(fieldScorch, wear));
      }
      if (fieldMesh.instanceColor) fieldMesh.instanceColor.needsUpdate = true;
    }
  }
  // Lantern posts around the plaza
  const lanternSpots = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.25;
    const x = plaza.x + Math.cos(a) * 8.3, z = plaza.z + Math.sin(a) * 8.3;
    lanternSpots.push({ x, z, y: groundHeight(x, z) });
  }
  const poleMesh = addInstanced(new THREE.CylinderGeometry(0.055, 0.075, 1, 5), woodMat, lanternSpots.length, { cast: true });
  const lanternMesh = addInstanced(new THREE.OctahedronGeometry(1, 0), glowGold, lanternSpots.length);
  lanternSpots.forEach((l, i) => {
    setInst(poleMesh, i, l.x, l.y + 1.25, l.z, 1, 2.5, 1);
    setInst(lanternMesh, i, l.x, l.y + 2.65, l.z, 0.2, 0.28, 0.2);
  });
  poleMesh.count = lanternMesh.count = lanternSpots.length;
  poleMesh.instanceMatrix.needsUpdate = lanternMesh.instanceMatrix.needsUpdate = true;
  // Standing stones
  {
    const N = 9;
    const stones = addInstanced(new THREE.BoxGeometry(1, 1, 1), stoneMat, N, { cast: true });
    let si = 0;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU + 0.5;
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.5) continue;
      const rr = 7.6 + (i % 2) * 0.7;
      const x = treePos.x + Math.cos(a) * rr, z = treePos.z + Math.sin(a) * rr;
      const h = 2.2 + (i % 3) * 0.55;
      setInst(stones, si, x, groundHeight(x, z) + h * 0.45, z, 0.72, h, 0.42, -a + 0.3, 0.05 * Math.sin(i * 2.1), 0.07 * Math.cos(i * 1.7));
      stones.setColorAt(si, col(i % 2 ? '#6c8a84' : '#7b8d87'));
      si++;
    }
    stones.count = si; stones.instanceMatrix.needsUpdate = true; stones.instanceColor.needsUpdate = true;
  }
  // ---------------------------------------------------------------- the World Tree
  const treeLight = new THREE.PointLight(0xffc56a, 6, 28, 2);
  treeLight.position.set(treePos.x, TREE_H + 12, treePos.z + 1);
  scene.add(treeLight);
  const proceduralTree = [];
  {
    const trunkGeo = new THREE.CylinderGeometry(0.72, 1.12, 1, 10);
    const parts = [
      [0, 5.3, 0, 2.15, 10.6, 2.15, 0.02, 0.02],
      [-1.35, 4.3, 0.25, 1.45, 9.0, 1.45, 0.22, 0.2],
      [1.35, 4.1, -0.35, 1.5, 8.6, 1.5, -0.2, -0.25],
      [0.4, 11.2, 0.3, 1.45, 7.5, 1.45, 0.1, -0.18],
    ];
    for (const [px, py, pz, sx, sy, sz, rz, rx] of parts) {
      const m = new THREE.Mesh(trunkGeo, barkMat);
      m.position.set(treePos.x + px, TREE_H + py, treePos.z + pz);
      m.scale.set(sx, sy, sz); m.rotation.set(rx, 0, rz);
      m.castShadow = true; m.receiveShadow = true; scene.add(m);
      proceduralTree.push(m);
    }
    const rootAngles = [0.95, 1.5, 2.1, 2.7, 3.35, 4.0, 4.6, 5.25];
    for (let k = 0; k < rootAngles.length; k++) {
      const a = rootAngles[k];
      const dx = Math.cos(a), dz = Math.sin(a);
      const p0 = new THREE.Vector3(treePos.x + dx * 1.7, TREE_H + 2.9 + (k % 3) * 0.4, treePos.z + dz * 1.7);
      const p1 = new THREE.Vector3(treePos.x + dx * 4.4, TREE_H + 2.8 + (k % 2) * 0.5, treePos.z + dz * 4.4);
      const rr = 7.2 + (k % 3) * 1.1;
      const ex = treePos.x + dx * rr, ez = treePos.z + dz * rr;
      const p2 = new THREE.Vector3(ex, groundHeight(ex, ez) + 0.25, ez);
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      const root = new THREE.Mesh(new THREE.TubeGeometry(curve, 11, 0.5 + (k % 3) * 0.08, 5, false), barkMat);
      root.castShadow = true; root.receiveShadow = true; scene.add(root);
      proceduralTree.push(root);
    }
    const veinGeo = new THREE.TorusGeometry(1, 0.05, 5, 20);
    const veinMesh = addInstanced(veinGeo, glowCyan, 4);
    const veinYs = [3.8, 6.6, 9.4, 12.0];
    veinYs.forEach((y, i) => {
      const s = 2.55 - i * 0.22;
      setInst(veinMesh, i, treePos.x + Math.sin(i) * 0.2, TREE_H + y, treePos.z + Math.cos(i) * 0.2, s, s, s, 0, Math.PI / 2 + 0.1 * Math.sin(i * 2), 0.12 * Math.cos(i));
    });
    veinMesh.count = 4; veinMesh.instanceMatrix.needsUpdate = true;
    const clusters = [
      [0, 17.4, 0, 5.2], [4.6, 15.6, 1.5, 4.2], [-4.9, 15.8, 1.1, 4.3], [2.4, 15.2, -4.6, 4.1], [-2.9, 15.6, -4.2, 4.2],
      [7.6, 18.0, -1.0, 3.8], [-7.9, 18.2, -1.2, 3.9], [0.2, 20.0, 5.7, 4.0], [0.6, 20.4, -6.0, 3.8],
      [3.6, 21.0, 2.4, 3.6], [-3.4, 21.4, 2.2, 3.5], [0, 23.1, -0.4, 4.1], [5.1, 19.4, -4.4, 3.3], [-5.4, 19.6, -3.9, 3.4],
      [-2.2, 22.6, -3.4, 3.0], [2.6, 22.8, 3.2, 3.1],
    ];
    const canopyMesh = addInstanced(new THREE.IcosahedronGeometry(1, 1), canopyMat, clusters.length, { cast: true, receive: true });
    const tints = ['#ffffff', '#e6fff2', '#f3e8ff', '#dcfff7', '#e9ffe2'].map(col);
    clusters.forEach(([x, y, z, s], i) => {
      setInst(canopyMesh, i, treePos.x + x, TREE_H + y, treePos.z + z, s, s * 0.58, s * 0.94, i * 0.9, 0.12 * Math.sin(i), 0.1 * Math.cos(i * 1.4));
      canopyMesh.setColorAt(i, tints[i % tints.length]);
    });
    canopyMesh.count = clusters.length; canopyMesh.instanceMatrix.needsUpdate = true; canopyMesh.instanceColor.needsUpdate = true;
    const vineMesh = addInstanced(new THREE.CylinderGeometry(0.055, 0.04, 1, 5), new THREE.MeshStandardMaterial({ color: 0x2f6b5a, roughness: 0.9 }), 22);
    const bulbRose = addInstanced(new THREE.OctahedronGeometry(1, 0), glowRose, 26);
    const bulbCyan = addInstanced(new THREE.OctahedronGeometry(1, 0), glowCyan, 26);
    const bulbGold = addInstanced(new THREE.OctahedronGeometry(1, 0), glowGold, 20);
    let vi = 0, bri = 0, bci = 0, bgi = 0;
    const addVine = (x, yTop, z, len, kind) => {
      if (vi >= 22) return;
      setInst(vineMesh, vi, x, yTop - len / 2, z, 1, len, 1, rng() * TAU);
      vi++;
      const n = 2 + ((rng() * 2) | 0);
      for (let j = 0; j < n; j++) {
        const by = yTop - len * (0.35 + (j / n) * 0.62);
        const s = 0.15 + rng() * 0.2 + (j === n - 1 ? 0.08 : 0);
        if (kind === 0 && bri < 26) { setInst(bulbRose, bri++, x, by, z, s, s * 1.35, s); }
        else if (kind === 1 && bci < 26) { setInst(bulbCyan, bci++, x, by, z, s, s * 1.35, s); }
        else if (bgi < 20) { setInst(bulbGold, bgi++, x, by, z, s * 1.25, s * 1.5, s * 1.25); }
        else if (bci < 26) { setInst(bulbCyan, bci++, x, by, z, s, s * 1.35, s); }
      }
    };
    for (let i = 0; i < 18; i++) {
      const c = clusters[1 + (i % 11)];
      const a = rng() * TAU, rr = c[3] * (0.55 + rng() * 0.35);
      addVine(treePos.x + c[0] + Math.cos(a) * rr, TREE_H + c[1] - c[3] * 0.22, treePos.z + c[2] + Math.sin(a) * rr, 4.5 + rng() * 7.5, i % 3);
    }
    addVine(treePos.x + 3.8, TREE_H + 14.6, treePos.z + 4.6, 9.5, 2);
    addVine(treePos.x - 3.6, TREE_H + 14.8, treePos.z + 4.2, 10.2, 0);
    addVine(treePos.x + 0.4, TREE_H + 15.4, treePos.z + 6.0, 9.0, 1);
    addVine(treePos.x - 1.0, TREE_H + 15.2, treePos.z - 6.6, 8.0, 1);
    vineMesh.count = vi; bulbRose.count = bri; bulbCyan.count = bci; bulbGold.count = bgi;
    [vineMesh, bulbRose, bulbCyan, bulbGold].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    if (art && art.models && art.models.great_tree) {
        const planted = cloneModel(art.models.great_tree, art.textures);
      if (planted) {
        planted.position.set(treePos.x, TREE_H, treePos.z);
        planted.scale.setScalar(1.08);
        planted.traverse((obj) => { if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; } });
        scene.add(planted);
        canopyMesh.visible = false;
        vineMesh.visible = false;
        bulbRose.visible = false;
        bulbCyan.visible = false;
        bulbGold.visible = false;
        veinMesh.visible = false;
        for (const mesh of proceduralTree) mesh.visible = false;
      }
    }
  }
  // Altar
  const altarLight = new THREE.PointLight(0xffc56a, 8, 16, 2);
  altarLight.position.set(altar.x, groundHeight(altar.x, altar.z) + 2.2, altar.z);
  scene.add(altarLight);
  const altarCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffc56a, emissiveIntensity: 0.8, roughness: 0.18, metalness: 0.12 }));
  {
    const ay = groundHeight(altar.x, altar.z);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.65, 0.72, 10), stoneMat);
    ped.position.set(altar.x, ay + 0.36, altar.z); ped.castShadow = true; ped.receiveShadow = true; scene.add(ped);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.3, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x93b0a6, roughness: 0.7 }));
    top.position.set(altar.x, ay + 0.8, altar.z); top.castShadow = true; scene.add(top);
    altarCrystal.position.set(altar.x, ay + 2.55, altar.z);
    altarCrystal.scale.set(1, 1.65, 1); altarCrystal.castShadow = true; scene.add(altarCrystal);
    const mini = addInstanced(new THREE.OctahedronGeometry(0.14, 0), glowGold, 3);
    for (let i = 0; i < 3; i++) {
      const a = 0.6 + i * 2.09;
      setInst(mini, i, altar.x + Math.cos(a) * 1.12, ay + 1.12, altar.z + Math.sin(a) * 1.12, 1, 1.5, 1);
    }
    mini.count = 3; mini.instanceMatrix.needsUpdate = true;
  }
    // ---------------------------------------------------------------- landmark sites
    const siteGroups = {};
    let skyBeam = null, skyOrbs = [];
    {
      const addBox = (parent, w, h, d, mat, x, y, z, ry = 0, cast = true) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
      };
      const addCyl = (parent, rt, rb, h, seg, mat, x, y, z, cast = true) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
        m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
      };
      const addCrystal = (parent, mat, x, y, z, s, rz = 0) => {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat);
        m.position.set(x, y, z); m.scale.set(s * 0.55, s * 1.6, s * 0.55); m.rotation.z = rz; parent.add(m); return m;
      };
      const clothMats = ['#c7564b', '#3f8f8b', '#d9a44a', '#7a62b8', '#4f8a4f', '#b8613e'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }));
      const darkRoof = new THREE.MeshStandardMaterial({ color: 0x8a4e38, roughness: 0.8 });
      const tileRoof = new THREE.MeshStandardMaterial({ color: 0x9a5a3f, roughness: 0.8 });
      const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5, metalness: 0.5 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a44e, roughness: 0.4, metalness: 0.55 });
      const rockMat2 = new THREE.MeshStandardMaterial({ color: 0x5f6d72, roughness: 0.95, flatShading: true });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x8ea6a0, roughness: 0.72 });
      const sailMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc0, roughness: 0.9, side: THREE.DoubleSide });
      const starMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffc56a, emissiveIntensity: 1.1, roughness: 0.18 });
      // Artisan Workshop
      {
        const s = sites.workshop, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        addBox(g, 5.2, 2.6, 4.0, woodMat, 0, 1.3, 0);
        addBox(g, 5.9, 0.22, 4.7, tileRoof, -0.2, 3.0, 0).rotation.z = 0.2;
        addBox(g, 5.9, 0.22, 4.7, darkRoof, 0.25, 3.18, 0).rotation.z = -0.5;
        for (const [ox, oz] of [[-2.9, 1.9], [2.9, 1.9]]) {
          addCyl(g, 0.55, 0.8, 1.5, 8, stoneMat, ox, 0.75, oz);
          addCyl(g, 0.4, 0.4, 0.2, 8, glowGold, ox, 1.56, oz, false);
        }
        addBox(g, 1.2, 0.42, 0.7, stoneMat, -1.6, 0.5, 3.0, 0.4);
        addBox(g, 0.8, 0.3, 0.5, ironMat, -1.5, 0.86, 2.95, 0.4);
        for (let i = 0; i < 4; i++) addCyl(g, 0.32, 0.36, 0.7, 7, woodMat, 3.2 + (i % 2) * 0.8, 0.35, 2.2 + ((i / 2) | 0) * 0.8);
        siteGroups.workshop = g;
      }
      // Lantern Market
      {
        const s = sites.market, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU, rr = 4.3, sx = Math.cos(a) * rr, sz = Math.sin(a) * rr, ry = -a + Math.PI / 2;
          addCyl(g, 0.09, 0.11, 2.1, 5, woodMat, sx, 1.05, sz);
          addBox(g, 1.9, 0.14, 1.2, woodMat, sx, 1.0, sz, ry);
          addBox(g, 2.3, 0.1, 1.6, clothMats[i % clothMats.length], sx, 2.32, sz, ry, false).rotation.z = 0.12;
          addBox(g, 1.2, 0.4, 0.8, clothMats[(i + 2) % clothMats.length], sx, 0.5, sz, ry);
        }
        addCyl(g, 0.18, 0.24, 3.0, 8, woodMat, 0, 1.5, 0);
        const lantern = addCrystal(g, glowGold, 0, 3.45, 0, 0.6); lantern.rotation.y = 0.4;
        addCyl(g, 1.4, 1.7, 0.2, 14, stoneMat, 0, 0.1, 0);
        siteGroups.market = g;
      }
      // Crystal Mine
      {
        const s = sites.mine, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        for (const [ox, oz, sc] of [[-3, -1, 2.6], [2.6, -1.6, 3.1], [0.4, -4.0, 2.3], [-3.4, 2.2, 1.7], [3.2, 2.4, 1.9]]) {
          const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockMat2);
          r.position.set(ox, sc * 0.55, oz); r.scale.set(sc, sc * 0.85, sc * 0.9); r.rotation.set(ox, oz, ox * 0.4); r.castShadow = true; g.add(r);
        }
        for (const [ox, oz, sc, rz] of [[-1.2, 2.6, 0.9, 0.3], [1.4, 3.0, 1.1, -0.25], [0.2, 1.8, 0.7, 0.1]]) addCrystal(g, glowCyan, ox, sc * 1.15, oz, sc, rz);
        addBox(g, 0.28, 2.8, 0.28, woodMat, -1.7, 1.4, 4.6); addBox(g, 0.28, 2.8, 0.28, woodMat, 1.7, 1.4, 4.6);
        addBox(g, 4.2, 0.3, 0.36, woodMat, 0, 2.9, 4.6);
        siteGroups.mine = g;
      }
      // Stargazer Lookout
      {
        const s = sites.lookout, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        addCyl(g, 2.3, 2.8, 0.8, 12, stoneMat, 0, 0.4, 0);
        addCyl(g, 1.7, 2.1, 0.38, 12, trimMat, 0, 0.95, 0);
        addCyl(g, 0.14, 0.24, 2.6, 6, woodMat, 0, 2.3, 0);
        const tube = addCyl(g, 0.28, 0.42, 3.2, 10, brassMat, 0, 3.7, 0);
        tube.rotation.x = 1.0; tube.rotation.z = 0.3;
        addCrystal(g, glowCyan, 0, 5.3, 0, 0.5, 0.5);
        const orb = addCrystal(g, starMat, 0, 4.5, 0, 0.4, 1.2); orb.rotation.y = 0.7;
        siteGroups.lookout = g;
      }
      // River Harbor
      {
        const s = sites.harbor, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        for (let i = 0; i < 9; i++) addBox(g, 2.4, 0.14, 0.38, woodMat, 0, 0.28 + 0.02 * Math.sin(i), -3.4 + i * 0.9);
        for (const sx of [-1.05, 1.05]) addBox(g, 0.16, 0.28, 8.0, woodMat, sx, 0.46, 0.2);
        for (const pz of [-3.2, 0.2, 3.4]) addCyl(g, 0.1, 0.12, 1.1, 6, woodMat, 1.35, 0.2, pz);
        for (const [lx, lz] of [[-1.2, -2.8], [1.2, 1.6], [-1.2, 3.2]]) { addCyl(g, 0.07, 0.09, 2.5, 5, woodMat, lx, 1.4, lz); addCrystal(g, glowGold, lx, 2.85, lz, 0.32); }
        addBox(g, 1.5, 0.6, 4.6, new THREE.MeshStandardMaterial({ color: 0x77543a, roughness: 0.85 }), 3.5, 0.45, 1.4, 0.4);
        addBox(g, 0.12, 2.5, 0.12, woodMat, 3.5, 1.85, 1.0, 0.4);
        addBox(g, 0.08, 1.5, 1.7, sailMat, 3.5, 1.95, 1.0, 0.4);
        if (art && art.models && art.models.harbor) {
          const dock = cloneModel(art.models.harbor, art.textures);
          if (dock) g.add(dock);
        }
        siteGroups.harbor = g;
      }
      // Skyport
      {
        const s = sites.skyport, g = new THREE.Group(), y = groundHeight(s.x, s.z); g.position.set(s.x, y, s.z); scene.add(g);
        for (const sx of [-3.4, 3.4]) {
          addCyl(g, 0.55, 0.85, 5.6, 8, stoneMat, sx, 2.8, 0);
          addCyl(g, 0.7, 0.55, 0.4, 8, trimMat, sx, 5.8, 0);
          const o = addCrystal(g, glowCyan, sx, 6.55, 0, 0.75); skyOrbs.push(o);
        }
        addBox(g, 7.6, 0.4, 0.7, stoneMat, 0, 5.95, 0);
        addBox(g, 8.4, 0.18, 3.4, stoneMat, 0, 0.12, 1.6);
        addCyl(g, 0.18, 0.22, 2.4, 6, woodMat, -2.2, 1.2, 2.4);
        addCyl(g, 0.18, 0.22, 2.4, 6, woodMat, 2.2, 1.2, 2.4);
        const pad = new THREE.Mesh(new THREE.CircleGeometry(2.8, 32), new THREE.MeshBasicMaterial({ color: 0x66ecff, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }));
        pad.rotation.x = -Math.PI / 2; pad.position.y = 0.14; g.add(pad);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.1, 6, 40), glowCyan); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.16; g.add(ring);
        skyBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 90, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xb7f0d8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        skyBeam.position.set(0, 46, 0); skyBeam.visible = false; g.add(skyBeam);
        if (art && art.models && art.models.skyport) {
          const port = cloneModel(art.models.skyport, art.textures);
          if (port) g.add(port);
        }
        siteGroups.skyport = g;
      }
    }
  // ---------------------------------------------------------------- flora & clutter
    const treePlaced = [];
    const foliageSlots = [];
    const allSpots = buildings.map((b) => ({ x: b.x, z: b.z, r: 3.25 })).concat(siteList.map((s) => ({ x: s.x, z: s.z, r: s.r + 2.3 })));
  function distToSpots(x, z, spots) {
    let m = 1e9;
    for (const s of spots) { const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < m) m = d; }
    return m;
  }
  function floraFree(x, z, tree = true) {
    const r = Math.hypot(x, z);
    if (r > radiusAt(Math.atan2(z, x)) - (tree ? 3.8 : 2.4)) return false;
      if (distToRiver(x, z) < (tree ? 5.5 : 3.6)) return false;
    if (distToSpots(x, z, allSpots) < (tree ? 2.6 : 0.8)) return false;
    if (Math.hypot(x - treePos.x, z - treePos.z) < (tree ? 10.5 : 5.8)) return false;
    if (Math.hypot(x - plaza.x, z - plaza.z) < (tree ? 10.5 : 8.4)) return false;
    if (Math.hypot(x - altar.x, z - altar.z) < 3.6) return false;
    if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < (tree ? 5.4 : 4.1))) return false;
    if (nearBridge(x, z, bridges, 4.2) || distToRoad(x, z, roads) < 1.6) return false;
    return true;
  }
  const forestSpots = [];
  {
      const MAXT = 240;
    const trunkMesh = addInstanced(new THREE.CylinderGeometry(0.72, 1.0, 1, 6), barkMat, MAXT, { cast: true, receive: true });
    const canMesh = addInstanced(new THREE.IcosahedronGeometry(1, 1), canopyMat, MAXT * 3, { cast: true, receive: true });
    const trunkTints = ['#ffffff', '#e6fff1', '#f4ffe8', '#dffcf3'].map(col);
    const leafTints = ['#e9fff0', '#f3ffe6', '#e4fff4', '#f7ffe8', '#dff8ea', '#eefae0'].map(col);
    const leafDeep = col('#c6efd4');
    let ti = 0, ci = 0, tries = 0;
      while (ti < MAXT && tries < 5600) {
      tries++;
        const a = rng() * TAU, r = 14 + Math.sqrt(rng()) * 77;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!floraFree(x, z, true)) continue;
        if (r < 38 && rng() < 0.58) continue;
      const y = groundHeight(x, z);
      const h = 3.2 + rng() * 3.0, tr = 0.28 + rng() * 0.22;
      const yaw = rng() * TAU;
      setInst(trunkMesh, ti, x, y + h / 2 - 0.1, z, tr, h, tr, yaw);
      trunkMesh.setColorAt(ti, trunkTints[ti % 4]);
      treePlaced.push({ x, y, z, h, s: 1.45 + tr * 1.6, yaw, variant: ti % 7 });
      ti++;
      const cs = 2.0 + rng() * 1.9;
      setInst(canMesh, ci, x, y + h + cs * 0.32, z, cs, cs * 0.74, cs, rng() * TAU, rng() * 0.2, rng() * 0.2);
      canMesh.setColorAt(ci, leafTints[ci % leafTints.length]); ci++;
      const cs2 = cs * 0.66;
      setInst(canMesh, ci, x + (rng() - 0.5) * cs * 0.9, y + h + cs * 0.62, z + (rng() - 0.5) * cs * 0.9, cs2, cs2 * 0.8, cs2, rng() * TAU);
      canMesh.setColorAt(ci, leafTints[ci % leafTints.length]); ci++;
      const cs3 = cs * 0.46;
      const ox = Math.sin(ti * 2.17) * cs * 0.42;
      const oz = Math.cos(ti * 1.63) * cs * 0.42;
      setInst(canMesh, ci, x + ox, y + h + cs * 0.98, z + oz, cs3, cs3 * 0.58, cs3, ti * 0.37);
      canMesh.setColorAt(ci, leafDeep); ci++;
        if (ti % 3 === 0 && forestSpots.length < 44) {
        const sa = rng() * TAU;
        forestSpots.push({ x: x + Math.cos(sa) * (cs + 0.6), z: z + Math.sin(sa) * (cs + 0.6) });
      }
    }
    trunkMesh.count = ti; canMesh.count = ci;
    trunkMesh.instanceMatrix.needsUpdate = true; canMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.instanceColor.needsUpdate = true; canMesh.instanceColor.needsUpdate = true;
    if (art && art.models && art.models.tree_0) {
      trunkMesh.visible = false;
      canMesh.visible = false;
      const treeIds = ['tree_0', 'tree_1', 'tree_2', 'tree_3', 'tree_soft_0', 'tree_soft_1', 'tree_soft_2'];
      const variants = treeIds.map((id) => (art.models[id] ? instancedFromGltf(scene, art.models[id], MAXT, { cast: q.shadows !== false, receive: true, textures: art.textures }) : []));
      const counts = treeIds.map(() => 0);
      for (const t of treePlaced) {
        const slot = t.variant % treeIds.length;
        const parts = variants[slot];
        if (!parts.length) continue;
        const i = counts[slot]++;
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.setScalar(t.s * 1.18);
        setParts(parts, i, dummy);
        dummy.updateMatrix();
        foliageSlots.push({ x: t.x, z: t.z, parts, index: i, matrix: dummy.matrix.clone(), hidden: false });
      }
      variants.forEach((parts, k) => finishParts(parts, counts[k]));
    }
  }
  {
      const MAXF = scaledCount({ foliage: q.foliage }, 380);
    const fernMesh = addInstanced(new THREE.ConeGeometry(0.9, 1, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), MAXF);
    fernMesh.receiveShadow = true;
    const tints = ['#1f7a42', '#14684c', '#2f8a48', '#0f6158', '#3d8a40', '#1a6e56'].map(col);
    let fi = 0, tries = 0;
      while (fi < MAXF && tries < 3800) {
      tries++;
        const a = rng() * TAU, r = 6 + Math.sqrt(rng()) * 85;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!floraFree(x, z, false)) continue;
      const s = 0.55 + rng() * 0.95;
      setInst(fernMesh, fi, x, groundHeight(x, z) + s * 0.32, z, s * (0.8 + rng() * 0.5), s * 0.72, s * (0.8 + rng() * 0.5), rng() * TAU, (rng() - 0.5) * 0.15, (rng() - 0.5) * 0.15);
      fernMesh.setColorAt(fi, tints[fi % tints.length].clone().multiplyScalar(0.85 + rng() * 0.3));
      fi++;
    }
    fernMesh.count = fi; fernMesh.instanceMatrix.needsUpdate = true; fernMesh.instanceColor.needsUpdate = true;
    if (art && art.models && art.models.fern) {
      fernMesh.visible = false;
      const parts = instancedFromGltf(scene, art.models.fern, MAXF, { receive: true, textures: art.textures });
      for (let i = 0; i < fi; i++) {
        fernMesh.getMatrixAt(i, dummy.matrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
        dummy.scale.multiplyScalar(1.15);
        setParts(parts, i, dummy);
      }
      finishParts(parts, fi);
    }
  }
  {
      const MAXG = scaledCount({ foliage: q.foliage }, phone ? 900 : 1400);
    const grassMesh = addInstanced(new THREE.ConeGeometry(0.5, 1, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), MAXG);
    const tints = ['#2f8a48', '#1d7a58', '#4a9a44', '#176858', '#6aaa48'].map(col);
    let gi = 0, tries = 0;
      while (gi < MAXG && tries < 4000) {
      tries++;
        const a = rng() * TAU, r = 8 + Math.sqrt(rng()) * 84;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!floraFree(x, z, false)) continue;
      const s = 0.45 + rng() * 0.65;
      setInst(grassMesh, gi, x, groundHeight(x, z) + s * 0.23, z, s * 0.7, s * 0.52, s * 0.7, rng() * TAU);
      grassMesh.setColorAt(gi, tints[gi % tints.length].clone().multiplyScalar(0.85 + rng() * 0.35));
      gi++;
    }
    grassMesh.count = gi; grassMesh.instanceMatrix.needsUpdate = true; grassMesh.instanceColor.needsUpdate = true;
    if (art && art.models && art.models.grass_0) {
      grassMesh.visible = false;
      const tuftA = instancedFromGltf(scene, art.models.grass_0, MAXG, { receive: true, textures: art.textures });
      const tuftB = art.models.grass_1 ? instancedFromGltf(scene, art.models.grass_1, MAXG, { receive: true, textures: art.textures }) : [];
      let ga = 0, gb = 0;
      for (let i = 0; i < gi; i++) {
        grassMesh.getMatrixAt(i, dummy.matrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
        dummy.position.y -= dummy.scale.y * 0.23;
        dummy.scale.setScalar(2.55 + (i % 5) * 0.16);
        if (tuftB.length && i % 2) setParts(tuftB, gb++, dummy);
        else setParts(tuftA, ga++, dummy);
      }
      finishParts(tuftA, ga);
      if (tuftB.length) finishParts(tuftB, gb);
    }
  }
  {
      const MAXR = 96;
    const rockMesh = addInstanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), MAXR, { cast: true, receive: true });
    const tints = ['#6d8474', '#5a7064', '#7a907c', '#4e6e62', '#849484'].map(col);
    let ri = 0, tries = 0;
      while (ri < MAXR && tries < 1500) {
      tries++;
        const a = rng() * TAU, r = 12 + Math.sqrt(rng()) * 80;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x, z) > radiusAt(a) - 2.4 || distToRiver(x, z) < 2.6) continue;
      if (distToSpots(x, z, allSpots) < 0.6 || Math.hypot(x - plaza.x, z - plaza.z) < 8 || Math.hypot(x - treePos.x, z - treePos.z) < 4.5) continue;
      if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 4)) continue;
      const s = 0.35 + rng() * 0.75;
      setInst(rockMesh, ri, x, groundHeight(x, z) + s * 0.32, z, s * (0.8 + rng() * 0.5), s * (0.55 + rng() * 0.45), s * (0.8 + rng() * 0.5), rng() * TAU, rng() * 0.4, rng() * 0.4);
      const moss = distToRiver(x, z) < 16 ? 0.48 : 0.18;
      rockMesh.setColorAt(ri, tints[ri % tints.length].clone().lerp(col('#2f6b48'), moss)); ri++;
    }
    rockMesh.count = ri; rockMesh.instanceMatrix.needsUpdate = true; rockMesh.instanceColor.needsUpdate = true;
    if (art && art.models && art.models.rock_0) {
      rockMesh.visible = false;
      const partsA = instancedFromGltf(scene, art.models.rock_0, MAXR, { cast: true, receive: true, textures: art.textures });
      const partsB = art.models.rock_soft ? instancedFromGltf(scene, art.models.rock_soft, MAXR, { cast: true, receive: true, textures: art.textures }) : (art.models.rock_1 ? instancedFromGltf(scene, art.models.rock_1, MAXR, { cast: true, receive: true, textures: art.textures }) : []);
      let na = 0, nb = 0;
      dummy.rotation.set(0, 0, 0);
      for (let i = 0; i < ri; i++) {
        rockMesh.getMatrixAt(i, dummy.matrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
        if (partsB.length && i % 3 === 0) {
          dummy.scale.multiplyScalar(art.models.rock_soft ? 0.85 : 0.28);
          setParts(partsB, nb++, dummy);
        } else setParts(partsA, na++, dummy);
      }
      finishParts(partsA, na);
      if (partsB.length) finishParts(partsB, nb);
    }
  }
  {
      const MAXM = 96;
    const stemMesh = addInstanced(new THREE.CylinderGeometry(0.045, 0.065, 1, 5), new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.8 }), MAXM);
    const capR = addInstanced(new THREE.SphereGeometry(1, 8, 5, 0, TAU, 0, Math.PI / 2), glowRose, MAXM);
    const capC = addInstanced(new THREE.SphereGeometry(1, 8, 5, 0, TAU, 0, Math.PI / 2), glowCyan, MAXM);
    let mi = 0, tries = 0, cr = 0, cc = 0;
      while (mi < MAXM && tries < 1800) {
      tries++;
        const a = rng() * TAU, r = 5 + Math.sqrt(rng()) * 74;
      const x = treePos.x + Math.cos(a) * r * 0.9, z = treePos.z + Math.sin(a) * r * 0.9;
      if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - 3) continue;
      if (distToRiver(x, z) < 2.4 || distToSpots(x, z, allSpots) < 0.7 || Math.hypot(x - plaza.x, z - plaza.z) < 8.2) continue;
      if (Math.hypot(x - altar.x, z - altar.z) < 2.4) continue;
      if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 4.3)) continue;
      const y = groundHeight(x, z), h = 0.4 + rng() * 0.55, s = 0.3 + rng() * 0.32;
      setInst(stemMesh, mi, x, y + h / 2, z, 1, h, 1);
      const cluster = 1 + ((rng() * 2) | 0);
      for (let k = 0; k < cluster; k++) {
        const ox = (rng() - 0.5) * 0.35, oz = (rng() - 0.5) * 0.35, ss = s * (0.7 + rng() * 0.4);
        if (mi % 2 === 0 && cr < MAXM) setInst(capR, cr++, x + ox, y + h * (0.9 + k * 0.05), z + oz, ss, ss * 0.72, ss, rng() * TAU);
        else if (cc < MAXM) setInst(capC, cc++, x + ox, y + h * 0.96, z + oz, ss, ss * 0.72, ss, rng() * TAU);
      }
      mi++;
    }
    stemMesh.count = mi; capR.count = cr; capC.count = cc;
    [stemMesh, capR, capC].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    if (art && art.models && art.models.glow_0) {
      stemMesh.visible = false;
      capR.visible = false;
      capC.visible = false;
      const glowParts = instancedFromGltf(scene, art.models.glow_0, MAXM, { receive: true, textures: art.textures });
      for (let i = 0; i < mi; i++) {
        stemMesh.getMatrixAt(i, dummy.matrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
        dummy.position.y -= dummy.scale.y * 0.5;
        dummy.scale.setScalar(2.15);
        setParts(glowParts, i, dummy);
      }
      finishParts(glowParts, mi);
      for (const mesh of glowParts) {
        mesh.material.emissive = new THREE.Color(0x4ad4b4);
        mesh.material.emissiveIntensity = 0.18;
      }
      glowArtParts.push(...glowParts);
    }
  }
  if (art && art.models && art.models.cliff) {
    const cliffRng = mulberry32(0x2c11f0);
    const cliffN = 10;
    const cliffParts = instancedFromGltf(scene, art.models.cliff, cliffN, { cast: true, receive: true, textures: art.textures });
    for (let i = 0; i < cliffN; i++) {
      const a = cliffRng() * TAU;
      const rr = radiusAt(a) - 3.2 - cliffRng() * 2.4;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      dummy.position.set(x, groundHeight(x, z) - 0.2, z);
      dummy.rotation.set(0, a + Math.PI, 0);
      dummy.scale.setScalar(0.85 + cliffRng() * 0.45);
      setParts(cliffParts, i, dummy);
    }
    finishParts(cliffParts, cliffN);
  }
  const jungle = createJungle({
    scene,
    phone,
    foliage: q.foliage,
    art,
    blocked(x, z) {
      if (Math.hypot(x - plaza.x, z - plaza.z) < 9) return true;
      if (Math.hypot(x - treePos.x, z - treePos.z) < 6.2) return true;
      if (Math.hypot(x - altar.x, z - altar.z) < 3.4) return true;
      if (nearBridge(x, z, bridges, 4.6) || distToRoad(x, z, roads) < 1.8) return true;
      if (distToSpots(x, z, allSpots) < 1.15) return true;
      if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 3.6)) return true;
      return false;
    },
  });
  // Extra canopy, kept off the shared layout stream.
  {
    const extraRng = mulberry32(0x51f10a);
    const extraN = scaledCount({ foliage: q.foliage }, phone ? 40 : 90);
    const extraTrunk = addInstanced(new THREE.CylinderGeometry(0.55, 0.82, 1, 6), barkMat, extraN, { cast: q.shadows !== false });
    const extraCan = addInstanced(new THREE.IcosahedronGeometry(1, 1), canopyMat, extraN * 2, { cast: q.shadows !== false });
    let ei = 0, eci = 0, tries = 0;
    while (ei < extraN && tries < 2400) {
      tries++;
      const a = extraRng() * TAU, r = 16 + Math.sqrt(extraRng()) * 86;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!floraFree(x, z, true)) continue;
      const y = groundHeight(x, z);
      const h = 2.6 + extraRng() * 3.4, tr = 0.22 + extraRng() * 0.2;
      setInst(extraTrunk, ei, x, y + h / 2, z, tr, h, tr, extraRng() * TAU);
      extraTrunk.setColorAt(ei, col(ei % 2 ? '#e6fff1' : '#f4ffe8'));
      const cs = 1.6 + extraRng() * 1.7;
      setInst(extraCan, eci, x, y + h + cs * 0.3, z, cs, cs * 0.7, cs, extraRng() * TAU);
      extraCan.setColorAt(eci, col('#e9fff0')); eci++;
      setInst(extraCan, eci, x + (extraRng() - 0.5) * cs * 0.6, y + h + cs * 0.62, z + (extraRng() - 0.5) * cs * 0.6, cs * 0.62, cs * 0.5, cs * 0.62, extraRng() * TAU);
      extraCan.setColorAt(eci, col('#dff8ea')); eci++;
      ei++;
    }
    extraTrunk.count = ei; extraCan.count = eci;
    extraTrunk.instanceMatrix.needsUpdate = extraCan.instanceMatrix.needsUpdate = true;
    extraTrunk.instanceColor.needsUpdate = extraCan.instanceColor.needsUpdate = true;
    if (art && art.models && art.models.tree_1) {
      extraTrunk.visible = false;
      extraCan.visible = false;
      const extraParts = instancedFromGltf(scene, art.models.tree_1, extraN, { cast: q.shadows !== false, receive: true, textures: art.textures });
      for (let i = 0; i < ei; i++) {
        extraTrunk.getMatrixAt(i, dummy.matrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
        dummy.position.y -= dummy.scale.y * 0.5;
        dummy.scale.setScalar(1.55);
        setParts(extraParts, i, dummy);
        dummy.updateMatrix();
        foliageSlots.push({
          x: dummy.position.x, z: dummy.position.z, parts: extraParts, index: i,
          matrix: dummy.matrix.clone(), hidden: false,
        });
        treePlaced.push({
          x: dummy.position.x, y: dummy.position.y, z: dummy.position.z,
          h: 5.2, s: 1.55, yaw: 0, variant: 1,
        });
      }
      finishParts(extraParts, ei);
    }
    const rootN = scaledCount({ foliage: q.foliage }, phone ? 18 : 36);
    const hangRoot = addInstanced(new THREE.CylinderGeometry(0.18, 0.06, 1, 5), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.94 }), rootN);
    for (let i = 0; i < rootN; i++) {
      const a = extraRng() * TAU;
      const rr = radiusAt(a) - 1.4;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const len = 6 + extraRng() * 10;
      setInst(hangRoot, i, x, groundHeight(x, z) - len * 0.45, z, 1, len, 1, a, 0.12, 0.08);
    }
    hangRoot.count = rootN;
    hangRoot.instanceMatrix.needsUpdate = true;
  }
  // ---------------------------------------------------------------- spirit blooms (gatherable)
  const blooms = layout.blooms.map((b) => ({ x: b.x, z: b.z, y: b.y, active: true, timer: 0, id: b.id }));
  const bloomStem = addInstanced(new THREE.CylinderGeometry(0.035, 0.06, 1, 5), new THREE.MeshStandardMaterial({ color: 0x7de6c4, roughness: 0.5, emissive: 0x1a7a58, emissiveIntensity: 0.35 }), blooms.length);
  const bloomOrb = addInstanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xe8fff4, emissive: 0x3dcaa0, emissiveIntensity: 1.1, roughness: 0.2 }), blooms.length);
  function setBloomActive(i, active) {
    const b = blooms[i]; if (!b) return;
    b.active = active;
    if (active) {
      setInst(bloomStem, i, b.x, b.y + 0.55, b.z, 1, 1.1, 1);
      setInst(bloomOrb, i, b.x, b.y + 1.28, b.z, 0.3, 0.42, 0.3);
    } else {
      setInst(bloomStem, i, b.x, b.y - 5, b.z, 0.001, 0.001, 0.001);
      setInst(bloomOrb, i, b.x, b.y - 5, b.z, 0.001, 0.001, 0.001);
    }
    bloomStem.instanceMatrix.needsUpdate = true; bloomOrb.instanceMatrix.needsUpdate = true;
  }
  blooms.forEach((b, i) => setBloomActive(i, true));
  bloomStem.count = bloomOrb.count = blooms.length;
  // ---------------------------------------------------------------- floating sky isles
  const islandDefs = ISLAND_DEFS.map((d, i) => ({
    name: d.name,
    x: d.x,
    z: d.z,
    y: d.y,
    r: d.r,
    accent: d.accent,
    rotSpeed: d.rotSpeed,
    phase: d.phase,
    padLocal: { x: d.padLocal.x, z: d.padLocal.z },
    treeLocal: { x: d.treeLocal.x, z: d.treeLocal.z },
    pondLocal: { x: d.pondLocal.x, z: d.pondLocal.z },
    topA: islandTable[i].topA,
    topB: islandTable[i].topB,
  }));
    const skyShapeR = (th) => 1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th);
    function topYLocal(def, lx, lz) {
      const nx = lx / def.r, nz = lz / def.r;
      const th = Math.atan2(nz, nx);
      const R = skyShapeR(th);
      const t = Math.min(1, Math.hypot(nx, nz) / R);
      return (0.035 + 0.06 * (1 - t * t) + 0.012 * Math.sin(nx * 5 + nz * 3)) * def.r;
    }
  const islandTopGeo = (() => {
      const SEG = 52, RINGS = 12, pos = [], colr = [], uv = [], idx = [];
    for (let i = 0; i <= RINGS; i++) for (let s = 0; s < SEG; s++) {
      const th = (s / SEG) * TAU, t = i / RINGS;
      const R = 1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th);
      const rr = R * t;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
        const y = 0.035 + 0.06 * (1 - t * t) + 0.012 * Math.sin(x * 5 + z * 3);
      pos.push(x, y, z); uv.push(x * 2.5, z * 2.5);
      const shade = 0.82 + 0.25 * Math.cos(x * 3 + 1) * Math.sin(z * 2);
      colr.push(shade * 0.82, shade, shade * 0.86);
    }
    for (let i = 0; i < RINGS; i++) for (let s = 0; s < SEG; s++) {
      const a = i * SEG + s, b = i * SEG + ((s + 1) % SEG), c = (i + 1) * SEG + s, d = (i + 1) * SEG + ((s + 1) % SEG);
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  })();
  const islandUnderGeo = (() => {
      const SEG = 52;
      const levels = [[1.01, -0.01, 0], [1.0, -0.1, 0.04], [0.82, -0.3, 0.1], [0.6, -0.58, 0.14], [0.38, -0.9, 0.16], [0.16, -1.22, 0.12], [0.03, -1.5, 0.05]];
    const pos = [], colr = [], idx = [];
    const cA = col('#4e6a58'), cB = col('#1c2438'), cM = col('#1f7a56');
    for (let j = 0; j < levels.length; j++) for (let s = 0; s < SEG; s++) {
      const th = (s / SEG) * TAU, [rf, depth, jag] = levels[j];
      const R = (1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th)) * rf * (1 + jag * Math.sin(s * 1.9 + j * 2.2));
        pos.push(Math.cos(th) * R, 0.06 + depth + (j > 1 ? 0.05 * Math.sin(s * 0.9 + j * 1.7) : 0), Math.sin(th) * R);
      const c = new THREE.Color().copy(cA).lerp(cB, clamp(j / 3.5, 0, 1)); if (j === 0) c.lerp(cM, 0.72);
      else if (j > 2 && (s + j) % 4 === 0) c.lerp(col('#1a6a66'), 0.45);
      const sh = 0.8 + 0.3 * Math.abs(Math.sin(s * 0.7 + j * 1.3));
      colr.push(c.r * sh, c.g * sh, c.b * sh);
    }
    for (let j = 0; j < levels.length - 1; j++) for (let s = 0; s < SEG; s++) {
      const a = j * SEG + s, b = j * SEG + ((s + 1) % SEG), c = (j + 1) * SEG + s, d = (j + 1) * SEG + ((s + 1) % SEG);
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  })();
  const ISLE_GLOW = [0x3dcaa0, 0x2eb8b0, 0xe8b15a, 0x49c4b0];
  const isleMossMat = new THREE.MeshStandardMaterial({ color: 0x1d6a48, emissive: 0x2fbf86, emissiveIntensity: 0.05, roughness: 0.75 });
  const isleMistMat = new THREE.MeshBasicMaterial({ map: cloudTex, color: 0xd5f0dc, transparent: true, opacity: 0.16, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const islands = [];
    for (let di = 0; di < islandDefs.length; di++) {
      const def = islandDefs[di];
      const isleGlow = ISLE_GLOW[di % ISLE_GLOW.length];
    const g = new THREE.Group();
    const topMat = new THREE.MeshStandardMaterial({ map: groundTex, color: col(def.topA).lerp(col('#e7ffe4'), 0.22), vertexColors: true, roughness: 0.9 });
    const underM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide, emissive: isleGlow, emissiveIntensity: 0 });
      def.underMat = underM;
      const top = new THREE.Mesh(islandTopGeo, topMat); top.scale.set(def.r, def.r, def.r); top.receiveShadow = true; g.add(top);
    const under = new THREE.Mesh(islandUnderGeo, underM); under.scale.set(def.r, def.r, def.r); g.add(under);
    const capMat = new THREE.MeshStandardMaterial({ map: canopyTex, color: col(def.topB), emissive: isleGlow, emissiveMap: canopyTex, emissiveIntensity: 0.1, roughness: 0.8 });
      def.capMat = capMat;
      const iRng = mulberry32(SKY_GROVE_SEED_BASE + di * SKY_GROVE_SEED_STRIDE);
      // giant ancestor tree
      const tl = def.treeLocal, tY = topYLocal(def, tl.x, tl.z);
      const thT = def.r * 0.34, trT = def.r * 0.035;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(trT * 0.7, trT, thT, 8), barkMat);
      trunk.position.set(tl.x, tY + thT * 0.46, tl.z); trunk.castShadow = true; g.add(trunk);
      const crownGeo = new THREE.IcosahedronGeometry(1, 1);
      const cOff = [[0, thT * 1.02, 0, def.r * 0.17], [def.r * 0.11, thT * 0.86, def.r * 0.05, def.r * 0.125], [-def.r * 0.10, thT * 0.9, -def.r * 0.06, def.r * 0.13], [def.r * 0.02, thT * 1.2, -def.r * 0.04, def.r * 0.115]];
      const crowns = [];
      for (let k = 0; k < cOff.length; k++) {
        const co = cOff[k];
        const crown = new THREE.Mesh(crownGeo, capMat);
        crown.position.set(tl.x + co[0], tY + co[1], tl.z + co[2]); crown.scale.set(co[3], co[3] * 0.66, co[3] * 0.94); crown.rotation.y = k * 0.9; crown.castShadow = k === 0; g.add(crown);
        crowns.push(crown);
      }
      if (art && art.models && art.models.great_tree) {
        const hero = cloneModel(art.models.great_tree, art.textures);
        if (hero) {
          trunk.visible = false;
          for (const crown of crowns) crown.visible = false;
          hero.position.set(tl.x, tY, tl.z);
          hero.scale.setScalar(def.r * 0.028);
          g.add(hero);
        }
      }
      // small grove
      const barkGeo = new THREE.CylinderGeometry(0.7, 1.0, 1, 6);
      const placeOk = (lx, lz, margin) => {
        const th = Math.atan2(lz, lx), R = skyShapeR(th) * def.r - margin;
        if (Math.hypot(lx, lz) > R) return false;
        const near = (p, d) => Math.hypot(lx - p.x, lz - p.z) < d;
        if (near(def.padLocal, def.r * 0.24) || near(def.pondLocal, def.r * 0.21) || near(def.treeLocal, def.r * 0.24)) return false;
        return true;
      };
      for (let k = 0; k < 5; k++) {
        let lx = 0, lz = 0, ok = false;
        for (let t = 0; t < 24 && !ok; t++) {
          const a = iRng() * TAU, rr = Math.sqrt(iRng()) * def.r * 0.8;
          lx = Math.cos(a) * rr; lz = Math.sin(a) * rr;
          ok = placeOk(lx, lz, def.r * 0.14);
        }
        if (!ok) continue;
        const sy = topYLocal(def, lx, lz), h = def.r * (0.085 + iRng() * 0.055), tr = def.r * (0.013 + iRng() * 0.008), cs = def.r * (0.08 + iRng() * 0.04);
        const st = new THREE.Mesh(barkGeo, barkMat); st.position.set(lx, sy + h * 0.5, lz); st.scale.set(tr * 2.2, h, tr * 2.2); g.add(st);
        const sc = new THREE.Mesh(crownGeo, capMat); sc.position.set(lx, sy + h + cs * 0.35, lz); sc.scale.set(cs, cs * 0.72, cs); sc.rotation.y = iRng() * TAU; g.add(sc);
        if (art && art.models && art.models.tree_0) {
          st.visible = false;
          sc.visible = false;
          const grove = cloneModel(art.models['tree_' + (k % 4)], art.textures);
          if (grove) {
            grove.position.set(lx, sy, lz);
            grove.scale.setScalar(def.r * 0.045);
            g.add(grove);
          }
        }
      }
      // pond hugging the surface
      {
        const pr = def.r * 0.14, pg = new THREE.CircleGeometry(pr, 26).rotateX(-Math.PI / 2);
        const pp = pg.attributes.position, py0 = topYLocal(def, def.pondLocal.x, def.pondLocal.z);
        for (let i = 0; i < pp.count; i++) pp.setY(i, topYLocal(def, def.pondLocal.x + pp.getX(i), def.pondLocal.z + pp.getZ(i)) - py0 + 0.08);
        pg.computeVertexNormals();
        const pond = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x1a6a72, emissive: 0x8fd0c4, emissiveIntensity: 0.22, roughness: 0.16, metalness: 0.1 }));
        pond.position.set(def.pondLocal.x, py0, def.pondLocal.z); g.add(pond);
        def.pondMat = pond.material;
      }
      // spires
      const spireMat = new THREE.MeshStandardMaterial({ color: 0x7d968f, roughness: 0.9, flatShading: true });
      for (let k = 0; k < 2; k++) {
        const a = def.phase + 2.1 + k * 2.6, rr = def.r * (0.5 + k * 0.12);
        const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr, sy = topYLocal(def, lx, lz), h = def.r * (0.09 + k * 0.04);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(def.r * 0.034, h, 5), spireMat);
        sp.position.set(lx, sy + h * 0.46, lz); sp.rotation.y = a; sp.castShadow = true; g.add(sp);
      }
      // waterfall pouring off the edge facing the world below
      const toCenter = Math.atan2(-def.z, -def.x) + 0.35 * Math.sin(def.phase);
      const wfR = skyShapeR(toCenter) * def.r * 0.78;
      const wfx = Math.cos(toCenter) * wfR, wfz = Math.sin(toCenter) * wfR;
      const wfH = def.r * 0.88;
      const wf = new THREE.Mesh(new THREE.PlaneGeometry(def.r * 0.13, wfH, 1, 8), wfMat);
      wf.position.set(wfx, topYLocal(def, wfx, wfz) - wfH * 0.42, wfz);
      wf.rotation.y = Math.atan2(-Math.cos(toCenter), -Math.sin(toCenter)); wf.renderOrder = 3; g.add(wf);
      // hanging vines and thicker roots
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f7a60, roughness: 0.9 });
    const rootMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.92 });
      const vineCount = phone ? 8 : 14;
      for (let k = 0; k < vineCount; k++) {
        const a = toCenter + 0.7 + k * (TAU / vineCount) + 0.3 * Math.sin(k * 2.1 + def.phase);
        const len = def.r * (0.22 + 0.14 * (((k * 37) % 5) / 5)) + 1.8;
        const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, len, 5), vineMat);
        vine.position.set(Math.cos(a) * skyShapeR(a) * def.r * 0.84, -len / 2 - 0.02 * def.r, Math.sin(a) * skyShapeR(a) * def.r * 0.84); g.add(vine);
        if (k % 2 === 0) {
          const root = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.08, len * 1.15, 6), rootMat);
          root.position.set(Math.cos(a + 0.18) * skyShapeR(a) * def.r * 0.7, -len * 0.62, Math.sin(a + 0.18) * skyShapeR(a) * def.r * 0.7);
          root.rotation.z = 0.18 * Math.sin(a);
          g.add(root);
        }
        if (art && art.models && art.models.roots) {
          const hang = cloneModel(art.models.roots, art.textures);
          if (hang) {
            hang.position.set(Math.cos(a) * skyShapeR(a) * def.r * 0.55, -0.2, Math.sin(a) * skyShapeR(a) * def.r * 0.55);
            hang.scale.setScalar(def.r * 0.08);
            g.add(hang);
          }
        }
    }
      // underside crystals
    const cryMat = new THREE.MeshStandardMaterial({ color: 0xe7fff8, emissive: isleGlow, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0.08 });
      for (let k = 0; k < 3; k++) {
        const a = def.phase + 1.2 + k * 2.1;
      const cry = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), cryMat);
        const cs = def.r * (0.05 + k * 0.018);
        cry.position.set(Math.cos(a) * def.r * 0.62, -def.r * (0.4 + k * 0.11), Math.sin(a) * def.r * 0.62);
        cry.scale.set(cs, cs * 3.2, cs); cry.rotation.z = 0.25 * Math.sin(a);
      g.add(cry);
    }
      def.cryMat = cryMat;
      // glowing bulbs
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xe9fff6, emissive: isleGlow, emissiveIntensity: 0.2, roughness: 0.32 });
      def.bulbMat = bulbMat;
      const bulbGeo = new THREE.OctahedronGeometry(1, 0);
      def.bulbs = [];
      for (let k = 0; k < 6; k++) {
        const a = def.phase * 1.3 + k * 1.05, rr = def.r * (0.2 + 0.1 * (k % 3));
        const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        const bs = def.r * (0.012 + (k % 2) * 0.006);
        bulb.position.set(lx, topYLocal(def, lx, lz) + def.r * 0.035, lz); bulb.scale.set(bs, bs * 1.4, bs); g.add(bulb);
        def.bulbs.push(bulb);
      }
      // skyway pad
      const pl = def.padLocal, py = topYLocal(def, pl.x, pl.z);
      const padDisc = new THREE.Mesh(new THREE.CircleGeometry(def.r * 0.13, 30), new THREE.MeshBasicMaterial({ color: isleGlow, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
      def.padDisc = padDisc;
      padDisc.rotation.x = -Math.PI / 2; padDisc.position.set(pl.x, py + 0.1, pl.z); g.add(padDisc);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(def.r * 0.135, 0.15, 6, 40), new THREE.MeshBasicMaterial({ color: isleGlow, toneMapped: true }));
      padRing.rotation.x = -Math.PI / 2; padRing.position.set(pl.x, py + 0.14, pl.z); g.add(padRing);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + 0.5 + def.phase, pr2 = def.r * 0.17;
        const lx = pl.x + Math.cos(a) * pr2, lz = pl.z + Math.sin(a) * pr2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.5, 5), stoneMat);
        post.position.set(lx, topYLocal(def, lx, lz) + 0.72, lz); g.add(post);
        const orb = new THREE.Mesh(bulbGeo, glowCyan); orb.position.set(lx, topYLocal(def, lx, lz) + 1.62, lz); orb.scale.set(0.16, 0.22, 0.16); g.add(orb);
      }
      def.padRing = padRing;
      const mossGeo = new THREE.SphereGeometry(1, 6, 4);
      for (let k = 0; k < 4; k++) {
        const a = def.phase + k * 1.4;
        const patch = new THREE.Mesh(mossGeo, isleMossMat);
        const ms = def.r * (0.055 + (k % 3) * 0.016);
        patch.position.set(Math.cos(a) * def.r * 0.52, -def.r * (0.16 + (k % 2) * 0.14), Math.sin(a) * def.r * 0.52);
        patch.scale.set(ms * 1.7, ms * 0.42, ms * 1.35);
        g.add(patch);
      }
      const mist = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), isleMistMat);
      mist.rotation.x = -Math.PI / 2;
      mist.position.y = -def.r * 0.42;
      mist.scale.set(def.r * 1.7, def.r * 1.7, 1);
      g.add(mist);
      g.userData.def = def; g.position.set(def.x, def.y + 58, def.z); g.scale.setScalar(0.72);
      g.rotation.y = def.phase;
    scene.add(g); islands.push(g);
  }
  const shardMesh = addInstanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), 8);
  const shardDefs = [];
  for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.4, r = 22 + (i % 4) * 11;
      shardDefs.push({ a, r, y: 28 + (i % 4) * 7, s: 1.2 + (i % 3) * 0.6, speed: 0.035 * (i % 2 ? 1 : -1) + 0.02 });
    shardMesh.setColorAt(i, col(i % 2 ? '#6a5f80' : '#4d6c76'));
  }
  shardMesh.count = 8; shardMesh.instanceColor.needsUpdate = true;
  // ---------------------------------------------------------------- clouds
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.36, depthWrite: false, fog: false });
    const cloudMesh = addInstanced(new THREE.IcosahedronGeometry(1, 1), cloudMat, 60);
  {
    const cc = [new THREE.Color(1, 1, 1), new THREE.Color(1, 0.96, 0.9), new THREE.Color(0.88, 0.95, 1)];
      for (let i = 0; i < 60; i++) {
        const lower = i >= 34;
        const a = rng() * TAU, r = lower ? 188 + rng() * 52 : 176 + rng() * 58;
        const y = lower ? -62 - rng() * 10 : 78 + rng() * 22;
        const s = lower ? 8 + rng() * 8 : 5 + rng() * 5;
      setInst(cloudMesh, i, Math.cos(a) * r, y, Math.sin(a) * r, s, s * 0.28, s * 0.72, rng() * TAU, 0, 0.06 * (rng() - 0.5));
      cloudMesh.setColorAt(i, cc[i % 3]);
    }
      cloudMesh.count = 60; cloudMesh.instanceMatrix.needsUpdate = true; cloudMesh.instanceColor.needsUpdate = true;
    cloudMesh.renderOrder = -2;
  }
  // ---------------------------------------------------------------- work spots
  const waterSpots = [];
    for (let i = 8; i < riverLine.length - 6; i += 8) {
      const f = riverFrame(i), hw = riverHalfW(i) + 1.25;
    for (const side of [-1, 1]) {
        if (waterSpots.length >= 18) break;
      const x = riverLine[i].x + f.nx * hw * side, z = riverLine[i].z + f.nz * hw * side;
      if (Math.hypot(x, z) < radiusAt(Math.atan2(z, x)) - 3.5 && distToSpots(x, z, allSpots) > 0.8) waterSpots.push({ x, z });
    }
  }
  const plazaSpots = [];
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + 0.3; plazaSpots.push({ x: plaza.x + Math.cos(a) * (2.2 + (i % 3) * 1.5), z: plaza.z + Math.sin(a) * (2.2 + (i % 3) * 1.5) }); }
  const altarSpots = [];
    for (let i = 0; i < 8; i++) { const a = 0.5 + i * 0.78; altarSpots.push({ x: altar.x + Math.cos(a) * (2.6 + (i % 2) * 0.7), z: altar.z + Math.sin(a) * (2.5 + (i % 2) * 0.7) }); }
  const rimSpots = [];
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + 0.2, r = radiusAt(a) - 11 - (i % 3) * 3; rimSpots.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); }
    const siteSpots = {};
    for (const s of siteList) {
      const arr = [], n = s.key === 'market' ? 8 : 6, rr = s.r + 1.75;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + 0.4 + s.x * 0.01;
        const q = clampToIsland(s.x + Math.cos(a) * rr, s.z + Math.sin(a) * rr, 3.2);
        arr.push({ x: q.x, z: q.z });
      }
      siteSpots[s.key] = arr;
    }
    const workSpots = { forest: forestSpots, water: waterSpots, plaza: plazaSpots, fields: fields.map((f) => ({ x: f.x, z: f.z })), altar: altarSpots, rim: rimSpots,
      workshop: siteSpots.workshop, market: siteSpots.market.concat(plazaSpots.slice(0, 8)), mine: siteSpots.mine, lookout: siteSpots.lookout, harbor: siteSpots.harbor, skyport: siteSpots.skyport };
  function resolveObstacles(x, z, radius = 0.45) {
    for (let pass = 0; pass < 2; pass++) {
      for (const o of obstacles) {
        const dx = x - o.x, dz = z - o.z, min = o.r + radius;
        const d = Math.hypot(dx, dz);
        if (d < min) {
          if (d < 1e-4) { x += min; }
          else { x = o.x + (dx / d) * min; z = o.z + (dz / d) * min; }
        }
      }
    }
    return { x, z };
  }
  // ---------------------------------------------------------------- time-of-day + frame update
  const DAY_TOP = col('#147888'), DAY_HOR = col('#8fd4b4'), DUSK_TOP = col('#3a4560'), DUSK_HOR = col('#f0b56a'), NIGHT_TOP = col('#06141c'), NIGHT_HOR = col('#0c2e32');
  const SUN_WARM = col('#ffc56a'), SUN_NOON = col('#fff3d4'), MOON_COL = col('#c5ddd4');
  const cTop = new THREE.Color(), cHor = new THREE.Color(), cSun = new THREE.Color(), cSunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), sunAim = new THREE.Vector3();
  const env = { night: 0, golden: 0, elev: 1, sunDir: new THREE.Vector3(0, 1, 0), skyBlend: 0 };
  let skyOpen = false, skyBlend = 0;
  function update(dt, elapsed, st) {
    const edits = st.terrainEdits || [];
    let editKey = String(edits.length);
    for (let i = 0; i < edits.length; i++) editKey += '|' + edits[i].id + ':' + edits[i].kind;
    if (editKey !== terrainKey) {
      terrainKey = editKey;
      terrainEdits = edits;
      refreshTerrainMesh();
    }
    const tod = ((st.tod % 1) + 1) % 1;
    const a = (tod - 0.25) * TAU;
    const elev = Math.sin(a);
    const dayW = sstep(-0.12, 0.22, elev);
    const duskW = sstep(-0.3, 0.02, elev) * (1 - sstep(0.04, 0.48, elev));
    const night = 1 - sstep(-0.14, 0.16, elev);
    env.night = night; env.golden = duskW; env.elev = elev;
    cTop.copy(NIGHT_TOP).lerp(DAY_TOP, dayW).lerp(DUSK_TOP, duskW * 0.8);
    cHor.copy(NIGHT_HOR).lerp(DAY_HOR, dayW).lerp(DUSK_HOR, duskW * 0.82);
    cSun.copy(SUN_WARM).lerp(SUN_NOON, sstep(0.05, 0.55, elev));
    skyMat.uniforms.uTop.value.copy(cTop);
    skyMat.uniforms.uHorizon.value.copy(cHor);
    skyMat.uniforms.uSunColor.value.copy(cSun);
    skyMat.uniforms.uNight.value = night;
    windClock.value = elapsed;
    skyMat.uniforms.uTime.value = elapsed;
    if (elev >= -0.02) cSunDir.set(Math.cos(a) * 0.82, Math.max(0.05, elev), 0.34).normalize();
    else cSunDir.set(-Math.cos(a) * 0.55, 0.62, 0.4).normalize();
    env.sunDir.copy(cSunDir);
    sunAim.set(Math.cos(a) * 0.4, 0.9, 0.2).normalize();
    skyMat.uniforms.uSunDir.value.copy(elev >= -0.02 ? cSunDir : sunAim);
    skyDome.position.copy(st.camera.position);
    moonDir.set(-Math.cos(a) * 0.5, 0.55, 0.45).normalize();
      moon.position.copy(st.camera.position).addScaledVector(moonDir, 230);
    moon.lookAt(st.camera.position);
    moonMat.opacity = night * 0.92;
    const sunI = sstep(-0.04, 0.22, elev) * (3.05 * (0.62 + 0.38 * sstep(0.0, 0.5, Math.max(0, elev))));
    const moonI = night * 2.05;
    sun.intensity = sunI + moonI;
    sun.color.copy(elev >= -0.02 ? cSun : MOON_COL);
      sun.position.copy(cSunDir).multiplyScalar(170).add(sun.target.position);
    hemi.intensity = 0.58 + dayW * 0.38 + duskW * 0.12 + night * 0.62;
    hemi.color.copy(cHor).lerp(col('#e7f6df'), 0.28).lerp(col('#9ec4d8'), night * 0.35);
    hemi.groundColor.copy(col('#1a3d2c')).lerp(col('#1a3a40'), night * 0.45 + duskW * 0.2);
    fill.intensity = 0.16 + dayW * 0.2 + night * 0.38;
    fill.color.copy(col('#9ed4a8')).lerp(col('#ffd7a0'), duskW * 0.65).lerp(col('#7ec8c0'), night * 0.45);
    rim.intensity = 0.06 + night * 0.95;
    rim.position.copy(cSunDir).multiplyScalar(-140).add(sun.target.position);
    fog.color.copy(cHor).lerp(cTop, 0.14);
    scene.background.copy(fog.color);
    fog.density = lerp(0.00045, 0.00062, dayW) + duskW * 0.00025 + night * 0.00028;
    if (renderer) renderer.toneMappingExposure = 1.05 + night * 0.16;
    // Bioluminescence eases in with the existing dusk and night weights. It only draws.
    const bio = clamp(Math.max(night, duskW * 0.5), 0, 1);
    settlementView.setNight(bio);
    const pulse = 0.9 + 0.1 * Math.sin(elapsed * 1.15);
    glowCyan.emissiveIntensity = (0.08 + bio * 2.15) * pulse;
    glowRose.emissiveIntensity = (0.07 + bio * 2.05) * pulse;
    for (const mesh of glowArtParts) mesh.material.emissiveIntensity = (0.12 + bio * 2.8) * pulse;
    glowGold.emissiveIntensity = 0.22 + bio * 2.2;
    pathMat.emissiveIntensity = bio * 0.32;
    altarCrystal.material.emissiveIntensity = 0.45 + bio * 1.25;
    bloomOrb.material.emissiveIntensity = 0.75 + bio * 0.65;
    canopyMat.emissiveIntensity = 0.04 + bio * 0.4;
    barkMat.emissiveIntensity = 0.03 + bio * 0.2;
    underMat.emissiveIntensity = bio * 0.28;
    treeLight.intensity = 4 + bio * 14;
    altarLight.intensity = 5 + bio * 11;
    isleMossMat.emissiveIntensity = 0.04 + bio * 0.7;
    isleMistMat.color.copy(col('#d5f0dc')).lerp(col('#f0ddb8'), duskW).lerp(col('#163e3c'), night);
    isleMistMat.opacity = 0.12 + duskW * 0.07 + night * 0.05;
    jungle.update(elapsed, night, duskW);
    cloudMat.color.copy(col('#ffffff')).lerp(col('#ffe4c4'), duskW * 0.65).lerp(col('#1a3040'), night * 0.72);
    cloudMat.opacity = 0.32 - night * 0.12;
    waterMat.uniforms.uTime.value = elapsed; waterMat.uniforms.uNight.value = bio;
    wfMat.uniforms.uTime.value = elapsed; wfMat.uniforms.uNight.value = bio;
    altarCrystal.position.y = heightHere(altar.x, altar.z) + 2.55 + Math.sin(elapsed * 1.5) * 0.18;
    altarCrystal.rotation.y = elapsed * 0.6;
    if (st.blooms) {
      for (let i = 0; i < blooms.length; i++) {
        const active = !!(st.blooms[i] && st.blooms[i].active);
        if (blooms[i] && active !== blooms[i].active) setBloomActive(i, active);
      }
    }
    for (let i = 0; i < blooms.length; i++) if (blooms[i].active) {
      dummy.position.set(blooms[i].x, blooms[i].y + 1.28 + Math.sin(elapsed * 2 + i) * 0.08, blooms[i].z);
      dummy.rotation.set(0, elapsed * 1.2 + i, 0); dummy.scale.set(0.3, 0.42, 0.3); dummy.updateMatrix();
      bloomOrb.setMatrixAt(i, dummy.matrix);
    }
    bloomOrb.instanceMatrix.needsUpdate = true;
    applyWear(st.structures, typeof st.eraIndex === 'number' ? st.eraIndex : shownEra);
    settlementView.present(st);
    const canals = st.canals || [];
    for (let i = 0; i < canals.length && i < 16; i++) if (!canalMeshes[i]) ensureCanalMesh(canals[i]);
    const activeTasks = (st.tasks || []).filter((t) => t.status === 'gathering' || t.status === 'working');
    for (let i = 0; i < 4; i++) {
      const pin = i < activeTasks.length ? ensureTaskPin(i) : taskPins[i];
      if (!pin) continue;
      const task = activeTasks[i];
      if (!task) { pin.group.visible = false; continue; }
      const def = TASK_RULES.tasks[task.kind];
      const r = def && def.siteRadius ? def.siteRadius : 4;
      const frac = task.work > 0 ? Math.max(0.02, Math.min(1, task.progress / task.work)) : 0.02;
      pin.group.visible = true;
      pin.group.position.set(task.x, heightHere(task.x, task.z) + 0.22, task.z);
      pin.ring.scale.setScalar(r);
      pin.fill.scale.setScalar(r * frac);
      const cat = def && def.category;
      const col = cat === 'land' ? 0xb6e28a : task.kind === 'build_house' ? 0xffd88a : task.kind === 'mine_mountain' ? 0xd8c7a8 : 0x8fdfff;
      pin.ring.material.color.setHex(col);
      pin.fill.material.color.setHex(col);
    }
    cloudMesh.rotation.y = elapsed * 0.0035;
    // The lower world sits under the main isle. From a far sky-isle camera its
    // blobs read as flat discs in the sky, so hide them once the view leaves home.
    if (st.camera) {
      lowerRoot.visible = Math.hypot(st.camera.position.x, st.camera.position.z) < 220;
    }
    if (typeof st.skyBlend === 'number') {
      skyBlend = st.skyBlend;
      skyOpen = !!st.skyOpen;
    } else if (skyOpen) skyBlend = Math.min(1, skyBlend + dt / 4.2);
    env.skyBlend = skyBlend;
    const ease = 1 - Math.pow(1 - skyBlend, 3);
    islands.forEach((g, i) => {
      const def = g.userData.def;
      const pose = st.skyPoses && st.skyPoses[i];
      const isleOpen = !st.skyIslesOpen || !!st.skyIslesOpen[i];
      g.visible = isleOpen;
      if (pose) {
        g.position.set(pose.x, pose.y, pose.z);
        g.scale.setScalar(pose.scale);
        g.rotation.y = pose.yaw;
      } else {
        g.position.set(def.x, def.y + (1 - ease) * 58 + Math.sin(elapsed * 0.5 + def.phase) * 0.45 * ease, def.z);
        g.scale.setScalar(0.72 + 0.28 * ease);
        g.rotation.y = def.phase + elapsed * def.rotSpeed * (0.2 + 0.8 * ease);
      }
        if (def.capMat) def.capMat.emissiveIntensity = 0.06 + bio * 0.42;
        if (def.underMat) def.underMat.emissiveIntensity = bio * 0.38;
        if (def.pondMat) def.pondMat.emissiveIntensity = 0.16 + bio * 0.72 + 0.06 * Math.sin(elapsed * 1.7 + def.phase);
        if (def.cryMat) def.cryMat.emissiveIntensity = 0.2 + bio * 0.95;
        if (def.bulbMat) def.bulbMat.emissiveIntensity = 0.1 + bio * 0.9;
        if (def.padDisc) def.padDisc.material.opacity = 0.08 + bio * 0.16;
        if (def.padRing) { const ps = 1 + 0.045 * Math.sin(elapsed * 2.4 + def.phase); def.padRing.scale.setScalar(ps); }
    });
      if (skyBeam) {
        const op = Math.min(1, skyBlend) * (0.16 + 0.05 * Math.sin(elapsed * 2.1) + night * 0.1);
        skyBeam.material.opacity = op; skyBeam.visible = op > 0.01;
      }
      skyOrbs.forEach((o, i) => { o.rotation.y = elapsed * 0.8 + i; });
    shardDefs.forEach((s, i) => {
      const a = s.a + elapsed * s.speed;
        const y = s.y + (1 - ease) * 34 + Math.sin(elapsed * 0.7 + i) * 0.6;
      setInst(shardMesh, i, Math.cos(a) * s.r, y, Math.sin(a) * s.r, s.s, s.s * 1.7, s.s, elapsed * 0.2 + i, 0.3, 0.2);
    });
    shardMesh.instanceMatrix.needsUpdate = true;
  }
  function setSkyOpen(v) { skyOpen = v; if (!v) skyBlend = 0; }
    // ---------------------------------------------------------------- sky traversal helpers
    function skyLocalToWorld(i, lx, lz) {
      const g = islands[i]; if (!g) return { x: 0, y: 0, z: 0 };
      const d = g.userData.def, sc = g.scale.x, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
      return {
        x: g.position.x + (lx * c + lz * s) * sc,
        y: g.position.y + topYLocal(d, lx, lz) * sc,
        z: g.position.z + (-lx * s + lz * c) * sc,
      };
    }
    function skyWorldToLocal(i, wx, wz) {
      const g = islands[i]; if (!g) return { lx: 0, lz: 0 };
      const sc = g.scale.x, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
      const dx = (wx - g.position.x) / sc, dz = (wz - g.position.z) / sc;
      return { lx: dx * c - dz * s, lz: dx * s + dz * c };
    }
    function skySurfaceAt(i, wx, wz) {
      const g = islands[i]; if (!g) return 0;
      const q = skyWorldToLocal(i, wx, wz);
      return g.position.y + topYLocal(g.userData.def, q.lx, q.lz) * g.scale.x;
    }
    function skyClampToIsland(i, wx, wz, margin = 2.0) {
      const g = islands[i]; if (!g) return { x: wx, z: wz };
      const d = g.userData.def, sc = g.scale.x, q = skyWorldToLocal(i, wx, wz);
      let lx = q.lx, lz = q.lz;
      const th = Math.atan2(lz, lx), Rl = skyShapeR(th);
      const R = Math.max(d.r * 0.2, Rl * d.r - margin / sc), r = Math.hypot(lx, lz);
      if (r > R) { lx = (lx / r) * R; lz = (lz / r) * R; }
      const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
      return { x: g.position.x + (lx * c + lz * s) * sc, z: g.position.z + (-lx * s + lz * c) * sc };
    }
    function skyIsleIndexAt(wx, wz) {
      for (let i = 0; i < islands.length; i++) {
        const g = islands[i], d = g.userData.def, q = skyWorldToLocal(i, wx, wz);
        const th = Math.atan2(q.lz, q.lx);
        if (Math.hypot(q.lx, q.lz) < skyShapeR(th) * d.r) return i;
      }
      return -1;
    }
    function skyPadWorld(i) { const d = islandDefs[i]; return d ? skyLocalToWorld(i, d.padLocal.x, d.padLocal.z) : { x: 0, y: 0, z: 0 }; }
  return {
    scene, sun, hemi, env, groundTex, canopyTex,
    treePos, plaza, altar, bridge, lowerY, PLAZA_H, TREE_H,
    groundHeight: heightHere, radiusAt, clampToIsland, resolveObstacles, distToRiver,
    obstacles, buildings, fields, blooms, islands, workSpots, trees: treePlaced,
      sites, siteList, siteGroups, siteSpots,
    refreshEra, setBloomActive, setSkyOpen, update,
    clearFoliageNear(points, radius = 14) {
      const hide = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const slot of foliageSlots) {
        const near = points.some((p) => Math.hypot(p.x - slot.x, p.z - slot.z) < (Number.isFinite(p.r) ? p.r : radius));
        if (near === slot.hidden) continue;
        slot.hidden = near;
        const matrix = near ? hide : slot.matrix;
        for (const mesh of slot.parts) {
          mesh.setMatrixAt(slot.index, matrix);
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      jungle.clearNear(points, radius);
    },
    get plants() { return jungle.plants || []; },
      skyLocalToWorld, skySurfaceAt, skyClampToIsland, skyIsleIndexAt, skyPadWorld,
    get skyBlend() { return skyBlend; },
    islandWorldPositions() { return islands.map((g) => ({ x: g.position.x, y: g.position.y, z: g.position.z, r: g.userData.def.r })); },
  };
}
