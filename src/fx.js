import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const col = (hex) => new THREE.Color(hex);

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(48, 48, 1, 48, 48, 48);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 96, 96);
  const t = new THREE.CanvasTexture(c); return t;
}

export function createFX({ scene, camera, world, phone = false, particleScale = 1 }) {
  const glow = glowTexture();
  const PAL = {
    gold: ['#ffe2a1', '#ffd070', '#fff2cc', '#ffbf5a'].map(col),
    cyan: ['#aefcff', '#63edff', '#d6ffff', '#4ec9ff'].map(col),
    harvest: ['#c8ff9a', '#ffe08a', '#8ff0a4', '#fff0b8', '#6fe0b0'].map(col),
    meteor: ['#ffd08a', '#ff8a3d', '#ff5a2a', '#ffe7b5', '#ffb057'].map(col),
    pickup: ['#9cf8ff', '#ffe6a6', '#c79aff', '#7fffe0'].map(col),
    sky: ['#9af4ff', '#ffd98f', '#c9a8ff', '#fff2d0'].map(col),
    bolt: ['#f4fbff', '#9ad8ff', '#fff1c2', '#d7f6ff'].map(col),
    life: ['#d8ffb0', '#fff3bf', '#9dffd8', '#ffd0ef'].map(col),
    dust: ['#f0e2c8', '#cbb892', '#8d7358', '#fff6e4'].map(col),
    blight: ['#6d5a86', '#2a2036', '#b9a4d4', '#1b1424'].map(col),
  };
  // ---------------------------------------------------------------- particle pool
  const CAP = Math.round((phone ? 620 : 900) * Math.max(0.4, particleScale));
  const pos = new Float32Array(CAP * 3), colr = new Float32Array(CAP * 3);
  for (let i = 0; i < CAP; i++) pos[i * 3 + 1] = -999;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const pMat = new THREE.PointsMaterial({ size: phone ? 0.6 : 0.66, map: glow, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false; points.renderOrder = 6;
  scene.add(points);
  const pPool = [];
  for (let i = 0; i < CAP; i++) pPool.push({ life: 0, max: 1, fade: 0.5, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, b: 0, grav: 0, drag: 0.985 });
  let pIdx = 0;
  function emit(x, y, z, vx, vy, vz, color, life, opts = {}) {
    const p = pPool[pIdx]; pIdx = (pIdx + 1) % CAP;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.r = color.r; p.g = color.g; p.b = color.b;
    p.life = p.max = life; p.fade = opts.fade ?? life * 0.7;
    p.grav = opts.gravity ?? 0; p.drag = opts.drag ?? 0.985;
  }
  function burst(x, y, z, palette, count, opts = {}) {
    const sp = opts.speed ?? 4.5, up = opts.up ?? 2.5, life = opts.life ?? 1.4, grav = opts.gravity ?? 3.2, spread = opts.spread ?? 0.4;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, e = Math.random() * Math.PI - Math.PI / 2, s = sp * (0.25 + Math.random() * 0.85);
      const c = palette[(Math.random() * palette.length) | 0];
      emit(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.2) * spread, z + (Math.random() - 0.5) * spread,
        Math.cos(a) * Math.cos(e) * s, Math.abs(Math.sin(e)) * s * 0.7 + up * (0.4 + Math.random() * 0.9), Math.sin(a) * Math.cos(e) * s,
        c, life * (0.6 + Math.random() * 0.7), { gravity: grav, drag: opts.drag ?? 0.975, fade: opts.fade });
    }
  }
  // ---------------------------------------------------------------- expanding rings
  const ringPool = [];
  const ringGeo = new THREE.RingGeometry(0.9, 1.0, 56);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.frustumCulled = false; m.renderOrder = 5;
    scene.add(m); ringPool.push({ mesh: m, active: false, life: 0, max: 1, r0: 1, r1: 8, delay: 0, color: new THREE.Color(1, 1, 1) });
  }
  let ringIdx = 0;
  function addRing(x, y, z, r0, r1, colorHex, life = 0.85, delay = 0) {
    const r = ringPool[ringIdx]; ringIdx = (ringIdx + 1) % ringPool.length;
    r.active = true; r.life = life + delay; r.max = life; r.delay = delay; r.r0 = r0; r.r1 = r1;
    r.color.setHex(colorHex); r.mesh.material.color.copy(r.color);
    r.mesh.position.set(x, y, z); r.mesh.visible = delay <= 0; r.mesh.scale.setScalar(r0); r.mesh.material.opacity = 0;
  }
  // ---------------------------------------------------------------- light pillars
  const pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  const pillarMatBase = {
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      void main(){
        float streak = 0.62 + 0.38 * pow(0.5 + 0.5 * sin(vUv.x * 6.2831 * 9.0 + uTime * 2.4), 2.0);
        float vfade = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float inner = 0.55 + 0.45 * sin(vUv.x * 6.2831 * 3.0 - uTime * 1.3);
        gl_FragColor = vec4(uColor * (0.8 + inner * 0.4), uOpacity * vfade * streak);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const pillarPool = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      uniforms: Object.assign({ uColor: { value: new THREE.Color('#ffd98a') }, uOpacity: { value: 0 }, uTime: { value: 0 } }, {}),
      vertexShader: pillarMatBase.vertexShader, fragmentShader: pillarMatBase.fragmentShader,
    });
    const m = new THREE.Mesh(pillarGeo, mat); m.visible = false; m.frustumCulled = false; m.renderOrder = 4;
    scene.add(m); pillarPool.push({ mesh: m, active: false, life: 0, max: 1.7, radius: 3.2, height: 26 });
  }
  let pillarIdx = 0;
    function addPillar(x, z, colorHex, groundY) {
    const p = pillarPool[pillarIdx]; pillarIdx = (pillarIdx + 1) % pillarPool.length;
      const y = typeof groundY === 'number' ? groundY : world.groundHeight(x, z);
    p.active = true; p.life = p.max; p.radius = 3.4; p.height = 27;
    p.mesh.material.uniforms.uColor.value.setHex(colorHex);
    p.mesh.position.set(x, y + p.height / 2 - 0.2, z); p.mesh.scale.set(p.radius, p.height, p.radius); p.mesh.visible = true;
  }
  // ---------------------------------------------------------------- scorch decals
  const scorchPool = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0x1b1310, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.frustumCulled = false; scene.add(m);
    scorchPool.push({ mesh: m, active: false, life: 0, max: 42, scale: 6.5 });
  }
  let scorchIdx = 0;
  function addScorch(x, z, scale) {
    const s = scorchPool[scorchIdx]; scorchIdx = (scorchIdx + 1) % scorchPool.length;
    s.active = true; s.life = s.max; s.scale = scale;
    s.mesh.position.set(x, world.groundHeight(x, z) + 0.22, z);
    s.mesh.rotation.z = Math.random() * TAU; s.mesh.scale.setScalar(scale); s.mesh.visible = true; s.mesh.material.opacity = 0.6;
  }
  // ---------------------------------------------------------------- meteors
  const meteorPool = [];
  const meteorGeo = new THREE.IcosahedronGeometry(0.95, 1);
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const rock = new THREE.Mesh(meteorGeo, new THREE.MeshStandardMaterial({ color: 0xffc27a, emissive: 0xff5a22, emissiveIntensity: 4.2, roughness: 0.45, metalness: 0.1 }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff8a3d, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }));
    halo.scale.set(7.5, 7.5, 1);
    const light = new THREE.PointLight(0xff8a4a, 55, 30, 1.9);
    g.add(rock, halo, light); g.visible = false; g.frustumCulled = false; scene.add(g);
    meteorPool.push({ group: g, rock, halo, light, active: false, t: 0, dur: 0.58, sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, onImpact: null, emitAcc: 0 });
  }
  let meteorSlot = 0;
  function spawnMeteor(x, z, onImpact) {
    const m = meteorPool[meteorSlot]; meteorSlot = (meteorSlot + 1) % meteorPool.length;
    const ty = world.groundHeight(x, z) + 0.5;
    m.active = true; m.t = 0; m.tx = x; m.ty = ty; m.tz = z; m.onImpact = onImpact; m.emitAcc = 0;
    m.sx = x - 20; m.sy = ty + 58; m.sz = z - 15;
    m.group.position.set(m.sx, m.sy, m.sz); m.group.visible = true;
  }
  function impact(x, z, radius, onImpact) {
    const y = world.groundHeight(x, z);
    burst(x, y + 1.0, z, PAL.meteor, phone ? 44 : 64, { speed: 9.5, up: 5.5, life: 1.7, gravity: 7.5, spread: 1.2, drag: 0.965 });
    burst(x, y + 0.6, z, PAL.cyan, 18, { speed: 5.0, up: 2.4, life: 1.2, gravity: 2.0, spread: 1.0 });
    addRing(x, y + 0.45, z, 1.0, radius * 1.7, 0xffa64d, 0.8);
    addRing(x, y + 0.5, z, 0.8, radius * 1.25, 0x8ff4ff, 1.0, 0.08);
    addScorch(x, z, radius * 1.1);
    shake = 0.95;
    if (onImpact) onImpact(x, z, radius);
  }
  // ---------------------------------------------------------------- rain
    const RAIN_N = phone ? 360 : 560;
  const rainPos = new Float32Array(RAIN_N * 3), rainDrops = [];
    for (let i = 0; i < RAIN_N; i++) { rainDrops.push({ lx: (Math.random() - 0.5) * 86, lz: (Math.random() - 0.5) * 86, y: Math.random() * 32, sp: 22 + Math.random() * 14 }); rainPos[i * 3 + 1] = -999; }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.PointsMaterial({ size: 0.22, map: glow, color: 0xbfeaff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const rainPts = new THREE.Points(rainGeo, rainMat); rainPts.frustumCulled = false; rainPts.visible = false; rainPts.renderOrder = 5;
  scene.add(rainPts);
  let rainTime = 0, rainMax = 1;
  // ---------------------------------------------------------------- ambient fireflies / spores
    const AMB_N = phone ? 150 : 230;
  const ambBase = [], ambPos = new Float32Array(AMB_N * 3), ambCol = new Float32Array(AMB_N * 3);
  const fireflyTints = [col('#ffe0a0'), col('#7de8c4'), col('#f0c56a'), col('#b7f0d4')];
  const sporeTints = [col('#5ecfc4'), col('#3dcaa0'), col('#d8ffe8'), col('#e8c56a')];
  for (let i = 0; i < AMB_N; i++) {
      const a = Math.random() * TAU, r = 6 + Math.sqrt(Math.random()) * 88;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const spore = i % 3 === 0;
    const y = world.groundHeight(x, z) + (spore ? 3.2 + Math.random() * 7.5 : 0.7 + Math.random() * 2.4);
    const tint = spore ? sporeTints : fireflyTints;
    ambBase.push({ x, y, z, ph: Math.random() * TAU, sp: 0.35 + Math.random() * 0.8, amp: spore ? 1.4 + Math.random() * 2.2 : 0.55 + Math.random() * 1.3, c: tint[(Math.random() * tint.length) | 0] });
    ambPos[i * 3] = x; ambPos[i * 3 + 1] = y; ambPos[i * 3 + 2] = z;
  }
  const ambGeo = new THREE.BufferGeometry();
  ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
  ambGeo.setAttribute('color', new THREE.BufferAttribute(ambCol, 3));
  const ambMat = new THREE.PointsMaterial({ size: phone ? 0.34 : 0.4, map: glow, vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const ambPts = new THREE.Points(ambGeo, ambMat); ambPts.frustumCulled = false; ambPts.renderOrder = 4;
  scene.add(ambPts);
  // ---------------------------------------------------------------- state
  const counts = { bless: 0, harvest: 0, meteor: 0, rain: 0, pickup: 0 };
  let shake = 0;
  let shakeVec = { x: 0, y: 0, z: 0 };
  const tmpColor = new THREE.Color();
  function update(dt, elapsed, env) {
    // particles
    for (let i = 0; i < CAP; i++) {
      const p = pPool[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= p.grav * dt;
        const d = Math.pow(p.drag, dt * 60);
        p.vx *= d; p.vy *= d; p.vz *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.life > 0) {
          const f = clamp(p.life / p.fade, 0, 1);
          pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
          colr[i * 3] = p.r * f; colr[i * 3 + 1] = p.g * f; colr[i * 3 + 2] = p.b * f;
        } else {
          pos[i * 3 + 1] = -999; colr[i * 3] = colr[i * 3 + 1] = colr[i * 3 + 2] = 0;
        }
      }
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
    // rings
    for (const r of ringPool) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
      if (r.life > r.max) { r.mesh.visible = false; continue; }
      r.mesh.visible = true;
      const t = 1 - r.life / r.max;
      const e = 1 - Math.pow(1 - t, 2.4);
      r.mesh.scale.setScalar(lerp(r.r0, r.r1, e));
      r.mesh.material.opacity = Math.pow(1 - t, 1.6) * 0.85;
    }
    // pillars
    for (const p of pillarPool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; }
      const t = 1 - p.life / p.max;
      const u = p.mesh.material.uniforms;
      u.uTime.value = elapsed;
      u.uOpacity.value = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * Math.pow(1 - t, 1.3) * 0.62;
      const rad = p.radius * (0.72 + 0.5 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5));
      p.mesh.scale.set(rad, p.height, rad);
    }
    // scorches
    for (const s of scorchPool) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
      const fadeT = clamp(s.life / 9, 0, 1);
      s.mesh.material.opacity = 0.58 * Math.min(1, (s.max - s.life) / 0.4) * fadeT;
    }
    // meteors
    for (const m of meteorPool) {
      if (!m.active) continue;
      if (!m.driven) m.t += dt;
      const u = clamp(m.t / m.dur, 0, 1);
      const e = u * u;
      const x = lerp(m.sx, m.tx, e), y = lerp(m.sy, m.ty, e), z = lerp(m.sz, m.tz, e);
      m.group.position.set(x, y, z);
      m.rock.rotation.set(elapsed * 5, elapsed * 3.7, elapsed * 2.1);
      m.halo.material.opacity = 0.75 + 0.25 * Math.sin(elapsed * 24);
      m.emitAcc += dt;
      while (m.emitAcc > 0.018) {
        m.emitAcc -= 0.018;
        const c = PAL.meteor[(Math.random() * PAL.meteor.length) | 0];
        emit(x + (Math.random() - 0.5) * 1.4, y + (Math.random() - 0.5) * 1.4, z + (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 2.2, 1.0 + Math.random() * 1.8, (Math.random() - 0.5) * 2.2, c, 0.55 + Math.random() * 0.55, { gravity: 0.5, drag: 0.97 });
      }
      if (u >= 1) {
        m.active = false; m.group.visible = false;
        if (!m.driven) impact(m.tx, m.tz, 6.5, m.onImpact);
        m.onImpact = null;
        m.driven = false;
      }
    }
    // rain
    const focus = env.focus || { x: 0, z: 0 };
    const drivenRain = typeof env.rainTime === 'number';
    if (drivenRain) {
      if (env.rainTime > rainMax) rainMax = env.rainTime;
      rainTime = env.rainTime;
    }
    if (rainTime > 0) {
      if (!drivenRain) rainTime -= dt;
      rainPts.visible = true;
      rainMat.opacity = Math.min(1, rainTime / 1.4) * Math.min(1, (rainMax - rainTime) / 0.6 + 0.15) * 0.72;
      for (let i = 0; i < RAIN_N; i++) {
        const d = rainDrops[i];
        d.y -= d.sp * dt; d.lx += 3.2 * dt;
          if (d.y < -1) { d.y = 30 + Math.random() * 6; d.lx = (Math.random() - 0.5) * 88; d.lz = (Math.random() - 0.5) * 88; }
          if (d.lx > 44) d.lx -= 88;
        rainPos[i * 3] = focus.x + d.lx; rainPos[i * 3 + 1] = d.y; rainPos[i * 3 + 2] = focus.z + d.lz;
      }
      rainGeo.attributes.position.needsUpdate = true;
    } else if (rainPts.visible) {
      rainPts.visible = false; rainMat.opacity = 0;
    }
    // ambient spores / fireflies
    const ambStrength = 0.012 + (env.night ?? 0) * 0.9 + (env.golden ?? 0) * 0.28;
    for (let i = 0; i < AMB_N; i++) {
      const b = ambBase[i];
      const px = b.x + Math.sin(elapsed * 0.34 * b.sp + b.ph) * b.amp + Math.sin(elapsed * 0.11 + i) * 1.2;
      const py = b.y + Math.sin(elapsed * 0.72 * b.sp + b.ph * 2.0) * 0.65;
      const pz = b.z + Math.cos(elapsed * 0.29 * b.sp + b.ph * 1.3) * b.amp;
      ambPos[i * 3] = px; ambPos[i * 3 + 1] = py; ambPos[i * 3 + 2] = pz;
      const tw = 0.55 + 0.45 * Math.sin(elapsed * 2.1 * b.sp + b.ph * 3.0);
      const k = ambStrength * tw;
      ambCol[i * 3] = b.c.r * k; ambCol[i * 3 + 1] = b.c.g * k; ambCol[i * 3 + 2] = b.c.b * k;
    }
    ambGeo.attributes.position.needsUpdate = true; ambGeo.attributes.color.needsUpdate = true;
    if (env.quakeShake > 0.04) shake = Math.max(shake, env.quakeShake);
    // camera shake decay
    if (shake > 0.002) {
      shake *= Math.exp(-dt * 3.6);
      const s = shake * 0.55;
      shakeVec.x = (Math.random() - 0.5) * 2 * s; shakeVec.y = (Math.random() - 0.5) * 2 * s; shakeVec.z = (Math.random() - 0.5) * 2 * s;
    } else { shake = 0; shakeVec.x = shakeVec.y = shakeVec.z = 0; }
  }
  // ---------------------------------------------------------------- casts
  function bless(x, z) {
    counts.bless++;
    const y = world.groundHeight(x, z);
    addPillar(x, z, 0xffd98a);
    addRing(x, y + 0.35, z, 1.2, 12.5, 0xffd98a, 0.95);
    addRing(x, y + 0.42, z, 0.8, 8.0, 0x8ff3ff, 1.15, 0.1);
    const n = phone ? 36 : 56;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 8.5;
      const pal = Math.random() < 0.55 ? PAL.gold : PAL.cyan;
      emit(x + Math.cos(a) * r, y + 0.4 + Math.random() * 1.2, z + Math.sin(a) * r,
        Math.cos(a) * 0.6, 2.6 + Math.random() * 4.2, Math.sin(a) * 0.6, pal[(Math.random() * pal.length) | 0], 1.4 + Math.random() * 1.1, { gravity: -0.5, drag: 0.99 });
    }
  }
  function harvest(x, z) {
    counts.harvest++;
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.32, z, 1.0, 9.5, 0xb9ff8a, 0.9);
    addRing(x, y + 0.38, z, 0.7, 6.5, 0xffe08a, 1.05, 0.08);
    burst(x, y + 1.0, z, PAL.harvest, phone ? 36 : 54, { speed: 5.6, up: 4.2, life: 1.7, gravity: 2.6, spread: 4.0, drag: 0.97 });
  }
  function meteor(x, z, onImpact) {
    counts.meteor++;
    spawnMeteor(x, z, onImpact);
  }
  function rain(duration = 14) {
    counts.rain++;
    rainTime = Math.max(rainTime, duration); rainMax = Math.max(rainMax, rainTime);
  }
  function lightning(x, z, radius = 8) {
    const y = world.groundHeight(x, z);
    addPillar(x, z, 0xe7f6ff);
    addRing(x, y + 0.4, z, 0.35, Math.max(2.4, radius), 0xf7fbff, 0.48);
    addRing(x, y + 0.55, z, 0.15, 1.5, 0xb7e6ff, 0.62, 0.04);
    burst(x, y + 8, z, PAL.bolt, phone ? 22 : 34, { speed: 2.2, up: -1.4, life: 0.45, gravity: 8, spread: 0.35, drag: 0.94 });
    burst(x, y + 0.6, z, PAL.bolt, phone ? 16 : 24, { speed: 6.4, up: 2.2, life: 0.7, gravity: 1.4, spread: 0.5, drag: 0.96 });
    shake = Math.max(shake, 0.78);
  }
  function inspire(x, z, radius = 16) {
    const y = world.groundHeight(x, z);
    addPillar(x, z, 0xffe3a8);
    addRing(x, y + 0.35, z, 1.1, Math.max(4, radius), 0xffd98a, 1.05);
    addRing(x, y + 0.46, z, 0.6, Math.max(3, radius * 0.62), 0xfff6d2, 1.2, 0.08);
    burst(x, y + 0.8, z, PAL.gold, phone ? 28 : 44, { speed: 3.4, up: 4.6, life: 1.6, gravity: -0.35, spread: 1.4, drag: 0.99 });
  }
  function newLife(x, z, radius = 6) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.32, z, 0.5, Math.max(2.4, radius), 0xc8ffb0, 0.95);
    addRing(x, y + 0.4, z, 0.3, Math.max(1.6, radius * 0.55), 0xffd0ef, 1.1, 0.06);
    burst(x, y + 0.7, z, PAL.life, phone ? 26 : 40, { speed: 3.2, up: 4.4, life: 1.5, gravity: -0.2, spread: 1.1, drag: 0.99 });
  }
  function quake(x, z, radius = 18) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.28, z, 1.4, Math.max(4, radius), 0xe6d3b0, 0.8);
    addRing(x, y + 0.34, z, 0.8, Math.max(3, radius * 0.62), 0xffb07a, 1.05, 0.1);
    burst(x, y + 0.35, z, PAL.dust, phone ? 22 : 36, { speed: 5.6, up: 1.5, life: 1.15, gravity: 3.8, spread: Math.max(1.2, radius * 0.15), drag: 0.97 });
    shake = Math.max(shake, 1.15);
  }
  function shiftSky(x, z) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 6, z, 2, 28, 0x9ad8ff, 1.15);
    addRing(x, y + 10, z, 1, 18, 0xfff1c2, 1.3, 0.08);
    burst(x, y + 4, z, PAL.sky, phone ? 18 : 28, { speed: 2.4, up: 3.2, life: 1.4, gravity: -0.4, spread: 2.2, drag: 0.99 });
  }
  function calm(x, z, radius = 22) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.4, z, 1.5, Math.max(6, radius), 0xb7fff0, 1.25);
    addRing(x, y + 0.7, z, 0.8, Math.max(4, radius * 0.7), 0xfff3c4, 1.4, 0.12);
    burst(x, y + 1.2, z, PAL.sky, phone ? 16 : 26, { speed: 1.6, up: 1.8, life: 1.8, gravity: -0.15, spread: 2.4, drag: 0.995 });
  }
  function magnet(x, z, radius = 11) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.3, z, Math.max(1.2, radius * 0.35), Math.max(2.4, radius), 0x8fdfff, 0.7);
    addRing(x, y + 0.45, z, 0.4, Math.max(1.4, radius * 0.45), 0xfff6d0, 0.85, 0.05);
  }
  function blight(x, z, radius = 14) {
    const y = world.groundHeight(x, z);
    addRing(x, y + 0.25, z, 0.8, Math.max(3, radius), 0x6d5a86, 0.9);
    burst(x, y + 0.5, z, PAL.blight, phone ? 20 : 32, { speed: 2.2, up: 1.1, life: 1.5, gravity: 0.4, spread: Math.max(1, radius * 0.2), drag: 0.99 });
  }
  function pickup(x, y, z) {
    counts.pickup++;
      const baseY = y > 12 ? y - 1.25 : world.groundHeight(x, z);
      addRing(x, baseY + 0.3, z, 0.4, 2.6, 0x8ff4ff, 0.55);
    burst(x, y, z, PAL.pickup, 14, { speed: 2.8, up: 2.8, life: 1.1, gravity: -0.6, spread: 0.2, drag: 0.98 });
  }
  function skyReveal(positions) {
    for (const p of positions) {
        const py = (p.y || 30) - 6;
        addRing(p.x, py, p.z, 2.0, p.r * 1.1 || 14.0, 0x9af4ff, 1.5);
        burst(p.x, py - 4, p.z, PAL.sky, 34, { speed: 3.4, up: 5.0, life: 2.1, gravity: -0.8, spread: 6.0, drag: 0.985 });
    }
  }
    function celebrate(x, y, z, colorHex = 0x8ff4ff) {
      addPillar(x, z, colorHex, y);
      addRing(x, y + 0.35, z, 1.0, 9.5, colorHex, 1.05);
      addRing(x, y + 0.42, z, 0.7, 6.2, 0xffffff, 1.2, 0.1);
      burst(x, y + 1.3, z, PAL.sky, phone ? 30 : 46, { speed: 5.2, up: 4.4, life: 1.8, gravity: 1.8, spread: 1.0, drag: 0.98 });
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 4.2;
        const pal = Math.random() < 0.55 ? PAL.gold : PAL.cyan;
        emit(x + Math.cos(a) * r, y + 0.4 + Math.random() * 1.2, z + Math.sin(a) * r,
          Math.cos(a) * 0.5, 2.4 + Math.random() * 3.8, Math.sin(a) * 0.5, pal[(Math.random() * pal.length) | 0], 1.4 + Math.random() * 1.0, { gravity: -0.5, drag: 0.99 });
      }
    }
  function count(name) { if (counts[name] != null) counts[name]++; }
  function impactVisual(x, z, radius = 6.5) { impact(x, z, radius, null); }
  function presentMeteors(list) {
    for (let i = 0; i < meteorPool.length; i++) {
      const spec = list && list[i];
      const m = meteorPool[i];
      if (!spec) {
        if (m.driven) { m.active = false; m.group.visible = false; m.driven = false; }
        continue;
      }
      const ty = world.groundHeight(spec.x, spec.z) + 0.5;
      if (!m.active || !m.driven) {
        m.active = true; m.driven = true; m.onImpact = null; m.emitAcc = 0;
        m.sx = spec.x - 20; m.sy = ty + 58; m.sz = spec.z - 15;
        m.group.visible = true;
      }
      m.tx = spec.x; m.ty = ty; m.tz = spec.z;
      m.t = Math.max(0, Math.min(1, spec.u)) * m.dur;
    }
  }
  return {
      update, bless, harvest, meteor, rain, lightning, inspire, newLife, quake, shiftSky, calm, magnet, blight,
      pickup, skyReveal, celebrate, burst, addRing, counts, PAL,
      count, impactVisual, presentMeteors,
    getShake() { return shakeVec; },
    get rainTime() { return rainTime; },
    get meteorFlying() { return meteorPool.some((m) => m.active); },
    get activeRings() { return ringPool.filter((r) => r.active).length; },
    get particlesAlive() { let n = 0; for (const p of pPool) if (p.life > 0) n++; return n; },
  };
}
