import * as THREE from 'three';
import { createScene, createInput } from 'aura-kit';
import { createAudio } from 'aura-kit/media.js';
import { createWorld } from './world.js';
import { createCitizens } from './citizens.js';
import { createFX } from './fx.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const AS = window.AuraSlice || (window.AuraSlice = { expose() {}, exposeAction() {}, state: { get: async () => ({ value: null }), set: async () => {}, delete: async () => {} } });

const ERAS = [
    { name: 'Stone', sub: 'Fire, shelter & foraging', need: 5.2 },
    { name: 'Neolithic', sub: 'Farming & the first village', need: 6.4 },
    { name: 'Bronze', sub: 'Metalwork & the sky opens', need: 7.8 },
    { name: 'Iron', sub: 'Roads, coin & larger armies', need: 9.2 },
    { name: 'Classical', sub: 'Philosophy & great wonders', need: 10.6 },
    { name: 'Medieval', sub: 'Castles & cathedral spires', need: 12.0 },
    { name: 'Renaissance', sub: 'Science & navigation', need: 13.6 },
    { name: 'Industrial', sub: 'Steam, steel & smokestacks', need: 15.4 },
    { name: 'Sky Mastery', sub: 'Lift crystals & sky galleons', need: 17.4 },
    { name: 'Modern', sub: 'Electricity & flight', need: 19.6 },
    { name: 'Future', sub: 'Arcologies & living stars', need: 24.0 },
];
  const DAY_LENGTH = 170;
const POWER_LIST = ['bless', 'harvest', 'meteor', 'rain'];
const POWERS = {
    bless: { label: 'Bless', cd: 4.2, hint: 'Blessing armed — tap the world to lift spirits, faith and progress' },
    harvest: { label: 'Harvest', cd: 5.5, hint: 'Harvest armed — tap the fields to fill the granaries' },
    meteor: { label: 'Meteor', cd: 7.0, hint: 'Meteor armed — tap the world to call down a star' },
    rain: { label: 'Rain', cd: 9.0, hint: 'Rain armed — tap the world to send gentle rain' },
};
const touchDevice = (() => { try { return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 520; } catch (e) { return window.innerWidth < 520; } })();

// ---------------------------------------------------------------- scene
const kit = createScene({ container: $('app'), background: '#06171d', camera: 'perspective', controls: 'none', lights: false });
const scene = kit.scene, camera = kit.camera, renderer = kit.renderer;
if (kit.controls) kit.controls.enabled = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touchDevice ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
camera.near = 0.25; camera.far = 950;

const world = createWorld({ scene, renderer, phone: touchDevice });
world.refreshEra(0);
const citizens = createCitizens({ world, scene, seed: 7 });
const fx = createFX({ scene, camera, world, phone: touchDevice });
const input = createInput({
  moveX: { axis: { negative: ['KeyA', 'ArrowLeft'], positive: ['KeyD', 'ArrowRight'], gamepadAxis: 0 } },
  moveY: { axis: { negative: ['KeyS', 'ArrowDown'], positive: ['KeyW', 'ArrowUp'], gamepadAxis: 1 } },
  possess: { keys: ['KeyE'], gamepadButtons: [0], touch: 'Assume' },
  interact: { keys: ['KeyF'], gamepadButtons: [1], touch: 'Gather' },
  cycle: { keys: ['Tab', 'KeyQ'], gamepadButtons: [4], touch: 'Next' },
  bless: { keys: ['Digit1'], touch: 'Bless' },
  harvest: { keys: ['Digit2'], touch: 'Harvest' },
  meteor: { keys: ['Digit3'], touch: 'Meteor' },
  rain: { keys: ['Digit4'], touch: 'Rain' },
}, { focusHint: false });
const canvas = renderer.domElement;
canvas.style.touchAction = 'none';

// ---------------------------------------------------------------- state
let state = 'intro';
let eraIndex = 0, progress = 0.08, faith = 54, food = 68, carried = 0;
let tod = 0.405, day = 1;
let skyOpen = false;
  let skyShrines = [false, false, false, false];
  let skyShrineCount = 0, pilgrimDone = false;
  let eraMilestones = [false, false, false];
  const CARRY_MAX = 12;
let mode = 'god';
let selected = null, possessed = null;
let armedPower = null;
const cooldowns = { bless: 0, harvest: 0, meteor: 0, rain: 0 };
let elapsed = 0, introTime = 0, introLeave = 0;
let lastEvent = 'The world sleeps before its first dawn.';
let meteorCasts = 0, meteorImpacts = 0;
let flashAmt = 0, toastTime = 0, bigTime = 0;
let audioReady = false, musicLoaded = false, musicStarted = false, audio = null, music = null;
const sfx = {};

// ---------------------------------------------------------------- ui refs
const ui = {
  hud: $('hud'), intro: $('intro'), introLeave: 0,
  eraName: $('era-name'), eraSub: $('era-sub'), eraFill: $('era-fill'), eraPct: $('era-pct'),
  pop: $('stat-pop'), food: $('stat-food'), faith: $('stat-faith'),
  clockChip: $('clock-chip'), clockText: $('clock-text'), dayText: $('day-text'), skyPill: $('sky-pill'), skyText: $('sky-text'),
  card: $('card'), orb: $('card-orb'), cardName: $('card-name'), cardRole: $('card-role'), cardStatus: $('card-status'),
  cardMoodFill: $('card-mood-fill'), cardMoodText: $('card-mood-text'), cardHint: $('card-hint'),
  armed: $('armed'), armedText: $('armed-text'), chronicle: $('chronicle'), chronText: $('chron-text'),
  toast: $('toast'), bigtoast: $('bigtoast'), bigKicker: document.querySelector('#bigtoast .bt-kicker'), bigTitle: document.querySelector('#bigtoast .bt-title'), bigSub: document.querySelector('#bigtoast .bt-sub'),
  flash: $('flash'),
};
const powerEls = {};
document.querySelectorAll('.power').forEach((el) => { powerEls[el.dataset.power] = { root: el, fill: el.querySelector('.pc i') }; });
Object.keys(powerEls).forEach((name) => { powerEls[name].root.addEventListener('click', () => armPower(name)); });
function setText(el, v) { if (el && el.__t !== v) { el.__t = v; el.textContent = v; } }

// ---------------------------------------------------------------- camera
const cam = {
    god: { yaw: 0.55, pitch: 0.62, dist: 150, focus: new THREE.Vector3(4, 2, 4) },
    close: { yaw: 0.55, pitch: 0.28, dist: 5.8 },
  pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false, fov: 48, userZoomed: false,
};
const tmpFocus = new THREE.Vector3(), tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3(), tmpNdc = new THREE.Vector2(), tmpV = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
function layoutInfo() {
  const w = window.innerWidth || 1000, h = window.innerHeight || 640;
  return { w, h, aspect: w / Math.max(1, h), narrow: w / Math.max(1, h) < 0.82 };
}
let lastLayout = layoutInfo();
  if (lastLayout.narrow) { cam.god.dist = 230; cam.god.pitch = 0.84; cam.god.focus.set(0, 2, 6); cam.close.dist = 4.8; }
let wasNarrow = lastLayout.narrow;
window.addEventListener('resize', () => {
  const L = layoutInfo();
  if (L.narrow !== wasNarrow) {
    wasNarrow = L.narrow;
      if (!cam.userZoomed) { cam.god.dist = L.narrow ? 230 : 150; cam.god.pitch = L.narrow ? 0.84 : 0.62; cam.close.dist = L.narrow ? 4.8 : 5.8; }
  }
  lastLayout = L;
});
function orbitOffset(yaw, pitch, dist, out) {
  const cp = Math.cos(pitch);
  out.set(Math.sin(yaw) * cp * dist, Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist);
  return out;
}
function updateCamera(dt, snap = false) {
  const L = lastLayout = layoutInfo();
  const narrow = L.narrow;
  let fovTarget = 48;
  if (state === 'intro') {
      tmpFocus.set(0, 10, -2);
      orbitOffset(0.55 + introTime * 0.04, narrow ? 0.68 : 0.48, narrow ? 250 : 150, tmpPos).add(tmpFocus);
    tmpLook.copy(tmpFocus); fovTarget = narrow ? 62 : 48;
    cam.pos.copy(tmpPos); cam.look.copy(tmpLook);
  } else if (mode === 'god') {
    const g = cam.god;
    tmpFocus.set(g.focus.x, world.groundHeight(g.focus.x, g.focus.z) + 1.6, g.focus.z);
    orbitOffset(g.yaw, g.pitch, g.dist, tmpPos).add(tmpFocus);
    tmpLook.copy(tmpFocus); fovTarget = narrow ? 62 : 48;
    const k = 1 - Math.exp(-dt * 5.4);
    cam.pos.lerp(tmpPos, k); cam.look.lerp(tmpLook, k);
  } else {
    const c = mode === 'possess' && possessed ? possessed : (selected && citizens.list.includes(selected) ? selected : null);
    if (c) {
      const cl = cam.close;
      tmpFocus.set(c.x, c.y + 1.28, c.z);
      orbitOffset(cl.yaw, cl.pitch, cl.dist, tmpPos).add(tmpFocus);
      tmpLook.set(c.x, c.y + 1.22, c.z); fovTarget = narrow ? 66 : 52;
      const k = 1 - Math.exp(-dt * 6.2);
      cam.pos.lerp(tmpPos, k); cam.look.lerp(tmpLook, k);
    } else {
      mode = 'god';
    }
  }
  cam.init = true;
  cam.fov += (fovTarget - cam.fov) * Math.min(1, Math.max(0.01, dt) * 4.5);
  if (Math.abs(camera.fov - cam.fov) > 0.01 || Math.abs(camera.aspect - L.aspect) > 0.001) {
    camera.fov = cam.fov; camera.aspect = L.aspect; camera.updateProjectionMatrix();
  }
  const sh = fx.getShake();
  camera.position.copy(cam.pos).add(sh);
  camera.lookAt(cam.look.x + sh.x * 0.35, cam.look.y + sh.y * 0.35, cam.look.z + sh.z * 0.35);
}

// ---------------------------------------------------------------- messaging
function say(text, opts = {}) {
  lastEvent = text;
  setText(ui.chronText, text);
  ui.chronicle.classList.remove('pulse'); void ui.chronicle.offsetWidth; ui.chronicle.classList.add('pulse');
  if (opts.toast) showToast(text, opts.tone);
}
function showToast(text, tone = '') {
  setText(ui.toast, text); ui.toast.classList.add('show'); toastTime = 2.8;
}
function bigToast(title, sub, tone = 'gold', dur = 3.4, kicker = 'A new age') {
  ui.bigtoast.className = 'bigtoast ' + tone;
  setText(ui.bigKicker, kicker); setText(ui.bigTitle, title); setText(ui.bigSub, sub);
  void ui.bigtoast.offsetWidth; ui.bigtoast.classList.add('show'); bigTime = dur;
}
function flash(hex, amt) { ui.flash.style.background = hex; flashAmt = Math.max(flashAmt, amt); ui.flash.style.opacity = flashAmt.toFixed(3); }

// ---------------------------------------------------------------- audio
try { audio = typeof createAudio === 'function' ? createAudio() : null; } catch (e) { audio = null; }
async function loadAudioAssets() {
  if (!audio) return;
  try { music = await audio.load('assets/theme.mp3'); musicLoaded = !!music; } catch (e) { music = null; }
  const files = { bless: 'assets/bless.mp3', meteor: 'assets/meteor.mp3', sky: 'assets/skyopen.mp3', gather: 'assets/gather.mp3' };
  for (const key of Object.keys(files)) { try { sfx[key] = await audio.load(files[key]); } catch (e) { /* optional */ } }
  audioReady = musicLoaded || Object.keys(sfx).length > 0;
  if (state === 'playing') startMusic();
}
function startMusic() { if (!music || musicStarted) return; musicStarted = true; try { music.play({ loop: true }); } catch (e) { /* needs a gesture */ } }
function playSound(key) { const s = sfx[key]; if (!s) return; try { s.play(); } catch (e) { /* ignore */ } }

// ---------------------------------------------------------------- ages, sky, progression
function progressPct() { return clamp(progress / ERAS[eraIndex].need, 0, 1); }
function openSky() {
  skyOpen = true; world.setSkyOpen(true);
  fx.skyReveal(world.islandWorldPositions());
  if (mode === 'god') {
    const narrow = lastLayout.narrow;
      cam.god.focus.set(0, 8, narrow ? 4 : 0);
    cam.god.yaw = 0;
      cam.god.pitch = narrow ? 0.84 : 0.64;
      cam.god.dist = narrow ? 340 : 190;
    cam.userZoomed = false;
  }
  playSound('sky'); flash('#a9f4ff', 0.36);
    bigToast('The Sky Opens', 'Four floating isles descend — the northern Skyport awakens', 'sky', 4.6, 'Bronze Age');
    say('The sky opens — step into a life and walk to the Skyport to visit four new sky isles');
}
function advanceEra(next) {
  if (next <= eraIndex) return;
  eraIndex = Math.min(ERAS.length - 1, next);
    eraMilestones = [false, false, false];
  world.refreshEra(eraIndex);
  citizens.onEra(eraIndex);
  const era = ERAS[eraIndex];
  if (eraIndex >= 2 && !skyOpen) { openSky(); return; }
  bigToast(era.name + ' Age', era.sub, 'gold', 3.6, eraIndex === ERAS.length - 1 ? 'The far horizon' : 'A new age dawns');
  say(era.name + ' Age begins — ' + era.sub);
  flash('#ffe3ad', 0.2);
}
function gainProgress(amount) {
  progress += amount;
  const last = ERAS.length - 1;
  while (eraIndex < last && progress >= ERAS[eraIndex].need) {
    progress -= ERAS[eraIndex].need;
    advanceEra(eraIndex + 1);
  }
  if (eraIndex === last) progress = Math.min(progress, ERAS[last].need);
}

// ---------------------------------------------------------------- selection & possession
function pickCitizen(lx, ly, w, h) {
  const radius = mode === 'god' ? (touchDevice ? 46 : 26) : (touchDevice ? 54 : 34);
  let best = null, bestD = radius;
  for (const c of citizens.list) {
    tmpV.set(c.x, c.y + 1.0, c.z).project(camera);
    if (tmpV.z < -1 || tmpV.z > 1) continue;
    const sx = (tmpV.x * 0.5 + 0.5) * w, sy = (-tmpV.y * 0.5 + 0.5) * h;
    const d = Math.hypot(sx - lx, sy - ly);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}
function groundPointAt(lx, ly, w, h) {
  tmpNdc.set((lx / w) * 2 - 1, -(ly / h) * 2 + 1);
  raycaster.setFromCamera(tmpNdc, camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  if (Math.abs(d.y) < 1e-4) return null;
  const t = (2.3 - o.y) / d.y;
  if (t < 0.1) return null;
  return { x: o.x + d.x * t, z: o.z + d.z * t };
}
function selectCitizen(c) {
  if (!c || !citizens.list.includes(c)) return;
  if (mode === 'possess') return;
  selected = c; mode = 'watch'; possessed = null;
  cam.close.yaw = cam.god.yaw; cam.close.pitch = lastLayout.narrow ? 0.34 : 0.3; cam.close.dist = lastLayout.narrow ? 4.9 : 5.8;
  say('Watching ' + c.name + ' · ' + c.role + ' — press Assume to step into their life');
}
function cycleCitizen() {
  if (state !== 'playing') return;
  if (mode === 'possess') { showToast('Return to watching first — press Assume again'); return; }
  const list = citizens.list; if (!list.length) return;
  const idx = selected ? list.indexOf(selected) : -1;
  selectCitizen(list[(idx + 1) % list.length]);
}
function forcePossess(c) {
  if (!c || !citizens.list.includes(c)) return false;
  if (mode === 'possess' && possessed === c) return true;
  if (mode === 'possess' && possessed) citizens.setPlayer(possessed, false);
  const fromGod = mode === 'god';
  selected = c; possessed = c; mode = 'possess';
  citizens.setPlayer(c, true);
  if (fromGod) cam.close.yaw = cam.god.yaw;
  cam.close.pitch = lastLayout.narrow ? 0.34 : 0.28; cam.close.dist = lastLayout.narrow ? 4.8 : 5.4;
  armedPower = null;
  say('You are ' + c.name + ' — ' + c.role + '. The life is yours to live.', { toast: true });
  return true;
}
function releasePossession() {
  const c = possessed; if (!c) return;
  citizens.setPlayer(c, false);
  possessed = null; mode = 'watch'; selected = c;
  cam.close.dist = lastLayout.narrow ? 5.4 : 6.2; cam.close.pitch = lastLayout.narrow ? 0.36 : 0.32;
  say(c.name + ' returns to their own path', { toast: true });
}
function assumeSelected() {
  if (state !== 'playing') return;
  if (mode === 'possess' && possessed) { releasePossession(); return; }
  let c = selected && citizens.list.includes(selected) ? selected : null;
  if (!c) {
    let bd = 1e9;
    for (const k of citizens.list) {
      const d = Math.hypot(k.x - cam.god.focus.x, k.z - cam.god.focus.z);
      if (d < bd) { bd = d; c = k; }
    }
  }
  forcePossess(c);
}

// ---------------------------------------------------------------- god powers & interaction
function armPower(name) {
  if (state !== 'playing' || !POWERS[name]) return;
  if (armedPower === name) { armedPower = null; say(POWERS[name].label + ' set aside'); showToast(POWERS[name].label + ' set aside'); }
  else { armedPower = name; say(POWERS[name].hint); showToast(POWERS[name].hint); }
}
function castPower(power, x, z) {
  if (state !== 'playing' || !POWERS[power]) return false;
  const lim = world.radiusAt(Math.atan2(z, x)) - 1.2;
  if (Math.hypot(x, z) > lim) { showToast('The target lies beyond the isle\'s edge'); return false; }
  if (cooldowns[power] > 0.02) { showToast(POWERS[power].label + ' is gathering strength…'); return false; }
  cooldowns[power] = POWERS[power].cd;
  if (power === 'bless') {
    fx.bless(x, z); playSound('bless');
      const n = citizens.applyArea(x, z, 14, { mood: 24 });
      faith = clamp(faith + 8, 0, 100); flash('#ffd98a', 0.24);
    say('A golden blessing washes over the land — ' + n + ' souls feel their spirit lift');
    showToast('Blessing — spirits, faith and the age advance');
      gainProgress(0.26);
  } else if (power === 'harvest') {
    fx.harvest(x, z); playSound('gather');
      food = clamp(food + 38, 0, 120); faith = clamp(faith + 2, 0, 100); flash('#c4ff9a', 0.16);
    say('Bountiful harvest — the granaries overflow');
    showToast('Harvest — food store rises');
      gainProgress(0.10);
  } else if (power === 'meteor') {
    meteorCasts++;
    fx.meteor(x, z, (mx, mz, r) => {
      meteorImpacts++;
      const killed = citizens.strikeAt(mx, mz, r);
      faith = clamp(faith - 7, 0, 100); food = clamp(food - 8, 0, 120);
      if (possessed && killed.includes(possessed)) { citizens.setPlayer(possessed, false); possessed = null; selected = null; mode = 'god'; }
      else if (selected && killed.includes(selected)) { selected = null; if (mode === 'watch') mode = 'god'; }
      armedPower = null;
      flash('#ff9a5c', 0.55); playSound('meteor');
      if (killed.length) say('A star falls — ' + killed.length + ' lost, among them ' + killed[0].name + '. The mortals will remember.');
      else say('A star falls and scorches the land — the mortals tremble');
      showToast(killed.length ? 'Meteor strike — ' + killed.length + ' lives lost' : 'Meteor strike — the earth is scorched', 'fire');
    });
    say('A star is falling…');
    showToast('Meteor — brace the world');
  } else if (power === 'rain') {
    fx.rain(15); flash('#8fe6ff', 0.12); playSound('gather');
    faith = clamp(faith + 3, 0, 100);
    say('Gentle rain sweeps across the isle — the fields drink deep');
    showToast('Rain — harvests and spirits rise for a while');
      gainProgress(0.12);
  }
  return true;
}
  function travelSky(toIsle) {
    const c = possessed; if (!c) return;
    if (toIsle < 0) {
      c.skyIsle = -1;
      const sp = world.sites.skyport;
      const q = world.clampToIsland(sp.x + 0.6, sp.z + 6.4, 3.0);
      const r = world.resolveObstacles(q.x, q.z, 0.55);
      c.x = r.x; c.z = r.z; c.y = world.groundHeight(c.x, c.z);
      c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
      fx.addRing(c.x, c.y + 0.4, c.z, 0.6, 4.4, 0x8ff4ff, 0.8);
      fx.burst(c.x, c.y + 1.2, c.z, fx.PAL.sky, 24, { speed: 3.2, up: 3.0, life: 1.3, gravity: -0.4, spread: 0.8 });
      playSound('sky'); flash('#a9f4ff', 0.22);
      say(c.name + ' steps out of the skyway at the Skyport, back on the main isle');
      showToast('Returned to the main isle');
      return;
    }
    const isle = Math.max(0, Math.min(world.islands.length - 1, toIsle));
    const def = world.islands[isle].userData.def;
    const pad = world.skyPadWorld(isle), ctr = world.skyLocalToWorld(isle, 0, 0);
    let dx = ctr.x - pad.x, dz = ctr.z - pad.z; const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const ax = pad.x + dx * def.r * 0.3, az = pad.z + dz * def.r * 0.3;
    const q = world.skyClampToIsland(isle, ax, az, 2.4);
    c.skyIsle = isle;
    c.x = q.x; c.z = q.z; c.y = world.skySurfaceAt(isle, c.x, c.z);
    c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
    fx.addRing(c.x, c.y + 0.35, c.z, 0.6, 5.0, 0x8ff4ff, 0.85);
    fx.burst(c.x, c.y + 1.3, c.z, fx.PAL.sky, 30, { speed: 3.6, up: 3.6, life: 1.4, gravity: -0.5, spread: 0.9 });
    playSound('sky'); flash('#a9f4ff', 0.2);
    say(c.name + ' arrives on ' + def.name + ' — wake its shrine, then seek the glowing skyway pad');
    showToast('Skyway — ' + def.name);
  }
  function visitShrine(i) {
    const c = possessed; if (!c) return;
    const sh = world.skyShrineWorld(i), def = world.islands[i].userData.def;
    if (!skyShrines[i]) {
      skyShrines[i] = true; skyShrineCount++;
      faith = clamp(faith + 10, 0, 100); food = clamp(food + 10, 0, 120); c.mood = clamp(c.mood + 18, 5, 100);
      fx.celebrate(sh.x, sh.y, sh.z, def.accent);
      playSound('bless'); flash('#bfe9ff', 0.22);
      say(c.name + ' awakens the ' + def.name + ' shrine — sky pilgrims ' + skyShrineCount + ' / ' + world.islands.length);
      bigToast('Shrine of ' + def.name, 'Sky pilgrimage ' + skyShrineCount + ' / ' + world.islands.length + ' awoken', 'sky', 3.4, 'A skyway wonder');
      gainProgress(0.85);
      if (skyShrineCount >= world.islands.length && !pilgrimDone) {
        pilgrimDone = true; faith = clamp(faith + 15, 0, 100); gainProgress(2.4);
        bigToast('Sky Pilgrim', 'All four sky shrines sing as one', 'gold', 4.4, 'A wonder of two worlds');
        say('All four sky shrines are awake — their light spills down onto the main isle');
      }
      return;
    }
    fx.addRing(sh.x, sh.y + 0.5, sh.z, 0.5, 3.6, def.accent, 0.75);
    fx.burst(sh.x, sh.y + 1.4, sh.z, fx.PAL.sky, 18, { speed: 2.4, up: 2.4, life: 1.1, gravity: -0.4, spread: 0.4 });
    c.mood = clamp(c.mood + 4, 5, 100);
    say('The ' + def.name + ' shrine hums in quiet blessing');
    showToast('This shrine already shines');
  }
  function interact() {
    if (state !== 'playing') return;
    if (mode !== 'possess' || !possessed) { showToast('Assume a life first — then gather blooms, wake sky shrines and ride the skyway'); say('Assume a life to act in the world'); return; }
    const c = possessed;
    if (c.skyIsle >= 0) {
      const i = c.skyIsle, def = world.islands[i].userData.def;
      const sh = world.skyShrineWorld(i);
      if (Math.hypot(c.x - sh.x, c.z - sh.z) <= 4.4) { visitShrine(i); return; }
      const pad = world.skyPadWorld(i);
      if (Math.hypot(c.x - pad.x, c.z - pad.z) <= 4.2) {
        const next = (i + 1) % world.islands.length;
        travelSky(next);
        return;
      }
      say(c.name + ' explores ' + def.name + ' — seek the shrine crystal, or the glowing skyway pad');
      showToast('Find the shrine crystal or the skyway pad');
      return;
    }
    const bi = citizens.nearestBloom(c.x, c.z, 3.1);
    if (bi >= 0) {
      world.setBloomActive(bi, false); world.blooms[bi].timer = 34 + Math.random() * 14;
      carried = Math.min(CARRY_MAX, carried + 1); c.mood = clamp(c.mood + 5, 5, 100);
      fx.pickup(c.x, c.y + 1.25, c.z); playSound('gather');
      say(c.name + ' gathers a spirit bloom (' + carried + ' carried) — bring it to the World Tree altar');
      showToast('Spirit bloom gathered · ' + carried + ' carried');
      return;
    }
    const da = Math.hypot(c.x - world.altar.x, c.z - world.altar.z);
    if (da <= 3.8) {
      const ay = world.groundHeight(world.altar.x, world.altar.z);
      if (carried > 0) {
        carried--; faith = clamp(faith + 8, 0, 100); c.mood = clamp(c.mood + 12, 5, 100);
        fx.bless(world.altar.x, world.altar.z); fx.addRing(c.x, c.y + 0.4, c.z, 0.5, 3.0, 0xffd98a, 0.7);
        playSound('bless'); flash('#ffe3ad', 0.2);
        say(c.name + ' offers a spirit bloom at the World Tree — knowledge and faith swell');
        showToast('Offering accepted — the age advances');
        gainProgress(0.50);
      } else {
        fx.addRing(world.altar.x, ay + 0.3, world.altar.z, 0.7, 3.4, 0x8ff4ff, 0.75);
        say('The altar hums softly, waiting for a spirit bloom');
        showToast('The altar waits for a spirit bloom — find a glowing bloom nearby');
      }
      return;
    }
    const sp = world.sites.skyport;
    if (Math.hypot(c.x - sp.x, c.z - sp.z) <= 5.2) {
      if (!skyOpen) {
        fx.addRing(sp.x, c.y + 0.5, sp.z, 0.6, 4.0, 0x8ff4ff, 0.7);
        say('The Skyport pillars are silent — the floating isles sleep far above the clouds');
        showToast('The skyway awakens when the Bronze Age begins');
        return;
      }
      travelSky(0);
      return;
    }
    const other = citizens.talk(c);
    if (other) {
      fx.pickup((c.x + other.x) * 0.5, c.y + 1.3, (c.z + other.z) * 0.5); playSound('gather');
      say(c.name + ' shares words with ' + other.name + ' — both spirits lift');
      showToast(other.name + ' smiles back');
      return;
    }
    say('Nothing within reach — seek a spirit bloom, the World Tree altar or the northern Skyport');
    showToast('Find a spirit bloom, the altar, or the Skyport in the north');
  }

// ---------------------------------------------------------------- tap / drag / wheel / pinch
const pointers = new Map();
let dragInfo = null;
const pinch = { d0: 0, cam0: 0 };
function ptDist() { const a = Array.from(pointers.values()); return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }
function orbitBy(dx, dy) {
  if (state !== 'playing') return;
  if (mode === 'god') {
    cam.god.yaw -= dx * 0.0052;
    cam.god.pitch = clamp(cam.god.pitch + dy * 0.0036, 0.34, 1.36);
  } else {
    cam.close.yaw -= dx * 0.0052;
    cam.close.pitch = clamp(cam.close.pitch + dy * 0.0034, 0.05, 1.05);
  }
}
function handleTap(lx, ly, w, h, button) {
  if (state !== 'playing') return;
  if (button === 2) {
    if (armedPower) { armPower(armedPower); return; }
    if (mode !== 'god') {
      if (mode === 'possess' && possessed) { citizens.setPlayer(possessed, false); possessed = null; }
      mode = 'god'; selected = null; say('The god\'s gaze returns to the whole isle');
    }
    return;
  }
  if (armedPower) {
    const gp = groundPointAt(lx, ly, w, h);
    if (gp) castPower(armedPower, gp.x, gp.z);
    return;
  }
  const hit = pickCitizen(lx, ly, w, h);
  if (hit) { selectCitizen(hit); return; }
  const gp = groundPointAt(lx, ly, w, h);
  if (!gp) return;
  if (mode === 'possess') return;
  const q = world.clampToIsland(gp.x, gp.z, 7);
  if (mode === 'watch') {
    mode = 'god'; selected = null;
    cam.god.focus.set(q.x, 2, q.z);
      if (cam.god.dist < 70) cam.god.dist = lastLayout.narrow ? 200 : 130;
    say('The god\'s gaze widens to the whole isle');
  } else if (mode === 'god') {
    cam.god.focus.set(q.x, 2, q.z);
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  if (pointers.size === 1) {
    dragInfo = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, button: e.button };
  } else if (pointers.size === 2) {
    dragInfo = null;
    pinch.d0 = ptDist(); pinch.cam0 = mode === 'god' ? cam.god.dist : cam.close.dist;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinch.d0 > 0) {
    const ratio = pinch.d0 / Math.max(20, ptDist());
      if (mode === 'god') { cam.god.dist = clamp(pinch.cam0 * ratio, 34, 360); cam.userZoomed = true; }
      else { cam.close.dist = clamp(pinch.cam0 * ratio, 2.8, 14); }
    return;
  }
  if (!dragInfo || dragInfo.id !== e.pointerId) return;
  const dx = e.clientX - dragInfo.lx, dy = e.clientY - dragInfo.ly;
  dragInfo.lx = e.clientX; dragInfo.ly = e.clientY;
  if (Math.hypot(e.clientX - dragInfo.sx, e.clientY - dragInfo.sy) > 7) dragInfo.moved = true;
  if (dragInfo.moved) orbitBy(dx, dy);
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch.d0 = 0;
  if (dragInfo && dragInfo.id === e.pointerId) {
    const d = dragInfo; dragInfo = null;
    if (!d.moved && performance.now() - d.t < 700) {
      const r = canvas.getBoundingClientRect();
      handleTap(e.clientX - r.left, e.clientY - r.top, r.width, r.height, d.button);
    }
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (state !== 'playing') return;
  e.preventDefault();
  const k = 1 + clamp(e.deltaY, -180, 180) * 0.0011;
    if (mode === 'god') { cam.god.dist = clamp(cam.god.dist * k, 34, 360); cam.userZoomed = true; }
    else { cam.close.dist = clamp(cam.close.dist * k, 2.8, 14); }
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- per-frame input actions
function handleActions(dt) {
  if (input.pressed('cycle')) cycleCitizen();
  if (input.pressed('possess')) assumeSelected();
  if (input.pressed('interact')) interact();
  if (input.pressed('bless')) armPower('bless');
  if (input.pressed('harvest')) armPower('harvest');
  if (input.pressed('meteor')) armPower('meteor');
  if (input.pressed('rain')) armPower('rain');
  const mx = input.axis('moveX') || 0, my = input.axis('moveY') || 0;
  if (Math.abs(mx) + Math.abs(my) < 0.02) return;
  if (mode === 'possess' && possessed) {
    const yaw = cam.close.yaw;
    const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
      citizens.movePlayer(possessed, rxD * mx + fxD * my, rzD * mx + fzD * my, dt, 8.4);
  } else if (mode === 'god') {
    const yaw = cam.god.yaw;
    const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
      const sp = 16 + cam.god.dist * 0.2;
    cam.god.focus.x += (rxD * mx + fxD * my) * sp * dt;
    cam.god.focus.z += (rzD * mx + fzD * my) * sp * dt;
      if (skyOpen) {
        const fx0 = cam.god.focus.x, fz0 = cam.god.focus.z, rr = Math.hypot(fx0, fz0);
        if (rr > 112) { cam.god.focus.x = (fx0 / rr) * 112; cam.god.focus.z = (fz0 / rr) * 112; }
      } else {
        const q = world.clampToIsland(cam.god.focus.x, cam.god.focus.z, 5);
        cam.god.focus.x = q.x; cam.god.focus.z = q.z;
      }
  }
}

// ---------------------------------------------------------------- hud & overlays
function clockInfo(t) {
  const h = (((t * 24) % 24) + 24) % 24;
  if (h < 5) return { phase: 'night', name: 'Deep Night' };
  if (h < 7) return { phase: 'dawn', name: 'Dawn' };
  if (h < 11) return { phase: 'day', name: 'Morning' };
  if (h < 15) return { phase: 'day', name: 'High Sun' };
  if (h < 18) return { phase: 'golden', name: 'Golden Hour' };
  if (h < 20.5) return { phase: 'dusk', name: 'Dusk' };
  return { phase: 'night', name: 'Night' };
}
function updateHud() {
  const era = ERAS[eraIndex];
  setText(ui.eraName, era.name); setText(ui.eraSub, era.sub);
  const pct = progressPct() * 100, pctStr = Math.round(pct) + '%';
  if (ui.eraFill.__p !== pctStr) { ui.eraFill.__p = pctStr; ui.eraFill.style.width = pct.toFixed(1) + '%'; setText(ui.eraPct, pctStr); }
  setText(ui.pop, String(citizens.list.length)); setText(ui.food, String(Math.round(food))); setText(ui.faith, String(Math.round(faith)));
  const ci = clockInfo(tod);
  setText(ui.clockText, ci.name);
  if (ui.clockChip.__phase !== ci.phase) { ui.clockChip.__phase = ci.phase; ui.clockChip.dataset.phase = ci.phase; }
  setText(ui.dayText, 'Day ' + day);
    if (ui.skyPill.__open !== skyOpen) { ui.skyPill.__open = skyOpen; ui.skyPill.classList.toggle('open', skyOpen); }
    setText(ui.skyText, skyOpen ? 'Sky Open · ' + skyShrineCount + '/' + world.islands.length : 'Sky Dormant');
  const c = selected && citizens.list.includes(selected) ? selected : null;
  if (ui.card.__show !== !!c) { ui.card.__show = !!c; ui.card.classList.toggle('show', !!c); }
  if (c) {
    const mine = mode === 'possess' && possessed === c;
    if (ui.card.__poss !== mine) { ui.card.__poss = mine; ui.card.classList.toggle('possessed', mine); }
    setText(ui.cardName, c.name); setText(ui.cardRole, c.role + ' · Age ' + c.age);
      let statusText;
      if (mine) {
        if (c.skyIsle >= 0) {
          const i = c.skyIsle, def = world.islands[i].userData.def;
          const sh = world.skyShrineWorld(i), pad = world.skyPadWorld(i);
          const dSh = Math.hypot(c.x - sh.x, c.z - sh.z), dPad = Math.hypot(c.x - pad.x, c.z - pad.z);
          if (dSh <= 4.4) statusText = skyShrines[i] ? 'Beside the shining ' + def.name + ' shrine' : 'At the ' + def.name + ' shrine — Interact to awaken it';
          else if (dPad <= 4.2) statusText = 'On the skyway pad — Interact to travel to ' + world.islands[(i + 1) % world.islands.length].userData.def.name;
          else statusText = 'Exploring ' + def.name + ' · shrine ' + Math.round(dSh) + 'm · pad ' + Math.round(dPad) + 'm';
        } else {
          const sp = world.sites.skyport, dSp = Math.hypot(c.x - sp.x, c.z - sp.z);
          if (carried > 0) statusText = 'Carrying ' + carried + ' spirit bloom' + (carried > 1 ? 's' : '') + ' — offer them at the altar';
          else if (dSp <= 5.2) statusText = skyOpen ? 'At the Skyport — Interact to ascend the skyway' : 'At the sleeping Skyport — it awakens in the Bronze Age';
          else statusText = 'Living your life — you hold the reins';
        }
      } else statusText = c.status;
      setText(ui.cardStatus, statusText);
    const mood = Math.round(c.mood); ui.cardMoodFill.style.width = mood + '%'; setText(ui.cardMoodText, String(mood));
    const hint = mine
        ? (c.skyIsle >= 0
          ? '<b>Move</b> with WASD or the stick<br><b>Interact</b> at the shrine crystal and the glowing skyway pad<br><b>Assume</b> again to return to watching'
          : '<b>Move</b> with WASD or the stick<br><b>Gather / Interact</b> at blooms, the altar and the northern Skyport<br><b>Assume</b> again to return to watching')
      : '<b>Assume</b> to step into ' + c.name + '\u2019s life<br><b>Next</b> meets another citizen · tap the ground to return';
    if (ui.cardHint.__h !== hint) { ui.cardHint.__h = hint; ui.cardHint.innerHTML = hint; }
    const bodyCss = '#' + citizens.colors.BODY_COLORS[c.bodyIdx].getHexString();
    const glowCss = '#' + citizens.colors.GLOW_COLORS[c.glowIdx].getHexString();
    const skinCss = '#' + citizens.colors.SKIN_COLORS[c.skinIdx].getHexString();
    const orbKey = bodyCss + glowCss + skinCss;
    if (ui.orb.__k !== orbKey) {
      ui.orb.__k = orbKey;
      ui.orb.style.background = 'radial-gradient(circle at 35% 28%, ' + skinCss + ', ' + bodyCss + ' 62%, #12344a)';
      ui.orb.style.boxShadow = '0 0 18px ' + glowCss + ', inset 0 -7px 10px rgba(0,0,0,.32)';
    }
  }
  const armed = !!armedPower;
  if (ui.armed.__a !== armed) { ui.armed.__a = armed; ui.armed.classList.toggle('show', armed); }
  if (armed) {
    const p = POWERS[armedPower], cd = cooldowns[armedPower];
    if (ui.armed.dataset.power !== armedPower) ui.armed.dataset.power = armedPower;
    setText(ui.armedText, (cd > 0.05 ? p.label + ' recharging — tap the world' : p.label + ' armed — tap the world'));
  }
  for (const name of POWER_LIST) {
    const el = powerEls[name]; if (!el) continue;
    const cd = cooldowns[name], frac = cd > 0 ? 1 - cd / POWERS[name].cd : 1;
    el.fill.style.transform = 'scaleX(' + clamp(frac, 0, 1).toFixed(3) + ')';
    const armedNow = armedPower === name;
    if (el.root.__armed !== armedNow) { el.root.__armed = armedNow; el.root.classList.toggle('armed', armedNow); }
    const cooling = cd > 0.05;
    if (el.root.__cool !== cooling) { el.root.__cool = cooling; el.root.classList.toggle('cooling', cooling); }
  }
}
function tickOverlays(dt) {
  if (toastTime > 0) { toastTime -= dt; if (toastTime <= 0) ui.toast.classList.remove('show'); }
  if (bigTime > 0) { bigTime -= dt; if (bigTime <= 0) ui.bigtoast.classList.remove('show'); }
  if (flashAmt > 0.002) { flashAmt *= Math.exp(-dt * 5.5); ui.flash.style.opacity = flashAmt.toFixed(3); }
  else if (ui.flash.style.opacity !== '0') { flashAmt = 0; ui.flash.style.opacity = '0'; }
  if (introLeave > 0) { introLeave -= dt; if (introLeave <= 0) ui.intro.style.display = 'none'; }
}

// ---------------------------------------------------------------- begin
function begin() {
  if (state !== 'intro') return;
  state = 'playing';
  ui.intro.classList.add('is-leaving');
  introLeave = 0.75;
  ui.hud.classList.remove('is-hidden');
    cam.god.yaw = 0.55; cam.god.pitch = lastLayout.narrow ? 0.84 : 0.62; cam.god.dist = lastLayout.narrow ? 230 : 150;
    cam.god.focus.set(lastLayout.narrow ? 0 : 4, 2, lastLayout.narrow ? 6 : 4);
  elapsed = 0; introTime = 0; tod = 0.405; day = 1;
  startMusic();
    bigToast('A Living World', 'Watch it grow. Shape its fate.', 'gold', 3.6, 'Your mortals are waking');
    say('The world awakens — mortals take up their callings, and the floating isles sleep above the clouds');
}
$('begin').addEventListener('click', begin);
window.addEventListener('keydown', (e) => { if (state === 'intro' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); begin(); } });

// ---------------------------------------------------------------- frame loop
function tick(rawDt) {
  const dt = clamp(rawDt || 0.016, 0.0001, 0.25);
  elapsed += dt;
  if (state === 'intro') {
    introTime += dt;
    updateCamera(dt, true);
    world.update(dt, elapsed, { tod, camera });
    citizens.update(dt, elapsed, { tod, selected: null, canGrow: false });
    fx.update(dt, elapsed, { night: world.env.night, golden: world.env.golden, focus: { x: 0, z: 0 }, camera });
    updateHud(); tickOverlays(dt);
    return;
  }
  tod += dt / DAY_LENGTH;
  if (tod >= 1) { tod -= 1; day += 1; }
  for (const k of POWER_LIST) if (cooldowns[k] > 0) cooldowns[k] = Math.max(0, cooldowns[k] - dt);
  if (eraIndex < ERAS.length - 1) {
      const rate = (0.0075 + (faith / 100) * 0.0065) * (1 + eraIndex * 0.02) * (1 + (skyOpen ? 0.12 : 0)) * (food < 16 ? 0.5 : 1);
    gainProgress(rate * dt);
      const pctNow = progressPct();
      const nextEraName = ERAS[Math.min(ERAS.length - 1, eraIndex + 1)].name;
      if (pctNow >= 0.25 && !eraMilestones[0]) { eraMilestones[0] = true; say(ERAS[eraIndex].name + ' Age deepens — a quarter of the way to ' + nextEraName); }
      if (pctNow >= 0.5 && !eraMilestones[1]) { eraMilestones[1] = true; say('Halfway through the ' + ERAS[eraIndex].name + ' Age — the people grow restless for more'); }
      if (pctNow >= 0.75 && !eraMilestones[2]) { eraMilestones[2] = true; say('The ' + ERAS[eraIndex].name + ' Age nears its zenith — ' + nextEraName + ' lies close'); }
  } else progress = Math.min(progress + dt, ERAS[eraIndex].need);
  const pop = citizens.list.length;
  const raining = fx.rainTime > 0;
    const income = (pop * 0.044 + 0.55 + eraIndex * 0.11) * (1 + (skyOpen ? 0.06 : 0)) * (raining ? 1.55 : 1);
    const consume = pop * 0.05;
  food = clamp(food + (income - consume) * dt, 0, 120);
  faith = clamp(faith + (56 - faith) * 0.012 * dt + (raining ? 0.12 * dt : 0), 0, 100);
  for (const b of world.blooms) {
    if (!b.active) { b.timer -= dt; if (b.timer <= 0) { world.setBloomActive(b.id, true); fx.pickup(b.x, b.y + 1.2, b.z); } }
  }
  if (selected && !citizens.list.includes(selected)) { selected = null; if (mode === 'watch') mode = 'god'; }
  if (possessed && !citizens.list.includes(possessed)) { possessed = null; selected = null; mode = 'god'; armedPower = null; }
  handleActions(dt);
  updateCamera(dt);
  world.update(dt, elapsed, { tod, camera });
  citizens.update(dt, elapsed, {
    tod, selected, canGrow: food > 18,
    onBirth: (c) => { showToast(c.name + ' is born into the ' + ERAS[eraIndex].name + ' Age'); say(c.name + ' joins the isle as a ' + c.role); },
  });
  fx.update(dt, elapsed, { night: world.env.night, golden: world.env.golden, focus: mode === 'god' ? cam.god.focus : (possessed || selected || cam.god.focus), camera });
  updateHud(); tickOverlays(dt);
}
kit.onFrame(tick);

// ---------------------------------------------------------------- test hooks & getters
function currentCitizen() { return possessed || selected; }
function playerPosCopy() {
  const c = currentCitizen();
  if (c) return { x: c.x, y: c.y, z: c.z };
  return { x: cam.god.focus.x, y: world.groundHeight(cam.god.focus.x, cam.god.focus.z), z: cam.god.focus.z };
}
function placeNear(c, x, z, dist) {
    c.skyIsle = -1;
  const candidates = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    for (const d of [dist, dist + 0.5, dist - 0.4]) {
      const q = world.clampToIsland(x + Math.cos(a) * d, z + Math.sin(a) * d, 3.0);
      const r = world.resolveObstacles(q.x, q.z, 0.44);
      const dd = Math.hypot(r.x - x, r.z - z);
      if (dd > 1.15 && dd < 3.1) candidates.push({ x: r.x, z: r.z, dd });
    }
  }
  let pick = candidates[0];
  if (!pick) { const q = world.clampToIsland(x + dist, z, 3.0); pick = world.resolveObstacles(q.x, q.z, 0.44); }
  c.x = pick.x; c.z = pick.z; c.y = world.groundHeight(c.x, c.z); c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
}
AS.expose('state', () => state);
AS.expose('mode', () => mode);
AS.expose('selected', () => (selected ? selected.name : ''));
AS.expose('selectedId', () => (selected ? selected.id : 0));
AS.expose('possessed', () => (possessed ? possessed.name : ''));
AS.expose('citizenCount', () => citizens.list.length);
AS.expose('population', () => citizens.list.length);
AS.expose('eraIndex', () => eraIndex);
AS.expose('eraName', () => ERAS[eraIndex].name);
AS.expose('eraSub', () => ERAS[eraIndex].sub);
AS.expose('progress', () => progress);
AS.expose('progressPct', () => progressPct());
AS.expose('skyOpen', () => skyOpen);
AS.expose('skyBlend', () => world.skyBlend);
  AS.expose('skyShrineCount', () => skyShrineCount);
  AS.expose('skyShrines', () => skyShrines.slice());
  AS.expose('pilgrimDone', () => pilgrimDone);
  AS.expose('possessedSky', () => (possessed ? possessed.skyIsle : (selected ? selected.skyIsle : -1)));
  AS.expose('selectedRole', () => (currentCitizen() ? currentCitizen().role : ''));
AS.expose('food', () => food);
AS.expose('faith', () => faith);
AS.expose('carried', () => carried);
AS.expose('armedPower', () => armedPower || '');
AS.expose('bloomsActive', () => world.blooms.filter((b) => b.active).length);
AS.expose('playerPos', () => playerPosCopy());
AS.expose('citizenPos', () => playerPosCopy());
AS.expose('lastEvent', () => lastEvent);
AS.expose('day', () => day);
AS.expose('clock', () => clockInfo(tod).name);
AS.expose('tod', () => tod);
AS.expose('view', () => { const r = canvas.getBoundingClientRect(); return { w: window.innerWidth, h: window.innerHeight, left: r.left, top: r.top, cw: r.width, ch: r.height }; });
AS.expose('audioReady', () => audioReady);
AS.expose('musicLoaded', () => musicLoaded);
AS.expose('isPhone', () => touchDevice);
AS.expose('meteorCasts', () => meteorCasts);
AS.expose('meteorImpacts', () => meteorImpacts);
AS.expose('blessCasts', () => fx.counts.bless);
AS.expose('harvestCasts', () => fx.counts.harvest);
AS.expose('rainCasts', () => fx.counts.rain);
AS.expose('pickupCasts', () => fx.counts.pickup);
AS.expose('particlesAlive', () => fx.particlesAlive);
AS.expose('activeRings', () => fx.activeRings);
AS.expose('rainTime', () => fx.rainTime);
AS.expose('islandCount', () => world.islands.length);
AS.expose('drawCalls', () => (renderer.info ? renderer.info.render.calls : 0));
AS.expose('triangles', () => (renderer.info ? renderer.info.render.triangles : 0));
AS.exposeAction('nextCitizen', () => cycleCitizen());
AS.exposeAction('assume', () => assumeSelected());
AS.exposeAction('nudgePlayer', (dx, dy, secs = 0.6) => {
  if (mode !== 'possess' || !possessed) return false;
  const yaw = cam.close.yaw;
  const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
  const steps = Math.max(1, Math.ceil(secs * 60));
    for (let i = 0; i < steps; i++) citizens.movePlayer(possessed, rxD * dx + fxD * dy, rzD * dx + fzD * dy, secs / steps, 8.4);
  return true;
});
AS.exposeAction('armPower', (name) => armPower(name));
AS.exposeAction('interact', () => interact());
AS.exposeAction('addProgress', (amt) => gainProgress(Number(amt) || 0));
AS.exposeAction('setTod', (v) => { tod = clamp(Number(v) || 0, 0, 0.999); return tod; });
AS.exposeAction('gotoBloom', () => {
  let c = possessed;
  if (!c) { c = selected || citizens.list[0]; if (!forcePossess(c)) return false; }
  const b = world.blooms.find((x) => x.active);
  if (!b) return false;
  placeNear(c, b.x, b.z, 1.6);
  return { x: c.x, z: c.z, bloom: b.id };
});
AS.exposeAction('gotoAltar', () => {
  let c = possessed;
  if (!c) { c = selected || citizens.list[0]; if (!forcePossess(c)) return false; }
  placeNear(c, world.altar.x, world.altar.z, 2.7);
  return { x: c.x, z: c.z, dist: Math.hypot(c.x - world.altar.x, c.z - world.altar.z) };
});
  AS.exposeAction('gotoSkyport', () => {
    let c = possessed;
    if (!c) { c = selected || citizens.list[0]; if (!forcePossess(c)) return false; }
    c.skyIsle = -1;
    const sp = world.sites.skyport;
    const q = world.clampToIsland(sp.x, sp.z + 4.6, 3.0);
    const r = world.resolveObstacles(q.x, q.z, 0.55);
    c.x = r.x; c.z = r.z; c.y = world.groundHeight(c.x, c.z); c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
    return { x: c.x, z: c.z, dist: Math.hypot(c.x - sp.x, c.z - sp.z) };
  });
  AS.exposeAction('travelSky', (to) => { const n = Number(to); travelSky(n < 0 ? -1 : (Number.isFinite(n) ? n : 0)); return possessed ? possessed.skyIsle : -1; });
  AS.exposeAction('gotoShrine', (i = 0) => {
    let c = possessed;
    if (!c) { c = selected || citizens.list[0]; if (!forcePossess(c)) return false; }
    if (!skyOpen) return { error: 'sky closed' };
    const idx = Math.max(0, Math.min(world.islands.length - 1, Number(i) || 0));
    if (c.skyIsle !== idx) travelSky(idx);
    const sh = world.skyShrineWorld(idx), ctr = world.skyLocalToWorld(idx, 0, 0);
    let dx = ctr.x - sh.x, dz = ctr.z - sh.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const q = world.skyClampToIsland(idx, sh.x + dx * 2.8, sh.z + dz * 2.8, 2.0);
    c.x = q.x; c.z = q.z; c.y = world.skySurfaceAt(idx, c.x, c.z); c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
    return { x: c.x, y: c.y, z: c.z, isle: idx, dist: Math.hypot(c.x - sh.x, c.z - sh.z) };
  });
  AS.exposeAction('gotoPad', (i = 0) => {
    let c = possessed;
    if (!c) { c = selected || citizens.list[0]; if (!forcePossess(c)) return false; }
    if (!skyOpen) return { error: 'sky closed' };
    const idx = Math.max(0, Math.min(world.islands.length - 1, Number(i) || 0));
    if (c.skyIsle !== idx) travelSky(idx);
    const pad = world.skyPadWorld(idx);
    const q = world.skyClampToIsland(idx, pad.x, pad.z, 1.6);
    c.x = q.x; c.z = q.z; c.y = world.skySurfaceAt(idx, c.x, c.z); c.lastX = c.x; c.lastZ = c.z; c.tx = c.x; c.tz = c.z;
    return { x: c.x, y: c.y, z: c.z, isle: idx, dist: Math.hypot(c.x - pad.x, c.z - pad.z) };
  });
AS.exposeAction('snapCamera', () => { cam.init = false; });

loadAudioAssets();
updateHud();
