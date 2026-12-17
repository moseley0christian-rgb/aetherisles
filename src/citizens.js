import * as THREE from 'three';
import { mulberry32 } from '../sim/rng.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const col = (hex) => new THREE.Color(hex);

const NAMES = [
  'Neyra', 'Teylan', 'Kiri', 'Aon', 'Maren', 'Solen', 'Iyra', 'Varek', 'Nala', 'Orin', 'Saph', 'Ryn',
  'Eloa', 'Tavi', 'Zeya', 'Kael', 'Nyra', 'Vey', 'Liora', 'Tam', 'Sira', 'Oren', 'Phaedra', 'Miko',
  'Yara', 'Dax', 'Elowen', 'Fenn', 'Galia', 'Hako', 'Irisa', 'Jaro', 'Kena', 'Lumo', 'Mira', 'Nox',
  'Ovia', 'Pell', 'Quen', 'Rhea', 'Sora', 'Talin', 'Ura', 'Vesper', 'Wren', 'Xio', 'Yven', 'Zira',
  'Aelith', 'Bram', 'Cael', 'Deya', 'Eir', 'Fio', 'Gwyn', 'Hale', 'Ivo', 'Juna', 'Kestrel', 'Lyra',
  'Mael', 'Nim', 'Orla', 'Pax', 'Quill', 'Rune', 'Sable', 'Thorne', 'Ulla', 'Vale', 'Wyn', 'Xan',
  'Ysolde', 'Zephyr', 'Adan', 'Briar', 'Cyra', 'Dorian', 'Esen', 'Faelan', 'Gia', 'Hesper', 'Ilio', 'Jade',
  'Kaelen', 'Lark', 'Miro', 'Nessa', 'Oriel', 'Perrin', 'Rina', 'Soren', 'Talia', 'Ulric', 'Vanya', 'Willa',
];

const ROLE_SETS = [
  ['Forager', 'Forager', 'Hunter', 'Woodcutter', 'Herbalist', 'Healer', 'Storyteller', 'Mystic'],
  ['Farmer', 'Forager', 'Fisher', 'Woodcutter', 'Builder', 'Herder', 'Potter', 'Weaver', 'Healer', 'Storyteller'],
  ['Farmer', 'Builder', 'Fisher', 'Miner', 'Smith', 'Priest', 'Weaver', 'Trader', 'Mason', 'Scholar', 'Skywatcher'],
  ['Farmer', 'Miner', 'Smith', 'Builder', 'Mason', 'Soldier', 'Trader', 'Scribe', 'Fisher', 'Carpenter', 'Navigator'],
  ['Farmer', 'Mason', 'Architect', 'Scholar', 'Priest', 'Artisan', 'Sailor', 'Healer', 'Storyteller', 'Engineer', 'Dockhand'],
  ['Farmer', 'Smith', 'Soldier', 'Mason', 'Carpenter', 'Priest', 'Trader', 'Baker', 'Weaver', 'Scholar', 'Herder'],
  ['Scholar', 'Painter', 'Architect', 'Navigator', 'Merchant', 'Engineer', 'Astronomer', 'Artisan', 'Trader', 'Sailor', 'Baker', 'Herbalist'],
  ['Engineer', 'Smith', 'Miner', 'Artisan', 'Porter', 'Merchant', 'Navigator', 'Scholar', 'Soldier', 'Builder', 'Liftwright', 'Scientist'],
  ['Skyrider', 'Liftwright', 'Starwright', 'Skyfarmer', 'Engineer', 'Artisan', 'Navigator', 'Scholar', 'Builder', 'Soldier', 'Porter', 'Merchant'],
  ['Scientist', 'Engineer', 'Skyfarmer', 'Skyrider', 'Scholar', 'Artisan', 'Architect', 'Navigator', 'Healer', 'Painter', 'Astronomer', 'Merchant'],
  ['Starwright', 'Skyrider', 'Engineer', 'Scientist', 'Architect', 'Artisan', 'Scholar', 'Skyfarmer', 'Liftwright', 'Healer', 'Mystic', 'Painter'],
];

const ROLE_INFO = {
  Forager: { spot: 'forest', go: 'Wandering into the green', at: 'Gathering spirit blooms', tint: '#5cc46a' },
  Hunter: { spot: 'forest', go: 'Tracking game through the ferns', at: 'Hunting at the forest edge', tint: '#8a7a4a' },
  Woodcutter: { spot: 'forest', go: 'Seeking fallen boughs', at: 'Gathering skywood', tint: '#9a6a3a' },
  Herbalist: { spot: 'forest', go: 'Searching the undergrowth for herbs', at: 'Sorting leaves and roots', tint: '#4fb37f' },
  Farmer: { spot: 'fields', go: 'Heading to the terraces', at: 'Tending the crops', tint: '#c9b24a' },
  Herder: { spot: 'fields', go: 'Walking the grazing meadows', at: 'Tending the herds', tint: '#a6a25c' },
  Fisher: { spot: 'water', go: 'Walking down to the river', at: 'Fishing the Riverwake', tint: '#3f8fc4' },
  Builder: { spot: 'build', go: 'Carrying timber to a new home', at: 'Shaping a dwelling', tint: '#c28a54' },
  Mason: { spot: 'build', go: 'Hauling cut stone across the isle', at: 'Laying stone walls', tint: '#9aa3a8' },
  Carpenter: { spot: 'build', go: 'Shouldering planks and tools', at: 'Framing beams and roofs', tint: '#b07a48' },
  Architect: { spot: 'build', go: 'Surveying the next district', at: 'Drawing plans in the dust', tint: '#d0a24e' },
  Priest: { spot: 'altar', go: 'Walking to the World Tree', at: 'Listening to the leaves', tint: '#e0d28a' },
  Healer: { spot: 'altar', go: 'Following the lantern path', at: 'Tending the weary', tint: '#7fe0b0' },
  Mystic: { spot: 'altar', go: 'Drawn to the altar glow', at: 'Reading signs in the roots', tint: '#b08ae0' },
  Weaver: { spot: 'plaza', go: 'Walking to the plaza', at: 'Weaving leaf-cloth', tint: '#d08ab0' },
  Scribe: { spot: 'plaza', go: 'Carrying scrolls to the plaza', at: 'Recording the deeds of the age', tint: '#a8cfe8' },
  Scholar: { spot: 'plaza', go: 'Carrying scrolls to the plaza', at: 'Studying the old stones', tint: '#8fb8e8' },
  Storyteller: { spot: 'plaza', go: 'Looking for listeners', at: 'Telling tales of the sky', tint: '#d8a8e8' },
  Painter: { spot: 'plaza', go: 'Setting up an easel', at: 'Painting the floating isles', tint: '#ff9ad0' },
  Potter: { spot: 'workshop', go: 'Heading to the kilns', at: 'Shaping clay at the wheel', tint: '#c47a5a' },
  Artisan: { spot: 'workshop', go: 'Heading to the workshop', at: 'Crafting by the forge', tint: '#ffb35a' },
  Smith: { spot: 'workshop', go: 'Carrying ore to the workshop', at: 'Hammering at the anvil', tint: '#ff9a4a' },
  Engineer: { spot: 'workshop', go: 'Hauling gears and plans', at: 'Tinkering with engines', tint: '#ffd06a' },
  Liftwright: { spot: 'mine', go: 'Descending to the crystal seam', at: 'Cutting lift crystals', tint: '#6fe8ff' },
  Miner: { spot: 'mine', go: 'Heading to the Crystal Mine', at: 'Breaking glowing ore', tint: '#7a9aa8' },
  Trader: { spot: 'market', go: 'Walking to the Lantern Market', at: 'Calling out wares', tint: '#ffcf6a' },
  Merchant: { spot: 'market', go: 'Leading a caravan to market', at: 'Counting coin and cloth', tint: '#ffb84a' },
  Baker: { spot: 'market', go: 'Carrying fresh loaves', at: 'Selling warm bread', tint: '#e8c488' },
  Porter: { spot: 'market', go: 'Hauling goods to the stalls', at: 'Stacking baskets and crates', tint: '#c99a6a' },
  Astronomer: { spot: 'lookout', go: 'Climbing to the Stargazer Lookout', at: 'Charting the heavens', tint: '#9fb0ff' },
  Skywatcher: { spot: 'lookout', go: 'Climbing toward the lookout', at: 'Watching the floating isles', tint: '#8fd8ff' },
  Scientist: { spot: 'lookout', go: 'Carrying instruments uphill', at: 'Measuring the sky', tint: '#7ff0d8' },
  Navigator: { spot: 'harbor', go: 'Walking down to the harbor', at: 'Plotting courses by the docks', tint: '#5ab8e8' },
  Sailor: { spot: 'harbor', go: 'Heading to the docked skiff', at: 'Mending sails and ropes', tint: '#4a90c0' },
  Dockhand: { spot: 'harbor', go: 'Hauling cargo to the harbor', at: 'Loading and unloading boats', tint: '#a08a6a' },
  Soldier: { spot: 'rim', go: 'Patrolling the island rim', at: 'Standing watch on the edge', tint: '#c05050' },
  Skyfarmer: { spot: 'skyport', go: 'Walking up to the Skyport', at: 'Tending sky-crops by the pad', tint: '#6fd8b0' },
  Skyrider: { spot: 'skyport', go: 'Climbing toward the Skyport', at: 'Watching the floating isles', tint: '#6fe0ff' },
  Starwright: { spot: 'skyport', go: 'Seeking a clear view of the sky', at: 'Charting the heavens', tint: '#b8a4ff' },
};
const ROLE_TINTS = {};
for (const k of Object.keys(ROLE_INFO)) ROLE_TINTS[k] = col(ROLE_INFO[k].tint);

const LEISURE_GO = ['Wandering to the lantern market', 'Strolling toward the plaza', 'Drifting toward the lantern lights'];
const LEISURE_AT = ['Trading stories beneath the lanterns', 'Sharing news with neighbours', 'Listening to the storytellers'];

const BODY_COLORS = ['#2a93ad', '#3784c7', '#2fb8a4', '#6b74d8', '#2776a2', '#43a7c9', '#7a68cf', '#2f9c95'].map(col);
const SKIN_COLORS = ['#8fe9e2', '#a5dcff', '#b7f3d9', '#c5d7ff', '#7fdfd0', '#d4e8ff'].map(col);
const CLOAK_COLORS = ['#3f8f57', '#c39b4a', '#4f72a8', '#7c5fae', '#3f8f86', '#b4644b', '#6aa35a'].map(col);
const GLOW_COLORS = ['#63f5ff', '#ffe08a', '#ff8fe0', '#9ef5b6', '#b8a4ff'].map(col);

export function createCitizens({ world, scene, seed = 7 }) {
  const rng = mulberry32(seed);
  const CAP = 96;
  const citizens = [];
  let nextId = 1;
  let currentEra = 0;
  let spawnTimer = 4.5;
  let targetPop = 18;
  const dummy = new THREE.Object3D();
  const qYaw = new THREE.Quaternion();
  const qSwing = new THREE.Quaternion();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.02 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.02 });
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const legMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff3c8, toneMapped: false });
  function makeMesh(geo, mat, cap, cast) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = false; m.count = cap;
    scene.add(m); return m;
  }
  const bodyMesh = makeMesh(new THREE.CylinderGeometry(0.17, 0.25, 0.95, 7), bodyMat, CAP, true);
  const headMesh = makeMesh(new THREE.SphereGeometry(1, 10, 8), headMat, CAP, true);
  const cloakMesh = makeMesh(new THREE.ConeGeometry(1, 1, 7, 1, true), cloakMat, CAP, true);
  const legMesh = makeMesh(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 5), legMat, CAP * 2, false);
  const markMesh = makeMesh(new THREE.OctahedronGeometry(1, 0), markMat, CAP, false);
  const eyeMesh = makeMesh(new THREE.SphereGeometry(1, 6, 5), eyeMat, CAP * 2, false);
  [bodyMesh, headMesh, cloakMesh, legMesh, markMesh, eyeMesh].forEach((m) => { m.count = 0; });

  const selMat = new THREE.MeshBasicMaterial({ color: 0xffd681, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const selRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.055, 6, 30), selMat);
  selRing.rotation.x = -Math.PI / 2; selRing.visible = false; selRing.frustumCulled = false; scene.add(selRing);
  const selMarker = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.48, 4), new THREE.MeshBasicMaterial({ color: 0xffd681, toneMapped: false }));
  selMarker.rotation.x = Math.PI; selMarker.visible = false; selMarker.frustumCulled = false; scene.add(selMarker);
  const selLight = new THREE.PointLight(0xffe4ad, 0, 7, 1.8); scene.add(selLight);
  const markerMat = selMarker.material;

  function plaza() { return world.plaza; }
  function randomSpot(near, radius) {
    for (let k = 0; k < 24; k++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * radius;
      const x = near.x + Math.cos(a) * r, z = near.z + Math.sin(a) * r;
      const p0 = world.clampToIsland(x, z, 2.6);
      const p = world.resolveObstacles(p0.x, p0.z, 0.6);
      if (Math.hypot(p.x - plaza().x, p.z - plaza().z) > 9.6 || radius < 7) return p;
    }
    return { x: near.x, z: near.z };
  }
  function pickRole(index, era) { const set = ROLE_SETS[Math.min(era, ROLE_SETS.length - 1)]; return set[index % set.length]; }
  function pickFrom(arr) { return arr[(rng() * arr.length) | 0]; }

  function makeCitizen(opts = {}) {
    const plazaP = world.plaza;
    const near = opts.near || { x: plazaP.x + (rng() - 0.5) * 5, z: plazaP.z + (rng() - 0.5) * 5 };
    let pos = opts.pos;
    if (!pos) {
      for (let k = 0; k < 36; k++) {
        const a = rng() * TAU, r = 1.5 + rng() * (opts.spread || 9);
        const x = near.x + Math.cos(a) * r, z = near.z + Math.sin(a) * r;
        const c0 = world.clampToIsland(x, z, 2.8);
        const p = world.resolveObstacles(c0.x, c0.z, 0.55);
        if (!citizens.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.9) && world.distToRiver(p.x, p.z) > 1.2) { pos = p; break; }
      }
      if (!pos) pos = world.clampToIsland(near.x, near.z, 2.8);
    }
    const idx = citizens.length;
    let name = NAMES[(nextId - 1) % NAMES.length];
    if (citizens.some((c) => c.name === name)) name = NAMES[(nextId + 11) % NAMES.length];
    if (citizens.some((c) => c.name === name)) name = NAMES[(nextId + 29) % NAMES.length];
    const homeA = rng() * TAU, homeR = 12 + rng() * 12;
    const hx = plazaP.x + Math.cos(homeA) * homeR, hz = plazaP.z + Math.sin(homeA) * homeR;
    const hc = world.clampToIsland(hx, hz, 3.2);
    const hr = world.resolveObstacles(hc.x, hc.z, 0.6);
    const c = {
      id: nextId++, name, slot: idx, state: 'ai', role: opts.role || pickRole(idx, currentEra), skyIsle: -1,
      x: pos.x, z: pos.z, y: world.groundHeight(pos.x, pos.z), heading: rng() * TAU, targetHeading: 0,
      phase: rng() * 10, seed: rng() * 10, moving: false, lastX: pos.x, lastZ: pos.z,
      speed: 2.0 + rng() * 1.15, tx: pos.x, tz: pos.z, wait: rng() * 2,
      status: 'New to the world', going: '', at: '', routine: '', social: rng(),
      mood: 64 + rng() * 22, bodyIdx: (idx + ((rng() * 3) | 0)) % BODY_COLORS.length, skinIdx: (idx + ((rng() * 3) | 0)) % SKIN_COLORS.length,
      cloakIdx: (idx + ((rng() * 2) | 0)) % CLOAK_COLORS.length, glowIdx: (idx + ((rng() * 2) | 0)) % GLOW_COLORS.length,
      home: { x: hr.x, z: hr.z }, age: (rng() * 30 + 16) | 0,
    };
    citizens.push(c);
    return c;
  }

  function takeSpot(s) {
    const jx = (rng() - 0.5) * 1.6, jz = (rng() - 0.5) * 1.6;
    const q = world.clampToIsland(s.x + jx, s.z + jz, 3.0);
    return world.resolveObstacles(q.x, q.z, 0.55);
  }
  function pickNearest(pool, c) {
    if (!pool || !pool.length) return null;
    let best = null, bd = 1e9;
    const n = Math.min(pool.length, 3);
    for (let k = 0; k < n; k++) {
      const s = pool[(rng() * pool.length) | 0];
      const d = Math.hypot(s.x - c.x, s.z - c.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  function chooseSpot(role, c) {
    const ws = world.workSpots;
    const info = ROLE_INFO[role] || ROLE_INFO.Forager;
    let pool = ws[info.spot] || ws.plaza;
    if (info.spot === 'fields' && (currentEra < 1 || !ws.fields || ws.fields.length === 0)) pool = ws.forest.length ? ws.forest : ws.plaza;
    if (!pool || !pool.length) pool = ws.plaza;
    if (info.spot === 'build') {
      const open = world.buildings.filter((b) => b.unlockEra <= currentEra);
      if (open.length) {
        let b = open[(c.id * 7) % open.length];
        for (let k = 0; k < 3; k++) {
          const cand = open[(rng() * open.length) | 0];
          if (Math.hypot(cand.x - c.x, cand.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z)) b = cand;
        }
        const q = world.clampToIsland(b.x + Math.sin(b.rot) * 3.6, b.z + Math.cos(b.rot) * 3.6, 3.0);
        return world.resolveObstacles(q.x, q.z, 0.55);
      }
      pool = ws.plaza;
    }
    if (info.spot === 'market' && ws.market && ws.market.length) pool = ws.market;
    const s = pickNearest(pool, c) || pickFrom(pool);
    return takeSpot(s);
  }
  function leisureSpot(c) {
    const ws = world.workSpots;
    const pool = (ws.market && ws.market.length ? ws.market : []).concat(ws.plaza || []);
    const s = pickNearest(pool, c);
    return takeSpot(s || { x: world.plaza.x, z: world.plaza.z });
  }

  function pickTarget(c, phase) {
    if (phase === 'sleep') {
      c.tx = c.home.x; c.tz = c.home.z; c.routine = 'sleep';
      c.going = 'Going home to rest'; c.at = 'Resting under the lanterns'; c.status = c.going; c.wait = 0;
      return;
    }
    if (phase === 'leisure') {
      const p = leisureSpot(c);
      c.tx = p.x; c.tz = p.z; c.routine = 'leisure';
      c.going = pickFrom(LEISURE_GO); c.at = pickFrom(LEISURE_AT); c.status = c.going; c.wait = 0;
      return;
    }
    const role = c.role || 'Forager';
    const info = ROLE_INFO[role] || ROLE_INFO.Forager;
    const p = chooseSpot(role, c);
    c.tx = p.x; c.tz = p.z; c.routine = role;
    c.going = info.go; c.at = info.at; c.status = c.going; c.wait = 0;
  }

  function addCitizen(opts = {}) { return makeCitizen(opts); }

  function init(count) {
    for (let i = 0; i < count; i++) {
      const c = makeCitizen({ near: { x: world.plaza.x, z: world.plaza.z }, spread: i < 9 ? 6.0 : 16.0 });
      c.role = pickRole(i, 0);
      c.wait = rng() * 3.5;
      if (i === 0) { c.x = world.plaza.x + 2.2; c.z = world.plaza.z + 1.4; const p = world.resolveObstacles(c.x, c.z, 0.55); c.x = p.x; c.z = p.z; c.y = world.groundHeight(c.x, c.z); c.lastX = c.x; c.lastZ = c.z; }
    }
    targetPop = Math.min(CAP - 6, 18 + currentEra * 6);
    return citizens;
  }

  function onEra(era) {
    currentEra = era;
    targetPop = Math.min(CAP - 6, 18 + era * 6);
    citizens.forEach((c, i) => {
      if (c.state !== 'ai' || c.skyIsle >= 0) return;
      c.role = pickRole(i, era);
      c.routine = ''; c.wait = rng() * 2;
    });
  }

  function updateAI(c, dt, phase) {
    const wanted = phase === 'sleep' ? 'sleep' : phase === 'leisure' ? 'leisure' : (c.role || 'Forager');
    if (c.routine !== wanted) pickTarget(c, phase);
    const dx = c.tx - c.x, dz = c.tz - c.z, dist = Math.hypot(dx, dz);
    if (dist > 0.42) {
      const sp = c.speed * (phase === 'sleep' ? 0.8 : 1);
      const step = Math.min(dist, sp * dt);
      let nx = c.x + (dx / dist) * step, nz = c.z + (dz / dist) * step;
      const p = world.resolveObstacles(nx, nz, 0.42);
      nx = p.x; nz = p.z;
      const q = world.clampToIsland(nx, nz, 2.4);
      c.x = q.x; c.z = q.z; c.y = world.groundHeight(c.x, c.z);
      c.targetHeading = Math.atan2(dx, dz);
      c.status = c.going;
      c.wait = 0;
    } else {
      c.status = c.at;
      if (c.wait <= 0) c.wait = phase === 'sleep' ? 16 + rng() * 13 : phase === 'leisure' ? 7 + rng() * 8 : 6 + rng() * 7;
      c.wait -= dt;
      if (c.wait <= 0) pickTarget(c, phase);
    }
    let diff = c.targetHeading - c.heading;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    c.heading += diff * Math.min(1, dt * 7);
    c.mood = clamp(c.mood + (66 - c.mood) * 0.015 * dt, 15, 100);
  }

  function update(dt, elapsed, ctx) {
    const tod = ctx.tod;
    const hour = tod * 24;
    const sleeping = hour < 6.0 || hour > 20.8;
    const phase = sleeping ? 'sleep' : (hour >= 17.2 ? 'leisure' : 'work');
    for (const c of citizens) {
      if (c.state === 'ai') updateAI(c, dt, phase);
    }
    spawnTimer -= dt;
    if (ctx.canGrow && citizens.length < targetPop && spawnTimer <= 0) {
      const c = makeCitizen({ near: { x: world.plaza.x + (rng() - 0.5) * 10, z: world.plaza.z + (rng() - 0.5) * 10 }, spread: 12.5 });
      c.role = pickRole(citizens.length, currentEra);
      c.status = 'A new life awakens'; c.routine = '';
      spawnTimer = 5.0 + rng() * 3.5;
      if (ctx.onBirth) ctx.onBirth(c);
    }
    render(dt, elapsed, ctx);
  }

  const tmpCloak = new THREE.Color();
  const tmpLeg = new THREE.Color();
  function render(dt, elapsed, ctx) {
    const n = Math.min(citizens.length, CAP);
    const sel = ctx.selected || null;
    for (let i = 0; i < n; i++) {
      const c = citizens[i];
      const mx = c.x - c.lastX, mz = c.z - c.lastZ;
      const moved = Math.hypot(mx, mz);
      c.moving = moved > 0.002;
      c.phase += moved * 4.2;
      c.lastX = c.x; c.lastZ = c.z;
      if (!c.moving) { c.phase += dt * 0.6; }
      const bob = c.moving ? Math.abs(Math.sin(c.phase)) * 0.05 : Math.sin(elapsed * 1.7 + c.seed) * 0.022;
      const lean = c.moving ? 0.075 : 0;
      const y = c.y, h = c.heading;
      const sinH = Math.sin(h), cosH = Math.cos(h);
      const bodyY = y + 0.96 + bob;
      dummy.position.set(c.x, bodyY, c.z);
      dummy.rotation.set(lean, h, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);
      const idleLook = c.moving ? 0 : Math.sin(elapsed * 0.7 + c.seed * 2) * 0.3;
      const hrot = h + idleLook;
      dummy.position.set(c.x, y + 1.6 + bob * 1.1, c.z);
      dummy.rotation.set(Math.sin(elapsed * 0.9 + c.seed) * 0.04, hrot, 0); dummy.scale.set(0.218, 0.24, 0.218); dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, y + 0.82 + bob, c.z);
      dummy.rotation.set(lean, h, 0); dummy.scale.set(0.36, 0.5, 0.36); dummy.updateMatrix();
      cloakMesh.setMatrixAt(i, dummy.matrix);
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const swing = c.moving ? Math.sin(c.phase + (s === 0 ? 0 : Math.PI)) * 0.62 : 0.06 * side;
        qYaw.setFromAxisAngle(Y_AXIS, h);
        qSwing.setFromAxisAngle(X_AXIS, swing);
        dummy.quaternion.copy(qYaw).multiply(qSwing);
        const lift = c.moving ? Math.max(0, Math.sin(c.phase + (s === 0 ? 0 : Math.PI))) * 0.035 : 0;
        dummy.position.set(c.x + cosH * 0.1 * side, y + 0.34 + lift, c.z - sinH * 0.1 * side);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        legMesh.setMatrixAt(i * 2 + s, dummy.matrix);
      }
      const pulse = 1 + 0.16 * Math.sin(elapsed * 3.4 + c.seed);
      dummy.quaternion.identity();
      dummy.position.set(c.x + sinH * 0.215, y + 1.27 + bob, c.z + cosH * 0.215);
      dummy.rotation.set(0, elapsed * 1.4 + c.seed, 0); dummy.scale.setScalar(0.072 * pulse); dummy.updateMatrix();
      markMesh.setMatrixAt(i, dummy.matrix);
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const lx = 0.08 * side, lz = 0.196, ly = 0.64;
        dummy.position.set(c.x + cosH * lx + sinH * lz, y + 0.98 + ly + bob * 1.1, c.z - sinH * lx + cosH * lz);
        dummy.rotation.set(0, hrot, 0); dummy.scale.setScalar(0.034); dummy.updateMatrix();
        eyeMesh.setMatrixAt(i * 2 + s, dummy.matrix);
      }
      const bc = BODY_COLORS[c.bodyIdx], hc = SKIN_COLORS[c.skinIdx], cc = CLOAK_COLORS[c.cloakIdx], gc = GLOW_COLORS[c.glowIdx];
      const tint = ROLE_TINTS[c.role];
      tmpCloak.copy(cc);
      if (tint) tmpCloak.lerp(tint, 0.6);
      bodyMesh.setColorAt(i, bc); headMesh.setColorAt(i, hc); cloakMesh.setColorAt(i, tmpCloak); markMesh.setColorAt(i, gc);
      legMesh.setColorAt(i * 2, tmpLeg.copy(bc).multiplyScalar(0.5)); legMesh.setColorAt(i * 2 + 1, tmpLeg.copy(bc).multiplyScalar(0.5));
    }
    bodyMesh.count = headMesh.count = cloakMesh.count = markMesh.count = n;
    legMesh.count = eyeMesh.count = n * 2;
    for (const m of [bodyMesh, headMesh, cloakMesh, legMesh, markMesh, eyeMesh]) {
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (sel && citizens.includes(sel)) {
      const mine = sel.state === 'player';
      const color = mine ? 0x8fffe0 : 0xffd681;
      selMat.color.setHex(color); markerMat.color.setHex(color);
      selRing.visible = selMarker.visible = true;
      selRing.position.set(sel.x, sel.y + 0.16, sel.z);
      const pulse = 1 + 0.08 * Math.sin(elapsed * 4.2);
      selRing.scale.setScalar(mine ? 1.15 * pulse : pulse);
      selMarker.position.set(sel.x, sel.y + 2.45 + Math.sin(elapsed * 2.6) * 0.09, sel.z);
      selMarker.rotation.y = elapsed * 1.8;
      selLight.position.set(sel.x, sel.y + 1.8, sel.z);
      selLight.color.setHex(color); selLight.intensity = 5.5 + Math.sin(elapsed * 3.1) * 1.2;
    } else {
      selRing.visible = selMarker.visible = false; selLight.intensity = 0;
    }
  }

  function sendHomeFromSky(c) {
    const p = world.plaza, q = world.resolveObstacles(p.x + 2.2, p.z + 1.8, 0.55);
    c.skyIsle = -1;
    c.x = q.x; c.z = q.z; c.y = world.groundHeight(c.x, c.z); c.lastX = c.x; c.lastZ = c.z;
    c.tx = c.x; c.tz = c.z; c.moving = false;
  }
  function setPlayer(c, on) {
    if (!c) return;
    c.state = on ? 'player' : 'ai';
    if (on) {
      c.skyIsle = -1;
      c.y = world.groundHeight(c.x, c.z);
    } else {
      if (c.skyIsle >= 0) sendHomeFromSky(c);
      c.routine = ''; c.wait = 0; c.tx = c.x; c.tz = c.z;
    }
  }
  function movePlayer(c, dirX, dirZ, dt, speed = 8.4) {
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.01 || !c) return false;
    dirX /= len; dirZ /= len;
    let nx = c.x + dirX * speed * dt, nz = c.z + dirZ * speed * dt;
    if (c.skyIsle >= 0) {
      const q = world.skyClampToIsland(c.skyIsle, nx, nz, 1.8);
      c.x = q.x; c.z = q.z; c.y = world.skySurfaceAt(c.skyIsle, c.x, c.z);
    } else {
      const p = world.resolveObstacles(nx, nz, 0.42);
      const q = world.clampToIsland(p.x, p.z, 2.2);
      c.x = q.x; c.z = q.z; c.y = world.groundHeight(c.x, c.z);
    }
    c.lastX = c.x; c.lastZ = c.z;
    c.heading = Math.atan2(dirX, dirZ); c.targetHeading = c.heading;
    return true;
  }
  function applyArea(x, z, radius, opts = {}) {
    let count = 0;
    for (const c of citizens) {
      if (c.skyIsle >= 0) continue;
      if (Math.hypot(c.x - x, c.z - z) <= radius) {
        if (opts.mood) c.mood = clamp(c.mood + opts.mood, 5, 100);
        count++;
      }
    }
    return count;
  }
  function strikeAt(x, z, radius) {
    const killed = [];
    for (let i = citizens.length - 1; i >= 0; i--) {
      const c = citizens[i];
      if (c.skyIsle >= 0) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d <= radius) { killed.push(c); citizens.splice(i, 1); }
      else if (d <= radius * 2.6 && c.state !== 'player') c.mood = clamp(c.mood - 28, 5, 100);
    }
    return killed;
  }
  function talk(c) {
    let best = null, bd = 3.6;
    for (const o of citizens) {
      if (o === c || o.skyIsle !== c.skyIsle) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) return null;
    best.mood = clamp(best.mood + 15, 5, 100); c.mood = clamp(c.mood + 8, 5, 100);
    return best;
  }
  function nearestBloom(x, z, maxDist = 3.0) {
    let best = -1, bd = maxDist;
    world.blooms.forEach((b, i) => {
      if (!b.active) return;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  init(18);
  return {
    list: citizens, colors: { BODY_COLORS, SKIN_COLORS, CLOAK_COLORS, GLOW_COLORS }, maxima: CAP,
    addCitizen, init, onEra, update, setPlayer, movePlayer, applyArea, strikeAt, talk, nearestBloom,
    get era() { return currentEra; },
    get targetPop() { return targetPop; },
    refreshColors() { for (const m of [bodyMesh, headMesh, cloakMesh, legMesh, markMesh]) if (m.instanceColor) m.instanceColor.needsUpdate = true; },
  };
}
