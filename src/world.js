import * as THREE from 'three';
import { asset } from 'aura-kit/media.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const col = (hex) => new THREE.Color(hex);

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 59), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#2f6b45'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 1 + Math.random() * 4;
      const palette = ['#3f8a52', '#28604a', '#56a05d', '#256f5a', '#7aa85f', '#4c8f8a'];
      g.fillStyle = palette[(Math.random() * palette.length) | 0];
      g.globalAlpha = 0.22 + Math.random() * 0.35;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  });
}

function makeCanopyFallback() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#1d6a58'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 18;
      g.fillStyle = ['#2f9a74', '#45b97c', '#1d7f79', '#63cc8b', '#26736b'][(Math.random() * 5) | 0];
      g.globalAlpha = 0.6;
      g.beginPath(); g.ellipse(x, y, r, r * 0.55, Math.random() * TAU, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  });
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
      g.fillStyle = Math.random() < 0.5 ? '#5ff2dc' : '#9a7bff';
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

export function createWorld({ scene, renderer, phone = false }) {
  const rng = mulberry32(90210);
  const dummy = new THREE.Object3D();
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  // ---------------------------------------------------------------- layout & terrain functions
  const treePos = { x: -11, z: -9 };
  const plaza = { x: 5, z: 7 };
  const altar = { x: -10.2, z: -3.6 };
  const lowerY = -48;
  function rawHeight(x, z) {
    const r = Math.hypot(x, z);
    const base = 1.45 + 2.1 * Math.pow(clamp(1 - r / 108, 0, 1), 1.15);
    const hills = 1.0 * Math.sin(x * 0.052 + 0.7) * Math.cos(z * 0.046 - 0.4) + 0.52 * Math.sin((x + z) * 0.082 + 1.3);
    return base + hills;
  }
  const PLAZA_H = rawHeight(plaza.x, plaza.z);
  const TREE_H = rawHeight(treePos.x, treePos.z);
  function radiusAt(theta) {
    return 92.0 + 6.2 * Math.sin(3 * theta + 0.6) + 3.3 * Math.sin(5 * theta + 1.7) + 2.0 * Math.cos(7 * theta);
  }
  function groundHeight(x, z) {
    let h = rawHeight(x, z);
    const dp = Math.hypot(x - plaza.x, z - plaza.z);
    h = lerp(h, PLAZA_H, 1 - sstep(7.0, 11.5, dp));
    const dt = Math.hypot(x - treePos.x, z - treePos.z);
    h = lerp(h, TREE_H, (1 - sstep(8.0, 12.5, dt)) * 0.92);
    const r = Math.hypot(x, z);
    const rr = radiusAt(Math.atan2(z, x));
    const rim = sstep(0.86, 1.02, r / rr);
    return lerp(h, 0.55, rim * 0.8);
  }
  function clampToIsland(x, z, margin = 1.5) {
    const r = Math.hypot(x, z);
    if (r < 1e-4) return { x, z };
    const R = Math.max(4, radiusAt(Math.atan2(z, x)) - margin);
    if (r <= R) return { x, z };
    return { x: (x / r) * R, z: (z / r) * R };
  }
  const riverPts = [[39, -90], [39.2, -66], [42.5, -42], [34, -15], [26.5, 6], [23, 28], [17, 50], [8, 72], [1, 102]]
    .map(([x, z]) => new THREE.Vector3(x, 0, z));
  const riverCurve = new THREE.CatmullRomCurve3(riverPts, false, 'catmullrom', 0.5);
  const riverLine = riverCurve.getSpacedPoints(112).map((p) => ({ x: p.x, z: p.z }));
  function riverFrame(i) {
    const a = riverLine[Math.max(0, i - 1)], b = riverLine[Math.min(riverLine.length - 1, i + 1)];
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
    return { tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l };
  }
  function distToRiver(x, z) {
    let m = 1e9;
    for (let i = 0; i < riverLine.length; i += 2) {
      const dx = riverLine[i].x - x, dz = riverLine[i].z - z;
      const d = dx * dx + dz * dz; if (d < m) m = d;
    }
    return Math.sqrt(m);
  }
  const riverHalfW = (i) => 2.35 + 0.62 * Math.sin(i * 0.21 + 0.4);
  let bridgeIdx = 0;
  for (let i = 0; i < riverLine.length; i++) if (Math.abs(riverLine[i].z - 31) < Math.abs(riverLine[bridgeIdx].z - 31)) bridgeIdx = i;
  const bFrame = riverFrame(bridgeIdx);
  const bridge = { x: riverLine[bridgeIdx].x, z: riverLine[bridgeIdx].z, nx: bFrame.nx, nz: bFrame.nz, tx: bFrame.tx, tz: bFrame.tz };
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
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, vertexColors: true, roughness: 0.95, metalness: 0 });
  const underMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  const canopyMat = new THREE.MeshStandardMaterial({ map: canopyTex, color: 0xffffff, roughness: 0.82, metalness: 0, emissive: 0x2bb596, emissiveMap: canopyTex, emissiveIntensity: 0.12 });
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92, metalness: 0, color: 0xd9c7b4, emissive: 0x1e6a63, emissiveIntensity: 0.08 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x72867f, roughness: 0.9, metalness: 0.05, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5c3e, roughness: 0.85 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0x99886a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.82, metalness: 0.05 });
  const glowCyan = new THREE.MeshStandardMaterial({ color: 0xc9ffff, emissive: 0x42e3ff, emissiveIntensity: 2.3, roughness: 0.2 });
  const glowRose = new THREE.MeshStandardMaterial({ color: 0xffd1f0, emissive: 0xff5fc8, emissiveIntensity: 2.1, roughness: 0.25 });
  const glowGold = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffb347, emissiveIntensity: 2.1, roughness: 0.25 });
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
  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0x3a4b38, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
  const sc = 106;
  sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
  sun.shadow.camera.near = 12; sun.shadow.camera.far = 320;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045;
  sun.target.position.set(0, 2, 0);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x7fd6ff, 0.55);
  fill.position.set(-40, 30, -30);
  scene.add(fill);
  const fog = new THREE.FogExp2(0x9fe0e6, 0.0042);
  scene.fog = fog;
  scene.background = new THREE.Color(0x9fe0e6);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#1a63a8') }, uHorizon: { value: new THREE.Color('#9fe0e6') },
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
  // ---------------------------------------------------------------- terrain
  {
    const SEG = 128, RINGS = 32;
    const pos = [], colr = [], uv = [], idx = [];
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      for (let s = 0; s < SEG; s++) {
        const th = (s / SEG) * TAU;
        const R = radiusAt(th);
        const r = R * t;
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        const y = groundHeight(x, z) - (i === RINGS ? 0.22 : 0);
        pos.push(x, y, z);
        uv.push(x / 13, z / 13);
        const v = 0.97 + 0.06 * Math.sin(x * 0.31 + z * 0.17) + 0.04 * Math.cos(z * 0.4 - x * 0.13);
        const rimMix = sstep(0.82, 1.0, t);
        colr.push(lerp(1.0, 0.72, rimMix) * v, lerp(1.0, 0.84, rimMix) * v, lerp(0.93, 0.82, rimMix) * v);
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
  }
  // Underside floating rock mass
  {
    const SEG = 68;
    const levels = [[1.0, -0.25, 0], [0.99, -2.4, 0.02], [0.87, -7.2, 0.07], [0.7, -14.2, 0.1], [0.48, -23.0, 0.12], [0.26, -33.0, 0.14], [0.05, -43.0, 0.06]];
    const pos = [], colr = [], idx = [];
    const cTop = col('#55695b'), cMid = col('#4b3f55'), cLow = col('#242541'), cMoss = col('#3a8c79');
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
        if (j === 0) c.lerp(cMoss, 0.45);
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
    const m = new THREE.Mesh(g, underMat);
    scene.add(m);
  }
  // Lower world far below (a second living world under the clouds)
  {
    const lower = new THREE.Mesh(new THREE.CircleGeometry(480, 64), new THREE.MeshStandardMaterial({ color: 0x0c3a49, roughness: 0.88, metalness: 0.04 }));
    lower.rotation.x = -Math.PI / 2; lower.position.y = lowerY - 3;
    scene.add(lower);
    const lGeo = new THREE.IcosahedronGeometry(1, 1);
    const lMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    const lmesh = addInstanced(lGeo, lMat, 78);
    const tints = ['#1f6f5e', '#2a806b', '#1b5d57', '#3b8f6c', '#246e78', '#4a8d75'].map(col);
    for (let i = 0; i < 78; i++) {
      const a = rng() * TAU, r = 118 + rng() * 286;
      const s = 6.0 + rng() * 12.5;
      setInst(lmesh, i, Math.cos(a) * r, lowerY - 2 + s * 0.25, Math.sin(a) * r, s, s * 0.55, s, rng() * TAU);
      lmesh.setColorAt(i, tints[i % tints.length].clone().multiplyScalar(0.7 + rng() * 0.4));
    }
    lmesh.count = 78; lmesh.instanceMatrix.needsUpdate = true; lmesh.instanceColor.needsUpdate = true;
    const lp = [], lc = [];
    const lightCols = [new THREE.Color('#ffd27a'), new THREE.Color('#78f0ff'), new THREE.Color('#ff9ae0')];
    for (let i = 0; i < 160; i++) {
      const a = rng() * TAU, r = 108 + rng() * 300;
      lp.push(Math.cos(a) * r, lowerY - 1 + rng() * 3, Math.sin(a) * r);
      const c = lightCols[(rng() * 3) | 0]; lc.push(c.r, c.g, c.b);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    const lpts = new THREE.Points(lg, new THREE.PointsMaterial({ size: 1.1, map: cloudTex, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(lpts);
  }
  // ---------------------------------------------------------------- rivers, waterfall, roads, plaza
  function makeRibbon(line, halfW, yOff, material, uAcross = 1, vScale = 0.12, crown = 0) {
    const n = line.length;
    const pos = [], uv = [], idx = [];
    const across = 3;
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const hw = typeof halfW === 'function' ? halfW(i) : halfW;
      for (let k = 0; k < across; k++) {
        const u = k / (across - 1);
        const off = (u - 0.5) * 2 * hw;
        const x = line[i].x + nx * off, z = line[i].z + nz * off;
        pos.push(x, groundHeight(x, z) + yOff + crown * Math.sin(u * Math.PI), z);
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
  makeRibbon(riverLine, (i) => riverHalfW(i) + 0.85, 0.045, new THREE.MeshStandardMaterial({ color: 0x143f47, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uDeep: { value: new THREE.Color('#0a5a7d') }, uShallow: { value: new THREE.Color('#3cd0d6') }, uGlow: { value: new THREE.Color('#b5fbff') } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uNight; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uGlow;
      void main(){
        float edge = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
        vec3 c = mix(uDeep, uShallow, edge * 0.85 + 0.1);
        float rip = sin(vUv.y * 92.0 - uTime * 2.6 + sin(vUv.x * 11.0 + uTime * 0.7) * 2.0) * 0.5 + 0.5;
        float s = smoothstep(0.76, 0.98, rip) * edge;
        c += uGlow * s * (0.35 + uNight * 0.85);
        float foam = smoothstep(0.68, 0.98, 1.0 - edge) * 0.35;
        c += vec3(0.85, 1.0, 1.0) * foam;
        gl_FragColor = vec4(c, mix(0.68, 0.93, edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const riverMesh = makeRibbon(riverLine, riverHalfW, 0.13, waterMat, 1, 0.12, 0.06);
  riverMesh.renderOrder = 2;
  const wfMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uTint: { value: new THREE.Color('#9df5ff') } },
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
        c += vec3(0.2, 0.55, 0.7) * uNight * 0.5;
        gl_FragColor = vec4(c, side * fade * (0.55 + st * 0.35));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  {
    const fr = riverFrame(riverLine.length - 1);
    const dir = Math.atan2(fr.tz, fr.tx);
      const endR = radiusAt(dir) - 1.4;
      const ex = Math.cos(dir) * endR, ez = Math.sin(dir) * endR;
      const gf = new THREE.PlaneGeometry(5.8, 42, 1, 12);
    const p = gf.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, -0.018 * y * y); }
    gf.computeVertexNormals();
    const fall = new THREE.Mesh(gf, wfMat);
      fall.position.set(ex + fr.tx * 1.6, groundHeight(ex, ez) - 19.5, ez + fr.tz * 1.6);
      fall.lookAt(ex + fr.tx * 24, fall.position.y, ez + fr.tz * 24);
    fall.renderOrder = 3;
    scene.add(fall);
  }
  // Bridge
  {
    const deckY = groundHeight(bridge.x, bridge.z) + 0.58;
    const ry = Math.atan2(-bridge.nz, bridge.nx);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.28, 3.3), woodMat);
    deck.position.set(bridge.x, deckY, bridge.z); deck.rotation.y = ry; deck.castShadow = true; deck.receiveShadow = true;
    scene.add(deck);
    for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.55, 0.16), woodMat);
        rail.position.set(bridge.x + bridge.tx * side * 1.55, deckY + 0.46, bridge.z + bridge.tz * side * 1.55);
      rail.rotation.y = ry; rail.castShadow = true; scene.add(rail);
    }
  }
    // Landmark sites (positions shared by landmarks, buildings, flora and jobs)
    const siteList = [
      { key: 'workshop', x: -32, z: 26, r: 3.3, name: 'Artisan Workshop' },
      { key: 'market', x: -36, z: -27, r: 4.0, name: 'Lantern Market' },
      { key: 'mine', x: 53, z: -12, r: 4.2, name: 'Crystal Mine' },
      { key: 'lookout', x: 16, z: -56, r: 3.2, name: 'Stargazer Lookout' },
      { key: 'harbor', x: 33, z: 40, r: 3.2, name: 'River Harbor' },
      { key: 'skyport', x: 0, z: -70, r: 3.4, name: 'Skyport' },
    ];
    const sites = {}; siteList.forEach((s) => { sites[s.key] = s; });
    const distToSites = (x, z) => { let m = 1e9; for (const s of siteList) { const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < m) m = d; } return m; };
  // Roads
  makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 1.2, z: 5.6 }, { x: -4.8, z: 2.2 }, { x: -9.2, z: -2.2 }], 1.05, 0.055, pathMat);
  makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 7.2, z: 12 }, { x: 8.6, z: 16.2 }, { x: bridge.x, z: bridge.z }, { x: bridge.x + bridge.nx * 5, z: bridge.z + bridge.nz * 5 }], 0.95, 0.06, pathMat);
    makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 0.5, z: 13.5 }, { x: -8, z: 19 }, { x: -19, z: 23 }, { x: -27, z: 24.5 }, { x: sites.workshop.x + 4.2, z: sites.workshop.z - 1.6 }], 0.9, 0.06, pathMat);
    makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 2.6, z: 0 }, { x: -0.5, z: -11 }, { x: 1.5, z: -23 }, { x: 1, z: -38 }, { x: 0, z: sites.skyport.z + 4.6 }], 0.9, 0.06, pathMat);
    makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 2.6, z: 0 }, { x: -5, z: -8 }, { x: -17, z: -14 }, { x: -27, z: -21 }, { x: sites.market.x + 5.2, z: sites.market.z + 1.4 }], 0.82, 0.06, pathMat);
    makeRibbon([{ x: bridge.x + bridge.nx * 5, z: bridge.z + bridge.nz * 5 }, { x: 18, z: 44 }, { x: 26, z: 43 }, { x: sites.harbor.x - 4.4, z: sites.harbor.z - 1.2 }], 0.78, 0.06, pathMat);
    makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 12, z: 6 }, { x: 26, z: 1 }, { x: 40, z: -4 }, { x: sites.mine.x - 5.2, z: sites.mine.z + 1.8 }], 0.82, 0.06, pathMat);
    makeRibbon([{ x: plaza.x, z: plaza.z }, { x: 2.6, z: 0 }, { x: -0.5, z: -11 }, { x: 3, z: -28 }, { x: 9, z: -42 }, { x: sites.lookout.x - 1.8, z: sites.lookout.z + 4.4 }], 0.82, 0.06, pathMat);
  // Plaza
  {
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.2, 7.5, 56), pathMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(plaza.x, PLAZA_H + 0.055, plaza.z); ring.receiveShadow = true; scene.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(6.2, 56), plazaMat);
    disc.rotation.x = -Math.PI / 2; disc.position.set(plaza.x, PLAZA_H + 0.075, plaza.z); disc.receiveShadow = true; scene.add(disc);
  }
  // ---------------------------------------------------------------- fields
  const fields = [];
  {
      const cands = [[-25, 12, 0.3], [-29, 2, 1.2], [-21, 22, -0.4], [-40, 34, 0.9], [5, -27, 0.1], [-6, -32, 0.6], [17, -22, -0.5], [29, 15, 1.57], [-35, 10, 0.7], [11, -34, 0.2], [-48, 12, 0.4], [42, 8, 1.1], [-14, -45, 0.2], [56, 12, 0.5], [-40, 24, -0.6], [30, -34, 0.9], [62, -26, 0.3], [-18, 44, 1.0]];
    for (const [x, z, rot] of cands) {
        if (fields.length >= 14) break;
      if (Math.hypot(x, z) > radiusAt(Math.atan2(z, x)) - 7) continue;
        if (distToRiver(x, z) < 7.5) continue;
        if (distToSites(x, z) < 2.4) continue;
        if (Math.hypot(x - bridge.x, z - bridge.z) < 6.5) continue;
      if (Math.hypot(x - treePos.x, z - treePos.z) < 10 || Math.hypot(x - plaza.x, z - plaza.z) < 13) continue;
        if (fields.some((f) => Math.hypot(f.x - x, f.z - z) < 7)) continue;
      fields.push({ x, z, rot });
    }
  }
  const fieldMesh = addInstanced(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), fields.length);
  fieldMesh.receiveShadow = true;
  const fieldTints = ['#7d9a4d', '#a4aa55', '#5f9a60', '#c2a75a', '#6fa75b', '#9e9f4b'].map(col);
  // ---------------------------------------------------------------- buildings
  const buildings = [];
  {
      const districts = [
        { cx: plaza.x, cz: plaza.z, rMin: 11.8, rMax: 36, count: 26 },
        { cx: -43, cz: -33, rMin: 5.5, rMax: 23, count: 14 },
        { cx: -36, cz: 42, rMin: 5.5, rMax: 23, count: 13 },
        { cx: 50, cz: 34, rMin: 5.0, rMax: 20, count: 13 },
      ];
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
          if (Math.hypot(x - bridge.x, z - bridge.z) < 6.0) continue;
          if (buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 5.3)) continue;
          buildings.push({ x, z, y: groundHeight(x, z), rot: Math.atan2(d.cx - x, d.cz - z), variant: rng(), tint: rng(), unlockEra: 0, idx: buildings.length });
          made++;
        }
      }
    buildings.sort((a, b) => Math.hypot(a.x - plaza.x, a.z - plaza.z) - Math.hypot(b.x - plaza.x, b.z - plaza.z));
      const rest = Math.max(1, buildings.length - 8);
      buildings.forEach((b, i) => {
        b.idx = i;
        b.unlockEra = i < 8 ? 0 : Math.min(10, 1 + Math.floor(((i - 8) / rest) * 10));
      });
  }
  const wallPal = ['#d9b98a', '#e2c491', '#e6cc9c', '#c8bca6', '#ece4cf', '#d9c29a', '#d99574', '#9aa6ac', '#bfe6df', '#eef2ee', '#e6dcff'].map(col);
  const roofPal = ['#3f8f6b', '#c7a252', '#3c9a97', '#446b8f', '#c7714a', '#36588f', '#3f8f86', '#5b6770', '#45e0d8', '#a7bccb', '#a986ff'].map(col);
  const wallTints = ['#e8c9a2', '#d7a982', '#f0d4aa', '#c6b39c', '#e4b28d', '#bfa88a'].map(col);
  const roofTints = ['#3f8b70', '#b1774d', '#4d8f9a', '#7c6bb5', '#c59a4e', '#3e7d7e'].map(col);
  const wallMesh = addInstanced(new THREE.CylinderGeometry(0.86, 1.0, 1, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.03 }), buildings.length, { cast: true, receive: true });
  const roofMesh = addInstanced(new THREE.ConeGeometry(1, 1, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05 }), buildings.length, { cast: true });
  const windowMesh = addInstanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffb347, emissiveIntensity: 2.0, roughness: 0.3 }), buildings.length);
  const spireMesh = addInstanced(new THREE.ConeGeometry(1, 1, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.25 }), buildings.length, { cast: true });
  const beaconMesh = addInstanced(new THREE.OctahedronGeometry(1, 0), glowCyan, buildings.length);
  const obstacles = [{ x: treePos.x, z: treePos.z, r: 2.9 }, { x: altar.x, z: altar.z, r: 1.6 }];
  let spirePositions = [];
  function refreshEra(era) {
    let wc = 0, sc2 = 0;
    obstacles.length = 0;
    obstacles.push({ x: treePos.x, z: treePos.z, r: 2.9 }, { x: altar.x, z: altar.z, r: 1.6 });
      for (const s of siteList) obstacles.push({ x: s.x, z: s.z, r: s.r });
    spirePositions = [];
    for (const b of buildings) {
      if (b.unlockEra > era) continue;
        const growth = 1 + Math.min(0.66, (era - b.unlockEra) * 0.12);
        const fut = era >= 10 ? 0.6 : era >= 9 ? 0.32 : 0;
      const rBase = (1.55 + b.variant * 0.55) * growth;
      let hBase = (1.75 + b.variant * 0.55) * growth * (b.unlockEra >= 3 ? 1.2 : 1);
      hBase *= 1 + fut;
      const roofH = (1.45 + b.variant * 0.55) * growth * (1 + (era >= 5 ? 0.16 : 0));
      const r = b.rot;
      setInst(wallMesh, wc, b.x, b.y - 0.08 + hBase / 2, b.z, rBase, hBase, rBase, r);
      const wallC = wallTints[(b.idx + 1) % wallTints.length].clone().lerp(wallPal[era], 0.68);
      wallMesh.setColorAt(wc, wallC);
      setInst(roofMesh, wc, b.x, b.y - 0.08 + hBase + roofH * 0.47, b.z, rBase * 1.24, roofH, rBase * 1.24, r + 0.2);
      const roofC = roofTints[(b.idx + 2) % roofTints.length].clone().lerp(roofPal[era], 0.72).multiplyScalar(0.9 + b.tint * 0.22);
      roofMesh.setColorAt(wc, roofC);
      const fx = b.x + Math.sin(r) * rBase * 0.94, fz = b.z + Math.cos(r) * rBase * 0.94;
      setInst(windowMesh, wc, fx, b.y + hBase * 0.56, fz, 0.24 + b.variant * 0.07, 0.32 + b.variant * 0.08, 0.2, r);
      wc++;
      const tall = b.unlockEra >= 6 || (era >= 4 && b.variant > 0.66);
      if (tall) {
        const spH = 4.4 + growth * 2.2 + (era >= 9 ? 2.5 : 0);
        setInst(spireMesh, sc2, b.x, b.y - 0.08 + hBase + roofH * 0.82 + spH * 0.46, b.z, rBase * 0.34, spH, rBase * 0.34, r + 0.4);
        spireMesh.setColorAt(sc2, roofPal[era].clone().multiplyScalar(0.85));
        const by = b.y - 0.08 + hBase + roofH * 0.82 + spH * 0.92;
        setInst(beaconMesh, sc2, b.x, by, b.z, 0.24, 0.36, 0.24, r);
        spirePositions.push({ x: b.x, y: by, z: b.z });
        sc2++;
      }
      obstacles.push({ x: b.x, z: b.z, r: rBase + 0.55 });
    }
    for (const [mesh, cnt] of [[wallMesh, wc], [roofMesh, wc], [windowMesh, wc], [spireMesh, sc2], [beaconMesh, sc2]]) {
      mesh.count = cnt; mesh.visible = cnt > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    fieldMesh.count = era >= 1 ? fields.length : 0; fieldMesh.visible = era >= 1;
    fieldMesh.instanceMatrix.needsUpdate = true; if (fieldMesh.instanceColor) fieldMesh.instanceColor.needsUpdate = true;
  }
  fields.forEach((f, i) => {
    setInst(fieldMesh, i, f.x, groundHeight(f.x, f.z) + 0.1, f.z, 3.3 + (i % 2) * 0.7, 1, 2.5, f.rot);
    fieldMesh.setColorAt(i, fieldTints[i % fieldTints.length].clone());
  });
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
  const treeLight = new THREE.PointLight(0xff7be0, 16, 38, 1.7);
  treeLight.position.set(treePos.x, TREE_H + 12, treePos.z + 1);
  scene.add(treeLight);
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
  }
  // Altar
  const altarLight = new THREE.PointLight(0x66eaff, 22, 15, 1.8);
  altarLight.position.set(altar.x, groundHeight(altar.x, altar.z) + 2.2, altar.z);
  scene.add(altarLight);
  const altarCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: 0xd6ffff, emissive: 0x3fe8ff, emissiveIntensity: 2.6, roughness: 0.1, metalness: 0.2 }));
  {
    const ay = groundHeight(altar.x, altar.z);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.65, 0.72, 10), stoneMat);
    ped.position.set(altar.x, ay + 0.36, altar.z); ped.castShadow = true; ped.receiveShadow = true; scene.add(ped);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.3, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x93b0a6, roughness: 0.7 }));
    top.position.set(altar.x, ay + 0.8, altar.z); top.castShadow = true; scene.add(top);
    altarCrystal.position.set(altar.x, ay + 2.55, altar.z);
    altarCrystal.scale.set(1, 1.65, 1); altarCrystal.castShadow = true; scene.add(altarCrystal);
    const mini = addInstanced(new THREE.OctahedronGeometry(0.14, 0), glowCyan, 3);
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
      const starMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ff, emissive: 0x7fd8ff, emissiveIntensity: 2.2, roughness: 0.1 });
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
        for (let i = 0; i < 7; i++) addBox(g, 2.2, 0.16, 0.44, woodMat, 0, 0.28 + 0.02 * Math.sin(i), -3 + i * 1.05);
        for (const sx of [-0.95, 0.95]) addBox(g, 0.16, 0.24, 7.0, woodMat, sx, 0.42, 0.2);
        for (const [lx, lz] of [[-1.2, -2.8], [1.2, 1.6], [-1.2, 3.2]]) { addCyl(g, 0.07, 0.09, 2.5, 5, woodMat, lx, 1.4, lz); addCrystal(g, glowGold, lx, 2.85, lz, 0.32); }
        addBox(g, 1.5, 0.6, 4.6, new THREE.MeshStandardMaterial({ color: 0x77543a, roughness: 0.85 }), 3.5, 0.45, 1.4, 0.4);
        addBox(g, 0.12, 2.5, 0.12, woodMat, 3.5, 1.85, 1.0, 0.4);
        addBox(g, 0.08, 1.5, 1.7, sailMat, 3.5, 1.95, 1.0, 0.4);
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
        const pad = new THREE.Mesh(new THREE.CircleGeometry(2.8, 32), new THREE.MeshBasicMaterial({ color: 0x66ecff, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }));
        pad.rotation.x = -Math.PI / 2; pad.position.y = 0.14; g.add(pad);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.1, 6, 40), glowCyan); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.16; g.add(ring);
        skyBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 90, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x8ff4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        skyBeam.position.set(0, 46, 0); skyBeam.visible = false; g.add(skyBeam);
        siteGroups.skyport = g;
      }
    }
  // ---------------------------------------------------------------- flora & clutter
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
    if (Math.hypot(x - bridge.x, z - bridge.z) < 4.2) return false;
    return true;
  }
  const forestSpots = [];
  {
      const MAXT = 240;
    const trunkMesh = addInstanced(new THREE.CylinderGeometry(0.72, 1.0, 1, 6), barkMat, MAXT, { cast: true, receive: true });
    const canMesh = addInstanced(new THREE.IcosahedronGeometry(1, 1), canopyMat, MAXT * 2, { cast: true, receive: true });
    const trunkTints = ['#ffffff', '#e6fff1', '#f1e7ff', '#dffcf3'].map(col);
    const leafTints = ['#ffffff', '#e2fff0', '#f2e9ff', '#d7fff1', '#eaffdf', '#c9f7e8'].map(col);
    let ti = 0, ci = 0, tries = 0;
      while (ti < MAXT && tries < 5600) {
      tries++;
        const a = rng() * TAU, r = 14 + Math.sqrt(rng()) * 77;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!floraFree(x, z, true)) continue;
        if (r < 38 && rng() < 0.58) continue;
      const y = groundHeight(x, z);
      const h = 3.2 + rng() * 3.0, tr = 0.28 + rng() * 0.22;
      setInst(trunkMesh, ti, x, y + h / 2 - 0.1, z, tr, h, tr, rng() * TAU);
      trunkMesh.setColorAt(ti, trunkTints[ti % 4]);
      ti++;
      const cs = 2.0 + rng() * 1.9;
      setInst(canMesh, ci, x, y + h + cs * 0.32, z, cs, cs * 0.74, cs, rng() * TAU, rng() * 0.2, rng() * 0.2);
      canMesh.setColorAt(ci, leafTints[ci % leafTints.length]); ci++;
      const cs2 = cs * 0.66;
      setInst(canMesh, ci, x + (rng() - 0.5) * cs * 0.9, y + h + cs * 0.62, z + (rng() - 0.5) * cs * 0.9, cs2, cs2 * 0.8, cs2, rng() * TAU);
      canMesh.setColorAt(ci, leafTints[ci % leafTints.length]); ci++;
        if (ti % 3 === 0 && forestSpots.length < 44) {
        const sa = rng() * TAU;
        forestSpots.push({ x: x + Math.cos(sa) * (cs + 0.6), z: z + Math.sin(sa) * (cs + 0.6) });
      }
    }
    trunkMesh.count = ti; canMesh.count = ci;
    trunkMesh.instanceMatrix.needsUpdate = true; canMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.instanceColor.needsUpdate = true; canMesh.instanceColor.needsUpdate = true;
  }
  {
      const MAXF = 310;
    const fernMesh = addInstanced(new THREE.ConeGeometry(0.9, 1, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), MAXF);
    fernMesh.receiveShadow = true;
    const tints = ['#3f9b62', '#2f8c76', '#59b36b', '#2c7f82', '#6fbf6c', '#3a9a8d'].map(col);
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
  }
  {
      const MAXG = 520;
    const grassMesh = addInstanced(new THREE.ConeGeometry(0.5, 1, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), MAXG);
    const tints = ['#5fb35f', '#3f9c74', '#82c96a', '#3a937f', '#a4cf6c'].map(col);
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
  }
  {
      const MAXR = 96;
    const rockMesh = addInstanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), MAXR, { cast: true, receive: true });
    const tints = ['#7d8c88', '#6c7880', '#8b9a90', '#6d877f', '#8f8f9c'].map(col);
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
      rockMesh.setColorAt(ri, tints[ri % tints.length]); ri++;
    }
    rockMesh.count = ri; rockMesh.instanceMatrix.needsUpdate = true; rockMesh.instanceColor.needsUpdate = true;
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
  }
  // ---------------------------------------------------------------- spirit blooms (gatherable)
    const bloomCands = [[9, 1], [-1, 14], [14, -4], [-17, 3], [1, -15], [19, 10], [-8, 19], [-22, -4], [-3, 26], [10, 29], [30, -2], [-30, 12], [44, -24], [-44, 4], [2, 48], [56, 22], [-16, -48], [22, -44], [-56, -8], [36, 54], [10, -58], [-50, 44]];
  const blooms = [];
  for (const [cx, cz] of bloomCands) {
      if (blooms.length >= 18) break;
    let px = cx, pz = cz, ok = false;
    for (let k = 0; k < 14 && !ok; k++) {
      const r = Math.hypot(px, pz);
      if (r < radiusAt(Math.atan2(pz, px)) - 5 && distToSpots(px, pz, allSpots) > 1.5 && Math.hypot(px - plaza.x, pz - plaza.z) > 7.8 &&
        distToRiver(px, pz) > 2.8 && Math.hypot(px - treePos.x, pz - treePos.z) > 4 && Math.hypot(px - altar.x, pz - altar.z) > 2.4 &&
        !fields.some((f) => Math.hypot(f.x - px, f.z - pz) < 4.2) && !blooms.some((b) => Math.hypot(b.x - px, b.z - pz) < 5)) ok = true;
      else { px += Math.cos(k * 2.3) * 2.4; pz += Math.sin(k * 2.3) * 2.4; }
    }
    if (ok) { const y = groundHeight(px, pz); blooms.push({ x: px, z: pz, y, active: true, timer: 0, id: blooms.length }); }
  }
  const bloomStem = addInstanced(new THREE.CylinderGeometry(0.035, 0.06, 1, 5), new THREE.MeshStandardMaterial({ color: 0x7de6c4, roughness: 0.5, emissive: 0x1b7f73, emissiveIntensity: 0.5 }), blooms.length);
  const bloomOrb = addInstanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xd8ffff, emissive: 0x5ff4ff, emissiveIntensity: 2.7, roughness: 0.15 }), blooms.length);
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
  const islandDefs = [
      { name: 'Verdant Reach', x: 52, z: -34, y: 48, r: 23, topA: '#59c777', topB: '#a9e58a', accent: 0x6ff7ff, rotSpeed: 0, phase: 0.3 },
      { name: 'Mistveil Crag', x: -54, z: -28, y: 50, r: 20, topA: '#4fb7a8', topB: '#9ee4cf', accent: 0xa79bff, rotSpeed: 0, phase: 1.7 },
      { name: 'Emberdrift', x: -38, z: 58, y: 44, r: 18, topA: '#71b965', topB: '#e2d27a', accent: 0xffc36a, rotSpeed: 0, phase: 2.9 },
      { name: 'Halo Arch', x: 46, z: 44, y: 56, r: 16, topA: '#5bb8c9', topB: '#c6b3f0', accent: 0xff93dd, rotSpeed: 0, phase: 4.1 },
  ];
    const skyShapeR = (th) => 1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th);
    function topYLocal(def, lx, lz) {
      const nx = lx / def.r, nz = lz / def.r;
      const th = Math.atan2(nz, nx);
      const R = skyShapeR(th);
      const t = Math.min(1, Math.hypot(nx, nz) / R);
      return (0.035 + 0.06 * (1 - t * t) + 0.012 * Math.sin(nx * 5 + nz * 3)) * def.r;
    }
    islandDefs.forEach((d) => {
      d.padLocal = { x: d.r * 0.34, z: d.r * 0.30 };
      d.shrineLocal = { x: -d.r * 0.34, z: d.r * 0.20 };
      d.treeLocal = { x: d.r * 0.04, z: -d.r * 0.24 };
      d.pondLocal = { x: -d.r * 0.02, z: d.r * 0.46 };
    });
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
      colr.push(shade, shade, shade);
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
    const cA = col('#6a5a72'), cB = col('#252441'), cM = col('#3b8f7f');
    for (let j = 0; j < levels.length; j++) for (let s = 0; s < SEG; s++) {
      const th = (s / SEG) * TAU, [rf, depth, jag] = levels[j];
      const R = (1 + 0.08 * Math.sin(3 * th + 0.5) + 0.04 * Math.cos(5 * th)) * rf * (1 + jag * Math.sin(s * 1.9 + j * 2.2));
        pos.push(Math.cos(th) * R, 0.06 + depth + (j > 1 ? 0.05 * Math.sin(s * 0.9 + j * 1.7) : 0), Math.sin(th) * R);
      const c = new THREE.Color().copy(cA).lerp(cB, clamp(j / 3.5, 0, 1)); if (j === 0) c.lerp(cM, 0.5);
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
  const islands = [];
    for (let di = 0; di < islandDefs.length; di++) {
      const def = islandDefs[di];
    const g = new THREE.Group();
    const topMat = new THREE.MeshStandardMaterial({ map: groundTex, color: col(def.topA).lerp(col('#ffffff'), 0.52), vertexColors: true, roughness: 0.9 });
    const underM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide });
      const top = new THREE.Mesh(islandTopGeo, topMat); top.scale.set(def.r, def.r, def.r); top.receiveShadow = true; g.add(top);
    const under = new THREE.Mesh(islandUnderGeo, underM); under.scale.set(def.r, def.r, def.r); g.add(under);
    const capMat = new THREE.MeshStandardMaterial({ map: canopyTex, color: col(def.topB), emissive: def.accent, emissiveMap: canopyTex, emissiveIntensity: 0.35, roughness: 0.8 });
      def.capMat = capMat;
      const iRng = mulberry32(1337 + di * 97);
      // giant ancestor tree
      const tl = def.treeLocal, tY = topYLocal(def, tl.x, tl.z);
      const thT = def.r * 0.34, trT = def.r * 0.035;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(trT * 0.7, trT, thT, 8), barkMat);
      trunk.position.set(tl.x, tY + thT * 0.46, tl.z); trunk.castShadow = true; g.add(trunk);
      const crownGeo = new THREE.IcosahedronGeometry(1, 1);
      const cOff = [[0, thT * 1.02, 0, def.r * 0.17], [def.r * 0.11, thT * 0.86, def.r * 0.05, def.r * 0.125], [-def.r * 0.10, thT * 0.9, -def.r * 0.06, def.r * 0.13], [def.r * 0.02, thT * 1.2, -def.r * 0.04, def.r * 0.115]];
      for (let k = 0; k < cOff.length; k++) {
        const co = cOff[k];
        const crown = new THREE.Mesh(crownGeo, capMat);
        crown.position.set(tl.x + co[0], tY + co[1], tl.z + co[2]); crown.scale.set(co[3], co[3] * 0.66, co[3] * 0.94); crown.rotation.y = k * 0.9; crown.castShadow = k === 0; g.add(crown);
      }
      // small grove
      const barkGeo = new THREE.CylinderGeometry(0.7, 1.0, 1, 6);
      const placeOk = (lx, lz, margin) => {
        const th = Math.atan2(lz, lx), R = skyShapeR(th) * def.r - margin;
        if (Math.hypot(lx, lz) > R) return false;
        const near = (p, d) => Math.hypot(lx - p.x, lz - p.z) < d;
        if (near(def.padLocal, def.r * 0.24) || near(def.shrineLocal, def.r * 0.22) || near(def.pondLocal, def.r * 0.21) || near(def.treeLocal, def.r * 0.24)) return false;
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
      }
      // pond hugging the surface
      {
        const pr = def.r * 0.14, pg = new THREE.CircleGeometry(pr, 26).rotateX(-Math.PI / 2);
        const pp = pg.attributes.position, py0 = topYLocal(def, def.pondLocal.x, def.pondLocal.z);
        for (let i = 0; i < pp.count; i++) pp.setY(i, topYLocal(def, def.pondLocal.x + pp.getX(i), def.pondLocal.z + pp.getZ(i)) - py0 + 0.08);
        pg.computeVertexNormals();
        const pond = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x2bb6cf, emissive: 0x1d7fa8, emissiveIntensity: 0.75, roughness: 0.18, metalness: 0.15 }));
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
      // hanging vines
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f7a60, roughness: 0.9 });
      for (let k = 0; k < 7; k++) {
        const a = toCenter + 0.7 + k * 1.25 + 0.3 * Math.sin(k * 2.1 + def.phase);
        const len = def.r * (0.18 + 0.11 * (((k * 37) % 5) / 5)) + 1.5;
        const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.05, len, 5), vineMat);
        vine.position.set(Math.cos(a) * skyShapeR(a) * def.r * 0.84, -len / 2 - 0.02 * def.r, Math.sin(a) * skyShapeR(a) * def.r * 0.84); g.add(vine);
    }
      // underside crystals
    const cryMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: def.accent, emissiveIntensity: 2.1, roughness: 0.15, metalness: 0.15 });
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
      const bulbMat = new THREE.MeshBasicMaterial({ color: def.accent, toneMapped: false });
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
      const padDisc = new THREE.Mesh(new THREE.CircleGeometry(def.r * 0.13, 30), new THREE.MeshBasicMaterial({ color: def.accent, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      padDisc.rotation.x = -Math.PI / 2; padDisc.position.set(pl.x, py + 0.1, pl.z); g.add(padDisc);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(def.r * 0.135, 0.15, 6, 40), new THREE.MeshBasicMaterial({ color: def.accent, toneMapped: false }));
      padRing.rotation.x = -Math.PI / 2; padRing.position.set(pl.x, py + 0.14, pl.z); g.add(padRing);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + 0.5 + def.phase, pr2 = def.r * 0.17;
        const lx = pl.x + Math.cos(a) * pr2, lz = pl.z + Math.sin(a) * pr2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.5, 5), stoneMat);
        post.position.set(lx, topYLocal(def, lx, lz) + 0.72, lz); g.add(post);
        const orb = new THREE.Mesh(bulbGeo, glowCyan); orb.position.set(lx, topYLocal(def, lx, lz) + 1.62, lz); orb.scale.set(0.16, 0.22, 0.16); g.add(orb);
      }
      def.padRing = padRing;
      // shrine
      const shl = def.shrineLocal, shy = topYLocal(def, shl.x, shl.z);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(def.r * 0.04, def.r * 0.058, def.r * 0.085, 8), stoneMat);
      ped.position.set(shl.x, shy + def.r * 0.042, shl.z); ped.castShadow = true; g.add(ped);
      const shTop = new THREE.Mesh(new THREE.CylinderGeometry(def.r * 0.05, def.r * 0.044, def.r * 0.016, 8), new THREE.MeshStandardMaterial({ color: 0x9ab5ac, roughness: 0.65 }));
      shTop.position.set(shl.x, shy + def.r * 0.092, shl.z); g.add(shTop);
      const sMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: def.accent, emissiveIntensity: 2.6, roughness: 0.12, metalness: 0.2 });
      def.shrineMat = sMat;
      const shrineCry = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), sMat);
      const shScale = def.r * 0.05;
      shrineCry.position.set(shl.x, shy + def.r * 0.165, shl.z); shrineCry.scale.set(shScale, shScale * 2.3, shScale); g.add(shrineCry);
      def.shrineCrystal = shrineCry;
      const shLight = new THREE.PointLight(def.accent, 14, def.r * 0.95, 1.8);
      shLight.position.set(shl.x, shy + def.r * 0.2, shl.z); g.add(shLight);
      def.shrineLight = shLight;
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
        const a = rng() * TAU, r = lower ? 128 + rng() * 180 : 140 + rng() * 160;
        const y = lower ? -36 - rng() * 8 : 34 + rng() * 36;
        const s = lower ? 18 + rng() * 20 : 8 + rng() * 11;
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
  const DAY_TOP = col('#1a63a8'), DAY_HOR = col('#9fe0e6'), DUSK_TOP = col('#273a78'), DUSK_HOR = col('#ff9a5e'), NIGHT_TOP = col('#03081d'), NIGHT_HOR = col('#102c46');
  const SUN_WARM = col('#ffb066'), SUN_NOON = col('#fff2d8'), MOON_COL = col('#9cc8ff');
  const cTop = new THREE.Color(), cHor = new THREE.Color(), cSun = new THREE.Color(), cSunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), sunAim = new THREE.Vector3();
  const env = { night: 0, golden: 0, elev: 1, sunDir: new THREE.Vector3(0, 1, 0), skyBlend: 0 };
  let skyOpen = false, skyBlend = 0;
  function update(dt, elapsed, st) {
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
    const moonI = night * 0.55;
    sun.intensity = sunI + moonI;
    sun.color.copy(elev >= -0.02 ? cSun : MOON_COL);
      sun.position.copy(cSunDir).multiplyScalar(170).add(sun.target.position);
    hemi.intensity = 0.55 + dayW * 0.85 + duskW * 0.15;
    hemi.color.copy(cHor).lerp(col('#e8f7ff'), 0.35);
    hemi.groundColor.copy(col('#2c3d33')).lerp(col('#16304a'), night * 0.6 + duskW * 0.25);
    fill.intensity = 0.25 + dayW * 0.35 + night * 0.25;
    fill.color.copy(col('#8ad7ff')).lerp(col('#9b8cff'), duskW * 0.6);
    fog.color.copy(cHor).lerp(cTop, 0.12);
    scene.background.copy(fog.color);
      fog.density = lerp(0.0027, 0.0032, dayW) + night * 0.0006;
    const glow = 0.95 + night * 2.6 + duskW * 0.5;
    glowCyan.emissiveIntensity = glow; glowRose.emissiveIntensity = glow * 0.95; glowGold.emissiveIntensity = glow * 0.95;
    windowMesh.material.emissiveIntensity = 0.45 + night * 2.6 + duskW * 0.8;
    altarCrystal.material.emissiveIntensity = 1.5 + night * 2.2;
    canopyMat.emissiveIntensity = 0.1 + night * 0.72 + duskW * 0.06;
    barkMat.emissiveIntensity = 0.06 + night * 0.35;
    treeLight.intensity = 8 + night * 42 + duskW * 10;
    altarLight.intensity = 10 + night * 34;
    cloudMat.color.copy(col('#ffffff')).lerp(col('#ffd8c2'), duskW * 0.7).lerp(col('#2a3e6a'), night * 0.78);
    cloudMat.opacity = 0.34 - night * 0.16;
    waterMat.uniforms.uTime.value = elapsed; waterMat.uniforms.uNight.value = night;
    wfMat.uniforms.uTime.value = elapsed; wfMat.uniforms.uNight.value = night;
    altarCrystal.position.y = groundHeight(altar.x, altar.z) + 2.55 + Math.sin(elapsed * 1.5) * 0.18;
    altarCrystal.rotation.y = elapsed * 0.6;
    for (let i = 0; i < blooms.length; i++) if (blooms[i].active) {
      dummy.position.set(blooms[i].x, blooms[i].y + 1.28 + Math.sin(elapsed * 2 + i) * 0.08, blooms[i].z);
      dummy.rotation.set(0, elapsed * 1.2 + i, 0); dummy.scale.set(0.3, 0.42, 0.3); dummy.updateMatrix();
      bloomOrb.setMatrixAt(i, dummy.matrix);
    }
    bloomOrb.instanceMatrix.needsUpdate = true;
    cloudMesh.rotation.y = elapsed * 0.0035;
      if (skyOpen) skyBlend = Math.min(1, skyBlend + dt / 4.2);
    env.skyBlend = skyBlend;
    const ease = 1 - Math.pow(1 - skyBlend, 3);
    islands.forEach((g) => {
      const def = g.userData.def;
        g.position.set(def.x, def.y + (1 - ease) * 58 + Math.sin(elapsed * 0.5 + def.phase) * 0.45 * ease, def.z);
      g.scale.setScalar(0.72 + 0.28 * ease);
      g.rotation.y = def.phase + elapsed * def.rotSpeed * (0.2 + 0.8 * ease);
        if (def.capMat) def.capMat.emissiveIntensity = 0.26 + night * 0.8;
        if (def.pondMat) def.pondMat.emissiveIntensity = 0.55 + night * 1.1;
        if (def.shrineMat) def.shrineMat.emissiveIntensity = 1.9 + night * 2.4 + 0.35 * Math.sin(elapsed * 2.2 + def.phase);
        if (def.shrineLight) def.shrineLight.intensity = 9 + night * 22;
        if (def.shrineCrystal) { def.shrineCrystal.position.y = topYLocal(def, def.shrineLocal.x, def.shrineLocal.z) + def.r * 0.175 + Math.sin(elapsed * 1.4 + def.phase) * 0.25; def.shrineCrystal.rotation.y = elapsed * 0.5 + def.phase; }
        if (def.cryMat) def.cryMat.emissiveIntensity = 1.2 + night * 2.2;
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
    function skyShrineWorld(i) { const d = islandDefs[i]; return d ? skyLocalToWorld(i, d.shrineLocal.x, d.shrineLocal.z) : { x: 0, y: 0, z: 0 }; }
  return {
    scene, sun, hemi, env, groundTex, canopyTex,
    treePos, plaza, altar, bridge, lowerY, PLAZA_H, TREE_H,
    groundHeight, radiusAt, clampToIsland, resolveObstacles, distToRiver,
    obstacles, buildings, fields, blooms, islands, workSpots, spirePositions,
      sites, siteList, siteGroups, siteSpots,
    refreshEra, setBloomActive, setSkyOpen, update,
      skyLocalToWorld, skySurfaceAt, skyClampToIsland, skyIsleIndexAt, skyPadWorld, skyShrineWorld,
    get skyBlend() { return skyBlend; },
    islandWorldPositions() { return islands.map((g) => ({ x: g.position.x, y: g.position.y, z: g.position.z, r: g.userData.def.r })); },
  };
}
