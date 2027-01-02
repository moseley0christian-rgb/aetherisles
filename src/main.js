import * as THREE from 'three';
import { createScene, createInput } from 'aura-kit';
import { createAudio } from 'aura-kit/media.js';
import { createWorld } from './world.js';
import { createCitizens } from './citizens.js';
import { createCivView } from './civ-view.js';
import { createAgeView } from './age-view.js';
import { createWorksView } from './works-view.js';
import { createTradeView } from './trade-view.js';
import { createFX } from './fx.js';
import { ERAS, FIXED_DT, POWER_CATEGORIES, POWER_LIST, POWERS, SPEED_LIST, TASK_LIST, TASK_RULES } from '../sim/constants.js';
import { applyCommand } from '../sim/commands.js';
import { citizenStory } from '../sim/history.js';
import { reputationOf } from '../sim/consequences.js';
import { CITIZEN_ACTIONS } from '../sim/actions.js';
import { createLayout } from '../sim/layout.js';
import { placeAtPad, placeAtSkyport, placeNear } from '../sim/place.js';
import { METEOR_DELAY, gainProgress, powerRadius } from '../sim/powers.js';
import { ISLAND_DEFS, skyPosesFromBlends } from '../sim/sky.js';
import { saveState } from '../sim/save.js';
import { createInitialState } from '../sim/state.js';
import { stepHost, stepSim } from '../sim/step.js';
import { detectQuality, writeGraphicsPref } from './quality.js';
import { createBloom } from './bloom.js';
import { hideLoader, loadArtPack } from './assets.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const AS = window.AuraSlice || (window.AuraSlice = { expose() {}, exposeAction() {}, state: { get: async () => ({ value: null }), set: async () => {}, delete: async () => {} } });

const quality = detectQuality();
const touchDevice = quality.phone;

const kit = createScene({ container: $('app'), background: '#06171d', camera: 'perspective', controls: 'none', lights: false });
const scene = kit.scene, camera = kit.camera, renderer = kit.renderer;
if (kit.controls) kit.controls.enabled = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
camera.near = 0.25; camera.far = 950;

const bloom = await createBloom(renderer, scene, camera, quality.bloom);
kit.setRender(() => bloom.render());

const art = await loadArtPack();
const world = createWorld({ scene, renderer, phone: touchDevice, quality, art });
world.refreshEra(0);
const citizens = createCitizens({ scene, detail: quality.citizenDetail, art });
const civView = createCivView({ scene, groundHeight: world.groundHeight });
const ageView = createAgeView({ scene, groundHeight: world.groundHeight, art, trees: world.trees });
const worksView = createWorksView({ scene, groundHeight: world.groundHeight, art });
const tradeView = createTradeView({ scene, art });
hideLoader();
const fx = createFX({ scene, camera, world, phone: touchDevice, particleScale: quality.particles });
/** Ready player actions from `data/actions.json` (quiet routine actions are AI-only), and desktop keys for them (the life bar is phone-only). */
const READY_ACTIONS = CITIZEN_ACTIONS.filter((action) => action.ready && !action.quiet);
/** Basic possession buttons in the phone life bar. */
const PAGE_ACTIONS = READY_ACTIONS.filter((action) => action.page !== false);
/** Extra ready actions behind the phone life bar's More panel; desktop uses their keys. */
const MORE_ACTIONS = READY_ACTIONS.filter((action) => action.page === false);
const ACTION_KEYS = { work: 'KeyG', socialize: 'KeyR', build: 'KeyB', trade: 'KeyT', steal: 'KeyX', campaign: 'KeyC', vote: 'KeyV', vocation: 'KeyN', befriend: 'KeyO', theft: 'KeyZ', burglary: 'KeyU' };
const actionInputs = {};
for (const action of READY_ACTIONS) {
  if (ACTION_KEYS[action.id]) actionInputs['action-' + action.id] = { keys: [ACTION_KEYS[action.id]] };
}
const input = createInput({
  moveX: { axis: { negative: ['KeyA', 'ArrowLeft'], positive: ['KeyD', 'ArrowRight'], gamepadAxis: 0 } },
  moveY: { axis: { negative: ['KeyS', 'ArrowDown'], positive: ['KeyW', 'ArrowUp'], gamepadAxis: 1 } },
  possess: { keys: ['KeyE'], gamepadButtons: [0] },
  interact: { keys: ['KeyF'], gamepadButtons: [1] },
  cycle: { keys: ['Tab', 'KeyQ'], gamepadButtons: [4] },
  bless: { keys: ['Digit1'] },
  harvest: { keys: ['Digit2'] },
  meteor: { keys: ['Digit3'] },
  rain: { keys: ['Digit4'] },
  ...actionInputs,
}, { focusHint: false });
const canvas = renderer.domElement;
canvas.style.touchAction = 'none';

let sim = createInitialState();
const commandQueue = [];
let simAcc = 0;
let resumeSpeed = sim.speed || 1;
let paintLatched = false;
let aimClient = null;
/** @type {object[]} */
let pendingEdges = [];
let introLeave = 0;
let lastEvent = 'The world sleeps before its first dawn.';
let flashAmt = 0, toastTime = 0, bigTime = 0;
let seenMode = sim.mode;
let seenSelected = 0;
let audioReady = false, musicLoaded = false, musicStarted = false, audio = null, music = null;
const sfx = {};

const ui = {
  hud: $('hud'), intro: $('intro'), introLeave: 0,
  eraName: $('era-name'), eraSub: $('era-sub'), eraFill: $('era-fill'), eraPct: $('era-pct'),
  pop: $('stat-pop'), food: $('stat-food'), faith: $('stat-faith'),
  clockChip: $('clock-chip'), clockText: $('clock-text'), dayText: $('day-text'), skyPill: $('sky-pill'), skyText: $('sky-text'),
  card: $('card'), orb: $('card-orb'), cardName: $('card-name'), cardRole: $('card-role'), cardStatus: $('card-status'),
  cardMoodFill: $('card-mood-fill'), cardMoodText: $('card-mood-text'), cardHint: $('card-hint'),
  armed: $('armed'), armedText: $('armed-text'), chronicle: $('chronicle'), chronText: $('chron-text'), taskStrip: $('task-strip'),
  chronToggle: $('chron-toggle'), chronLog: $('chron-log'), chronList: $('chron-list'), chronCount: $('chron-count'),
  storyBtn: $('story-btn'), storyPanel: $('story-panel'), storyTitle: $('story-title'), storySub: $('story-sub'), storyList: $('story-list'), storyClose: $('story-close'),
  assumeBtn: $('assume-btn'),
  toast: $('toast'), bigtoast: $('bigtoast'), bigKicker: document.querySelector('#bigtoast .bt-kicker'), bigTitle: document.querySelector('#bigtoast .bt-title'), bigSub: document.querySelector('#bigtoast .bt-sub'),
  flash: $('flash'),
};
const powerEls = {};
const categoryOf = {};
const CATEGORY_COLOR = { miracles: 0xffd98a, nature: 0xb6ff8a, wrath: 0xff9a5c, tools: 0x8fdfff, land: 0xb6e28a };
let activeCategory = POWER_CATEGORIES[0] ? POWER_CATEGORIES[0].id : 'miracles';
const POWER_KEYS = { bless: '1', harvest: '2', meteor: '3', rain: '4' };
/** View-only god task armed by the Tasks buttons; a tap queues one `task` command. */
let armedTask = null;
const taskEls = {};
const taskChips = {};
function showCategory(id) {
  activeCategory = id;
  document.querySelectorAll('#power-tabs [data-cat]').forEach((tab) => {
    tab.classList.toggle('on', tab.dataset.cat === id);
  });
  for (const name of POWER_LIST) {
    const el = powerEls[name];
    if (!el) continue;
    el.root.classList.toggle('is-hidden', categoryOf[name] !== id);
  }
  for (const kind of TASK_LIST) {
    const el = taskEls[kind];
    if (!el) continue;
    const def = TASK_RULES.tasks[kind];
    const locked = (Number.isFinite(sim.eraIndex) ? sim.eraIndex : 0) < ((def && def.minEra) || 0);
    el.classList.toggle('is-hidden', el.dataset.cat !== id || locked);
  }
}
function buildPowerbar() {
  const tabs = $('power-tabs');
  const powers = $('powers');
  if (!tabs || !powers) return;
  for (const cat of POWER_CATEGORIES) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'tab';
    tab.dataset.cat = cat.id;
    tab.textContent = cat.label;
    tab.addEventListener('click', () => showCategory(cat.id));
    tabs.appendChild(tab);
    for (const name of cat.powers) {
      categoryOf[name] = cat.id;
      const def = POWERS[name];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'power';
    button.dataset.power = name;
    button.dataset.cat = categoryOf[name] || '';
    const key = POWER_KEYS[name] ? '<span class="pk">' + POWER_KEYS[name] + '</span>' : '';
    button.innerHTML = key + '<span class="pn">' + def.label + '</span><span class="pf">' + (def.faithCost || 0) + '</span><span class="pc"><i></i></span>';
    button.addEventListener('click', () => {
      armedTask = null;
      if (categoryOf[name]) showCategory(categoryOf[name]);
      queue({ type: 'arm', power: name });
    });
    powers.appendChild(button);
      powerEls[name] = { root: button, fill: button.querySelector('.pc i') };
    }
  }
  const taskCat = TASK_LIST.length ? (TASK_RULES.tasks[TASK_LIST[0]].category || 'tools') : 'tools';
  for (const kind of TASK_LIST) {
    const def = TASK_RULES.tasks[kind];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'task-arm is-hidden';
    button.dataset.task = kind;
    button.dataset.cat = def.category || taskCat;
    const costKeys = Object.keys(def.cost || {}).filter((key) => (def.cost[key] || 0) > 0);
    const costText = costKeys.length ? costKeys.map((key) => def.cost[key] + key[0]).join(' ') : 'free';
    button.title = costKeys.length ? 'Cost: ' + costKeys.map((key) => def.cost[key] + ' ' + key).join(', ') : 'No material cost';
    button.innerHTML = '<span class="pn">' + def.label + '</span><span class="pf">' + costText + '</span>';
    button.addEventListener('click', () => {
      showCategory(def.category || taskCat);
      const era = Number.isFinite(sim.eraIndex) ? sim.eraIndex : 0;
      if (era < (def.minEra || 0)) {
        const later = ERAS[def.minEra || 0];
        showToast(def.label + ' opens in the ' + (later ? later.name : 'later') + ' Age');
        return;
      }
      if (armedTask === kind) { armedTask = null; showToast(def.label + ' set aside'); return; }
      armedTask = kind;
      if (sim.armedPower) queue({ type: 'arm', power: null });
      showToast(def.hint);
    });
    powers.appendChild(button);
    taskEls[kind] = button;
  }
  document.querySelectorAll('#speedbar [data-speed]').forEach((button) => {
    button.addEventListener('click', () => {
      const multiplier = Number(button.dataset.speed);
      if (multiplier === 0) { if (sim.speed !== 0) resumeSpeed = sim.speed; }
      else resumeSpeed = multiplier;
      queue({ type: 'setSpeed', multiplier });
    });
  });
  document.querySelectorAll('#brushbar [data-brush]').forEach((button) => {
    button.addEventListener('click', () => queue({ type: 'setBrush', size: button.dataset.brush }));
  });
  const hand = $('hand-btn');
  if (hand) hand.addEventListener('click', () => { armedTask = null; queue({ type: 'arm', power: null }); });
  const gfx = $('gfx-select');
  if (gfx) {
    gfx.value = quality.pref || 'auto';
    gfx.addEventListener('change', () => {
      writeGraphicsPref(gfx.value);
      location.reload();
    });
  }
  showCategory(activeCategory);
}
const DOCK_STORE = 'aether-dock-collapsed';
function phoneDock() {
  return window.matchMedia('(max-width: 700px), (max-height: 480px) and (max-width: 940px)').matches;
}
function setDockCollapsed(collapsed) {
  document.body.classList.toggle('dock-collapsed', !!collapsed);
  const toggle = $('dock-toggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggle.setAttribute('aria-label', collapsed ? 'Show controls' : 'Hide controls');
  }
  try { localStorage.setItem(DOCK_STORE, collapsed ? '1' : '0'); } catch (e) { /* ignore */ }
}
function bindDock() {
  const toggle = $('dock-toggle');
  if (!toggle) return;
  let collapsed = false;
  try { collapsed = localStorage.getItem(DOCK_STORE) === '1'; } catch (e) { collapsed = false; }
  if (!phoneDock()) collapsed = false;
  setDockCollapsed(collapsed);
  toggle.addEventListener('click', () => {
    setDockCollapsed(!document.body.classList.contains('dock-collapsed'));
  });
}
bindDock();
buildPowerbar();
function setText(el, v) { if (el && el.__t !== v) { el.__t = v; el.textContent = v; } }
function queue(command) { commandQueue.push(command); }
function citizenById(id) {
  if (!id) return null;
  for (const c of sim.citizens) if (c.id === id) return c;
  return null;
}
function selectedCitizen() { return citizenById(sim.selectedId); }
function possessedCitizen() { return citizenById(sim.possessedId); }

const cam = {
  god: { yaw: 0.55, pitch: 0.62, dist: 150, focus: new THREE.Vector3(4, 2, 4) },
  close: { yaw: 0.55, pitch: 0.28, dist: 5.8 },
  pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false, fov: 48, userZoomed: false,
};
const tmpFocus = new THREE.Vector3(), tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3(), tmpNdc = new THREE.Vector2(), tmpV = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.985, 1, 72),
  new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
);
aimRing.rotation.x = -Math.PI / 2;
aimRing.visible = false;
aimRing.frustumCulled = false;
aimRing.renderOrder = 5;
scene.add(aimRing);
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
  bloom.setSize(L.w, L.h);
  syncGodStick();
});
function orbitOffset(yaw, pitch, dist, out) {
  const cp = Math.cos(pitch);
  out.set(Math.sin(yaw) * cp * dist, Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist);
  return out;
}
function updateCamera(dt) {
  const L = lastLayout = layoutInfo();
  const narrow = L.narrow;
  let fovTarget = 48;
  if (sim.phase === 'intro') {
    tmpFocus.set(0, 10, -2);
    orbitOffset(0.55 + sim.elapsed * 0.04, narrow ? 0.68 : 0.48, narrow ? 250 : 150, tmpPos).add(tmpFocus);
    tmpLook.copy(tmpFocus); fovTarget = narrow ? 62 : 48;
    cam.pos.copy(tmpPos); cam.look.copy(tmpLook);
  } else if (sim.mode === 'god') {
    const g = cam.god;
    // Aim at the sky-isle surface when the focus sits over one, else the ground.
    const skyIndex = world.skyIsleIndexAt(g.focus.x, g.focus.z);
    const focusY = skyIndex >= 0 ? world.skySurfaceAt(skyIndex, g.focus.x, g.focus.z) : world.groundHeight(g.focus.x, g.focus.z);
    tmpFocus.set(g.focus.x, focusY + 1.6, g.focus.z);
    orbitOffset(g.yaw, g.pitch, g.dist, tmpPos).add(tmpFocus);
    tmpLook.copy(tmpFocus); fovTarget = narrow ? 62 : 48;
    const k = 1 - Math.exp(-dt * 5.4);
    cam.pos.lerp(tmpPos, k); cam.look.lerp(tmpLook, k);
  } else {
    const c = sim.mode === 'possess' ? possessedCitizen() : selectedCitizen();
    if (c) {
      const cl = cam.close;
      tmpFocus.set(c.x, c.y + 1.28, c.z);
      orbitOffset(cl.yaw, cl.pitch, cl.dist, tmpPos).add(tmpFocus);
      tmpLook.set(c.x, c.y + 1.22, c.z); fovTarget = narrow ? 66 : 52;
      const k = 1 - Math.exp(-dt * 6.2);
      cam.pos.lerp(tmpPos, k); cam.look.lerp(tmpLook, k);
    } else {
      sim.mode = 'god';
      sim.selectedId = 0;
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
function noteCamera() {
  const mode = sim.mode;
  const sel = sim.selectedId;
  if (mode === 'possess' && seenMode !== 'possess') {
    if (seenMode === 'god') cam.close.yaw = cam.god.yaw;
    cam.close.pitch = lastLayout.narrow ? 0.34 : 0.28;
    cam.close.dist = lastLayout.narrow ? 4.8 : 5.4;
  } else if (seenMode === 'possess' && mode === 'watch') {
    cam.close.dist = lastLayout.narrow ? 5.4 : 6.2;
    cam.close.pitch = lastLayout.narrow ? 0.36 : 0.32;
  } else if (mode === 'watch' && (seenMode !== 'watch' || sel !== seenSelected)) {
    cam.close.yaw = cam.god.yaw;
    cam.close.pitch = lastLayout.narrow ? 0.34 : 0.3;
    cam.close.dist = lastLayout.narrow ? 4.9 : 5.8;
  }
  seenMode = mode;
  seenSelected = sel;
}

const CHRON_CAP = 50;
const chronEntries = [];
let chronUnread = 0;
let chronOpen = false;
function paintChronCount() {
  const badge = ui.chronCount;
  if (!badge) return;
  if (chronUnread > 0 && !chronOpen) {
    badge.hidden = false;
    badge.textContent = chronUnread > CHRON_CAP ? CHRON_CAP + '+' : String(chronUnread);
  } else {
    badge.hidden = true;
    badge.textContent = '';
  }
}
function renderChronicle() {
  const list = ui.chronList;
  if (!list) return;
  list.replaceChildren();
  for (let i = 0; i < chronEntries.length; i++) {
    const entry = chronEntries[i];
    const li = document.createElement('li');
    if (i === 0) li.className = 'is-latest';
    const when = document.createElement('span');
    when.className = 'chron-when';
    when.textContent = entry.stamp;
    const line = document.createElement('span');
    line.className = 'chron-line';
    line.textContent = entry.text;
    li.append(when, line);
    list.appendChild(li);
  }
}
function setChronicleOpen(open) {
  chronOpen = !!open;
  if (ui.chronicle) {
    ui.chronicle.classList.toggle('is-collapsed', !chronOpen);
    ui.chronicle.classList.toggle('is-open', chronOpen);
  }
  if (ui.chronToggle) ui.chronToggle.setAttribute('aria-expanded', chronOpen ? 'true' : 'false');
  if (ui.chronLog) ui.chronLog.hidden = !chronOpen;
  if (chronOpen) chronUnread = 0;
  paintChronCount();
}
function recordChronicle(text) {
  const ci = clockInfo(sim.tod);
  chronEntries.unshift({ text, stamp: 'Day ' + sim.day + ' · ' + ci.name });
  if (chronEntries.length > CHRON_CAP) chronEntries.length = CHRON_CAP;
  if (!chronOpen) chronUnread += 1;
  renderChronicle();
  paintChronCount();
}
function say(text, opts = {}) {
  lastEvent = text;
  recordChronicle(text);
  setText(ui.chronText, text);
  ui.chronicle.classList.remove('pulse'); void ui.chronicle.offsetWidth; ui.chronicle.classList.add('pulse');
  if (opts.toast) showToast(text, opts.tone);
}
chronEntries.push({ text: 'The world sleeps before its first dawn.', stamp: 'Day 1 · Morning' });
renderChronicle();
setChronicleOpen(false);
if (ui.chronToggle) ui.chronToggle.addEventListener('click', (e) => { e.stopPropagation(); setChronicleOpen(!chronOpen); });
let storyOpen = false;
let storyKey = '';
function renderStory() {
  const panel = ui.storyPanel;
  if (!panel) return;
  const c = sim.phase === 'playing' ? (possessedCitizen() || selectedCitizen()) : null;
  if (!c && storyOpen) { storyOpen = false; storyKey = ''; }
  if (panel.hidden === storyOpen) panel.hidden = !storyOpen;
  if (ui.storyBtn && ui.storyBtn.__exp !== storyOpen) {
    ui.storyBtn.__exp = storyOpen;
    ui.storyBtn.setAttribute('aria-expanded', storyOpen ? 'true' : 'false');
  }
  if (!storyOpen || !c) return;
  const ledger = Array.isArray(sim.history) ? sim.history : [];
  const lastSeq = ledger.length ? ledger[ledger.length - 1].seq : 0;
  const key = c.id + '|' + c.name + '|' + c.role + '|' + Math.floor(c.age) + '|' + ledger.length + '|' + lastSeq + '|' + (c.civId || '') + '|' + Math.round(reputationOf(c));
  if (key === storyKey) return;
  storyKey = key;
  const story = citizenStory(sim, c.id, 24);
  const tribe = c.civId && Array.isArray(sim.civs) ? sim.civs.find((row) => row.id === c.civId) : null;
  setText(ui.storyTitle, c.name);
  setText(ui.storySub, (story.role || c.role) + (tribe ? ' of ' + tribe.name : '') + ' · Age ' + Math.floor(c.age) + ' · Standing ' + Math.round(reputationOf(c)));
  const list = ui.storyList;
  if (!list) return;
  list.replaceChildren();
  if (!story.rows.length) {
    const li = document.createElement('li');
    li.className = 'story-empty';
    li.textContent = 'No deeds are written yet. Act in the world and their story will grow.';
    list.appendChild(li);
    return;
  }
  for (let i = story.rows.length - 1; i >= 0; i--) {
    const row = story.rows[i];
    const li = document.createElement('li');
    const when = document.createElement('span');
    when.className = 'story-when';
    const label = row.kind === 'birth' ? 'Born' : row.kind === 'era' ? 'New age' : row.kind === 'milestone' ? 'Milestone' : row.path && !row.personal ? 'Tribe' : row.personal ? 'Deed' : 'World';
    when.textContent = 'Day ' + row.day + ' · ' + label;
    const line = document.createElement('span');
    line.className = 'story-line';
    line.textContent = row.text;
    li.append(when, line);
    list.appendChild(li);
  }
}
function setStoryOpen(open) {
  storyOpen = !!open;
  storyKey = '';
  renderStory();
}
if (ui.storyBtn) ui.storyBtn.addEventListener('click', (e) => { e.stopPropagation(); setStoryOpen(!storyOpen); });
if (ui.storyClose) ui.storyClose.addEventListener('click', (e) => { e.stopPropagation(); setStoryOpen(false); });
function showToast(text) {
  setText(ui.toast, text); ui.toast.classList.add('show'); toastTime = 2.8;
}
function bigToast(title, sub, tone = 'gold', dur = 3.4, kicker = 'A new age') {
  ui.bigtoast.className = 'bigtoast ' + tone;
  setText(ui.bigKicker, kicker); setText(ui.bigTitle, title); setText(ui.bigSub, sub);
  void ui.bigtoast.offsetWidth; ui.bigtoast.classList.add('show'); bigTime = dur;
}
function flash(hex, amt) { ui.flash.style.background = hex; flashAmt = Math.max(flashAmt, amt); ui.flash.style.opacity = flashAmt.toFixed(3); }

try { audio = typeof createAudio === 'function' ? createAudio() : null; } catch (e) { audio = null; }
async function loadAudioAssets() {
  if (!audio) return;
  try { music = await audio.load('assets/theme.mp3'); musicLoaded = !!music; } catch (e) { music = null; }
  const files = { bless: 'assets/bless.mp3', meteor: 'assets/meteor.mp3', sky: 'assets/skyopen.mp3', gather: 'assets/gather.mp3' };
  for (const key of Object.keys(files)) { try { sfx[key] = await audio.load(files[key]); } catch (e) { /* optional */ } }
  audioReady = musicLoaded || Object.keys(sfx).length > 0;
  if (sim.phase === 'playing') startMusic();
}
function startMusic() { if (!music || musicStarted) return; musicStarted = true; try { music.play({ loop: true }); } catch (e) { /* needs a gesture */ } }
function playSound(key) { const s = sfx[key]; if (!s) return; try { s.play(); } catch (e) { /* ignore */ } }

const FLASH = {
  bless: ['#ffd98a', 0.24],
  harvest: ['#c4ff9a', 0.16],
  meteor: ['#ff9a5c', 0.55],
  rain: ['#8fe6ff', 0.12],
  lightning: ['#e7f7ff', 0.62],
  inspire: ['#ffe3a4', 0.28],
  new_life: ['#c8ffb0', 0.26],
  quake: ['#e7d2b0', 0.34],
  shift_sky: ['#9ad8ff', 0.3],
  calm: ['#b7fff0', 0.18],
  blight: ['#c9b6ff', 0.22],
  sky: ['#a9f4ff', 0.22],
  'sky-soft': ['#a9f4ff', 0.2],
  offer: ['#ffe3ad', 0.2],
};
function playFx(ev) {
  if (ev.kind === 'bless') fx.bless(ev.x, ev.z);
  else if (ev.kind === 'harvest') fx.harvest(ev.x, ev.z);
  else if (ev.kind === 'meteor') fx.count('meteor');
  else if (ev.kind === 'meteor-impact') fx.impactVisual(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'rain') fx.count('rain');
  else if (ev.kind === 'lightning') fx.lightning(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'inspire') fx.inspire(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'new_life') fx.newLife(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'quake') fx.quake(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'shift_sky') fx.shiftSky(ev.x, ev.z);
  else if (ev.kind === 'calm') fx.calm(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'magnet') fx.magnet(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'blight') fx.blight(ev.x, ev.z, ev.radius);
  else if (ev.kind === 'clash') fx.burst(ev.x, (world.groundHeight(ev.x, ev.z) || 0) + 0.8, ev.z, fx.PAL.dust, 16, { speed: 3.2, up: 2.2, life: 0.7, gravity: 2.4, spread: 0.8 });
  else if (ev.kind === 'wildfire') fx.burst(ev.x, world.groundHeight(ev.x, ev.z) + 0.6, ev.z, fx.PAL.meteor, 22, { speed: 2.4, up: 3.4, life: 0.9, gravity: -0.2, spread: 1.2 });
  else if (ev.kind === 'disaster-quake') fx.quake(ev.x, ev.z, ev.radius || 12);
  else if (ev.kind === 'wildfire-out') fx.burst(ev.x, world.groundHeight(ev.x, ev.z) + 0.5, ev.z, fx.PAL.cyan, 12, { speed: 1.6, up: 1.4, life: 0.7, gravity: 0.4, spread: 1 });
  else if (ev.kind === 'pickup' || ev.kind === 'talk') fx.pickup(ev.x, ev.y, ev.z);
  else if (ev.kind === 'sky-return') {
    fx.addRing(ev.x, ev.y + 0.4, ev.z, 0.6, 4.4, 0x8ff4ff, 0.8);
    fx.burst(ev.x, ev.y + 1.2, ev.z, fx.PAL.sky, 24, { speed: 3.2, up: 3.0, life: 1.3, gravity: -0.4, spread: 0.8 });
  } else if (ev.kind === 'sky-arrive') {
    fx.addRing(ev.x, ev.y + 0.35, ev.z, 0.6, 5.0, 0x8ff4ff, 0.85);
    fx.burst(ev.x, ev.y + 1.3, ev.z, fx.PAL.sky, 30, { speed: 3.6, up: 3.6, life: 1.4, gravity: -0.5, spread: 0.9 });
  } else if (ev.kind === 'offer') {
    fx.bless(ev.altarX, ev.altarZ);
    fx.addRing(ev.x, ev.y + 0.4, ev.z, 0.5, 3.0, 0xffd98a, 0.7);
  } else if (ev.kind === 'altar-wait') fx.addRing(ev.x, ev.y + 0.3, ev.z, 0.7, 3.4, 0x8ff4ff, 0.75);
  else if (ev.kind === 'skyport-asleep') fx.addRing(ev.x, ev.y + 0.5, ev.z, 0.6, 4.0, 0x8ff4ff, 0.7);
}
function openSky() {
  world.setSkyOpen(true);
  fx.skyReveal(world.islandWorldPositions());
  if (sim.mode === 'god') {
    const narrow = lastLayout.narrow;
    const openIndex = (sim.skyIslesOpen || []).findIndex(Boolean);
    const def = ISLAND_DEFS[openIndex >= 0 ? openIndex : 0] || ISLAND_DEFS[0];
    // The sky isles sit far out from the main island. Snap the view to the
    // first one; the god camera pans freely from there with the sky open.
    cam.god.focus.set(def.x, 8, def.z);
    cam.god.yaw = Math.atan2(def.x, def.z);
    cam.god.pitch = narrow ? 0.82 : 0.62;
    cam.god.dist = narrow ? 300 : 220;
    cam.userZoomed = false;
  }
  playSound('sky'); flash('#a9f4ff', 0.36);
  bigToast('The Sky Opens', 'Four floating isles rise far beyond the coast — the Skyport awakens', 'sky', 4.6, 'Bronze Age');
  say('The sky opens — far isles rise beyond the coast. Pan to them, or assume a life and ride the Skyport');
}
function applyEraEvent(ev) {
  world.refreshEra(ev.eraIndex);
  if (ev.openedSky) { openSky(); return; }
  const far = ev.eraIndex === ERAS.length - 1;
  bigToast(ev.name + ' Age', ev.sub, 'gold', 3.6, far ? 'The far horizon' : 'A new age dawns');
  say(ev.name + ' Age begins — ' + ev.sub);
  flash('#ffe3ad', 0.2);
}
function applyMilestoneEvent(ev) {
  if (ev.index === 0) say(ev.eraName + ' Age deepens — a quarter of the way to ' + ev.nextEraName);
  else if (ev.index === 1) say('Halfway through the ' + ev.eraName + ' Age — the people grow restless for more');
  else if (ev.index === 2) say('The ' + ev.eraName + ' Age nears its zenith — ' + ev.nextEraName + ' lies close');
}
function beginView() {
  ui.intro.classList.add('is-leaving');
  introLeave = 0.75;
  ui.hud.classList.remove('is-hidden');
  cam.god.yaw = 0.55;
  cam.god.pitch = lastLayout.narrow ? 0.84 : 0.62;
  cam.god.dist = lastLayout.narrow ? 230 : 150;
  cam.god.focus.set(lastLayout.narrow ? 0 : 4, 2, lastLayout.narrow ? 6 : 4);
  startMusic();
}
function applyViewEvent(ev) {
  if (!ev) return;
  if (ev.type === 'era') applyEraEvent(ev);
  else if (ev.type === 'milestone') applyMilestoneEvent(ev);
  else if (ev.type === 'chronicle') say(ev.text, ev.toast ? { toast: true } : {});
  else if (ev.type === 'toast') showToast(ev.text);
  else if (ev.type === 'big') bigToast(ev.title, ev.sub, ev.tone || 'gold', ev.dur, ev.kicker);
  else if (ev.type === 'flash') { const pair = FLASH[ev.kind]; if (pair) flash(pair[0], pair[1]); }
  else if (ev.type === 'sound') playSound(ev.name);
  else if (ev.type === 'fx') playFx(ev);
  else if (ev.type === 'birth') {
    showToast(ev.name + ' is born into the ' + ev.eraName + ' Age');
    say(ev.name + ' joins the isle as a ' + ev.role);
  } else if (ev.type === 'began') beginView();
}
function progressPct() { return clamp(sim.progress / ERAS[sim.eraIndex].need, 0, 1); }

function pickCitizen(lx, ly, w, h) {
  const radius = sim.mode === 'god' ? (touchDevice ? 46 : 26) : (touchDevice ? 54 : 34);
  let best = null, bestD = radius;
  for (const c of sim.citizens) {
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
function nearestCitizenId() {
  let bd = 1e9;
  let best = null;
  for (const k of sim.citizens) {
    const d = Math.hypot(k.x - cam.god.focus.x, k.z - cam.god.focus.z);
    if (d < bd) { bd = d; best = k; }
  }
  return best ? best.id : 0;
}
function cycleCommand() {
  if (sim.phase !== 'playing') return null;
  if (sim.mode === 'possess') { showToast('Return to watching first — press Assume again'); return null; }
  const list = sim.citizens;
  if (!list.length) return null;
  const idx = list.findIndex((c) => c.id === sim.selectedId);
  return { type: 'pick', citizenId: list[(idx + 1) % list.length].id };
}
function watchCommand() {
  if (sim.phase !== 'playing' || sim.mode === 'possess') return null;
  if (sim.mode === 'watch' && citizenById(sim.selectedId)) return null;
  const id = citizenById(sim.selectedId) ? sim.selectedId : nearestCitizenId();
  if (!id) return null;
  return { type: 'pick', citizenId: id };
}
function assumeCommand() {
  if (sim.phase !== 'playing') return null;
  if (sim.mode === 'possess' && sim.possessedId) return { type: 'release' };
  const id = citizenById(sim.selectedId) ? sim.selectedId : nearestCitizenId();
  if (!id) return null;
  return { type: 'possess', citizenId: id };
}
function actCommand(actionId) {
  if (sim.phase !== 'playing' || sim.mode !== 'possess' || !sim.possessedId) return null;
  return { type: 'act', citizenId: sim.possessedId, action: actionId };
}
function setMoreOpen(open) {
  const panel = $('act-more-panel');
  const toggle = $('act-more-btn');
  if (!panel || !toggle) return;
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  toggle.textContent = open ? 'Less' : 'More';
}
function bindLifeBar() {
  const watch = $('watch-btn');
  const assume = $('assume-btn');
  const next = $('next-btn');
  const gather = $('gather-btn');
  if (watch) watch.addEventListener('click', () => { const cmd = watchCommand(); if (cmd) queue(cmd); });
  if (assume) assume.addEventListener('click', () => { const cmd = assumeCommand(); if (cmd) queue(cmd); });
  if (next) next.addEventListener('click', () => { const cmd = cycleCommand(); if (cmd) queue(cmd); });
  if (gather) gather.addEventListener('click', () => { if (sim.phase === 'playing' && sim.mode === 'possess') queue({ type: 'interact' }); });
  // One button per basic ready action from `data/actions.json`. The phone life bar shows
  // them only while the player possesses a citizen. The other ready actions sit in the
  // More panel so the basic row stays narrow on a phone.
  const lifeBar = $('life-bar');
  if (lifeBar) {
    for (const action of PAGE_ACTIONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'act-' + action.id;
      button.className = 'act-btn';
      button.dataset.action = action.id;
      button.textContent = action.label;
      button.addEventListener('click', () => { const cmd = actCommand(action.id); if (cmd) queue(cmd); });
      lifeBar.appendChild(button);
    }
    if (MORE_ACTIONS.length) {
      const panel = document.createElement('div');
      panel.id = 'act-more-panel';
      panel.className = 'act-more-panel';
      panel.hidden = true;
      for (const action of MORE_ACTIONS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'act-more-' + action.id;
        button.className = 'act-more-action';
        button.dataset.action = action.id;
        button.textContent = action.label;
        button.addEventListener('click', () => {
          const cmd = actCommand(action.id);
          if (cmd) queue(cmd);
          setMoreOpen(false);
        });
        panel.appendChild(button);
      }
      const more = document.createElement('button');
      more.type = 'button';
      more.id = 'act-more-btn';
      more.className = 'act-more-btn';
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-controls', 'act-more-panel');
      more.textContent = 'More';
      more.addEventListener('click', () => setMoreOpen(panel.hidden));
      lifeBar.appendChild(more);
      lifeBar.appendChild(panel);
    }
  }
}
bindLifeBar();

const pointers = new Map();
let dragInfo = null;
const pinch = { d0: 0, cam0: 0, a0: 0, yaw0: 0, mx: 0, mz: 0, midX: 0, midY: 0 };
function ptDist() { const a = Array.from(pointers.values()); return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }
function ptAngle() { const a = Array.from(pointers.values()); return Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x); }
function ptMid() {
  const a = Array.from(pointers.values());
  return { x: (a[0].x + a[1].x) * 0.5, y: (a[0].y + a[1].y) * 0.5 };
}
function orbitBy(dx, dy) {
  if (sim.phase !== 'playing') return;
  // Phone drags cover fewer pixels, so the same finger travel turns the camera farther.
  const touch = lastLayout.narrow ? 1.28 : 1;
  if (sim.mode === 'god') {
    cam.god.yaw -= dx * 0.0074 * touch;
    cam.god.pitch = clamp(cam.god.pitch + dy * 0.0048 * touch, 0.34, 1.36);
  } else {
    cam.close.yaw -= dx * 0.0072 * touch;
    cam.close.pitch = clamp(cam.close.pitch + dy * 0.0046 * touch, 0.05, 1.05);
  }
}
function clampGodFocus() {
  if (!sim.skyOpen) {
    const q = world.clampToIsland(cam.god.focus.x, cam.god.focus.z, 5);
    cam.god.focus.x = q.x;
    cam.god.focus.z = q.z;
    return;
  }
  let reach = 180;
  const open = sim.skyIslesOpen || [];
  const isles = world.islandWorldPositions();
  for (let i = 0; i < isles.length; i++) {
    if (open.length && !open[i]) continue;
    const isle = isles[i];
    reach = Math.max(reach, Math.hypot(isle.x, isle.z) + isle.r + 28);
  }
  const r = Math.hypot(cam.god.focus.x, cam.god.focus.z);
  if (r > reach) {
    cam.god.focus.x *= reach / r;
    cam.god.focus.z *= reach / r;
  }
}
function panGod(mx, my, frameDt) {
  const yaw = cam.god.yaw;
  const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
  const sp = 18 + cam.god.dist * 0.28;
  cam.god.focus.x += (rxD * mx + fxD * my) * sp * frameDt;
  cam.god.focus.z += (rzD * mx + fzD * my) * sp * frameDt;
  clampGodFocus();
}
function syncGodStick() {
  const play = document.body.dataset.play;
  const armed = !!sim.armedPower || !!armedTask;
  document.body.classList.toggle('power-armed', armed && play === 'god');
  if (armed && play === 'god') {
    input.simulate('moveX', 0);
    input.simulate('moveY', 0);
  }
  if (play !== 'god') {
    document.documentElement.style.removeProperty('--god-stick-bottom');
    return;
  }
  const dock = document.querySelector('.dock');
  const stage = document.querySelector('.stage');
  const stick = document.querySelector('.ak-stick');
  const dockBox = dock ? dock.getBoundingClientRect() : null;
  const stageBox = stage ? stage.getBoundingClientRect() : null;
  const stickH = stick && stick.getBoundingClientRect().height > 8 ? stick.getBoundingClientRect().height : 96;
  const landscape = window.innerHeight <= 480 && window.innerWidth <= 940;
  if (landscape) {
    document.documentElement.style.setProperty('--god-stick-bottom', 'calc(env(safe-area-inset-bottom, 0px) + 8px)');
    return;
  }
  let lift = dockBox && dockBox.height > 8 ? Math.ceil(window.innerHeight - dockBox.top + 12) : 18;
  const life = document.getElementById('life-bar');
  const lifeBox = life ? life.getBoundingClientRect() : null;
  if (stageBox && stageBox.height > 8) {
    const minLift = Math.ceil(window.innerHeight - stageBox.bottom + 8);
    const maxLift = Math.floor(window.innerHeight - stageBox.top - stickH - 6);
    lift = Math.max(minLift, 8);
    if (maxLift >= minLift) lift = Math.min(lift, maxLift);
    else lift = Math.max(8, Math.min(minLift, maxLift));
  }
  if (lifeBox && lifeBox.height > 8) {
    const clearLife = Math.ceil(window.innerHeight - lifeBox.top + 8);
    lift = Math.max(lift, clearLife);
  }
  document.documentElement.style.setProperty('--god-stick-bottom', lift + 'px');
}
function rememberAim(e) {
  const r = canvas.getBoundingClientRect();
  aimClient = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
}
function paintAt(lx, ly, w, h) {
  if (!sim.armedPower || sim.phase !== 'playing' || paintLatched) return false;
  const def = POWERS[sim.armedPower];
  if (!def) return false;
  if ((sim.cooldowns[sim.armedPower] || 0) > 0.02) return false;
  if ((def.faithCost || 0) > 0 && sim.faith + 1e-6 < def.faithCost) return false;
  const gp = groundPointAt(lx, ly, w, h);
  if (!gp) return false;
  paintLatched = true;
  queue({ type: 'cast', power: sim.armedPower, x: gp.x, z: gp.z });
  return true;
}
function taskAt(lx, ly, w, h) {
  if (!armedTask || sim.phase !== 'playing' || paintLatched) return false;
  const gp = groundPointAt(lx, ly, w, h);
  if (!gp) return false;
  paintLatched = true;
  queue({ type: 'task', kind: armedTask, x: gp.x, z: gp.z });
  return true;
}
function updateAimRing() {
  if (!aimClient || sim.phase !== 'playing' || (!sim.armedPower && !armedTask)) {
    aimRing.visible = false;
    return;
  }
  const gp = groundPointAt(aimClient.x, aimClient.y, aimClient.w, aimClient.h);
  if (!gp) { aimRing.visible = false; return; }
  if (armedTask) {
    const def = TASK_RULES.tasks[armedTask];
    aimRing.scale.setScalar(def && def.siteRadius ? def.siteRadius : 4);
    aimRing.material.color.setHex(CATEGORY_COLOR[(def && def.category) || 'tools'] || 0x8fdfff);
  } else {
    const radius = powerRadius(sim.armedPower, sim.brush);
    aimRing.scale.setScalar(radius > 0 ? radius : 2.2);
    aimRing.material.color.setHex(CATEGORY_COLOR[categoryOf[sim.armedPower]] || 0xffd98a);
  }
  aimRing.position.set(gp.x, world.groundHeight(gp.x, gp.z) + 0.2, gp.z);
  aimRing.visible = true;
}
function handleTap(lx, ly, w, h, button) {
  if (sim.phase !== 'playing') return;
  if (button === 2) {
    if (sim.armedPower) queue({ type: 'arm', power: sim.armedPower });
    else if (armedTask) {
      const def = TASK_RULES.tasks[armedTask];
      armedTask = null;
      showToast((def ? def.label : 'Task') + ' set aside');
    } else queue({ type: 'tap', x: 0, z: 0, button: 2 });
    return;
  }
  if (sim.armedPower) {
    paintAt(lx, ly, w, h);
    return;
  }
  if (armedTask) {
    taskAt(lx, ly, w, h);
    return;
  }
  const hit = pickCitizen(lx, ly, w, h);
  if (hit) { queue({ type: 'pick', citizenId: hit.id }); return; }
  const gp = groundPointAt(lx, ly, w, h);
  if (!gp || sim.mode === 'possess') return;
  // With the sky open the god camera moves further, so a tap may set the focus
  // far from the main isle. Watch-mode taps still land on the main isle.
  const q = sim.mode === 'god' && sim.skyOpen ? { x: gp.x, z: gp.z } : world.clampToIsland(gp.x, gp.z, 7);
  if (sim.mode === 'watch') {
    queue({ type: 'tap', x: q.x, z: q.z });
    cam.god.focus.set(q.x, 2, q.z);
    if (cam.god.dist < 70) cam.god.dist = lastLayout.narrow ? 200 : 130;
  } else cam.god.focus.set(q.x, 2, q.z);
}
canvas.addEventListener('pointerdown', (e) => {
  if (sim.phase !== 'playing') return;
  rememberAim(e);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  if (pointers.size === 1) {
    dragInfo = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, button: e.button, painted: false };
    if ((sim.armedPower || armedTask) && e.button === 0) {
      const r = canvas.getBoundingClientRect();
      const hit = sim.armedPower
        ? paintAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height)
        : taskAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
      if (hit) dragInfo.painted = true;
    }
  } else if (pointers.size === 2) {
    dragInfo = null;
    const mid = ptMid();
    pinch.d0 = ptDist();
    pinch.cam0 = sim.mode === 'god' ? cam.god.dist : cam.close.dist;
    pinch.a0 = ptAngle();
    pinch.yaw0 = sim.mode === 'god' ? cam.god.yaw : cam.close.yaw;
    pinch.mx = cam.god.focus.x;
    pinch.mz = cam.god.focus.z;
    pinch.midX = mid.x;
    pinch.midY = mid.y;
  }
});
canvas.addEventListener('pointermove', (e) => {
  rememberAim(e);
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinch.d0 > 0) {
    const ratio = pinch.d0 / Math.max(20, ptDist());
    const twist = ptAngle() - pinch.a0;
    const mid = ptMid();
    if (sim.mode === 'god') {
      cam.god.dist = clamp(pinch.cam0 * ratio, 34, 360);
      cam.god.yaw = pinch.yaw0 - twist;
      cam.userZoomed = true;
      const yaw = cam.god.yaw;
      const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
      const pan = (0.058 + cam.god.dist * 0.0007);
      const dx = mid.x - pinch.midX, dy = mid.y - pinch.midY;
      cam.god.focus.x = pinch.mx - (rxD * dx + fxD * -dy) * pan;
      cam.god.focus.z = pinch.mz - (rzD * dx + fzD * -dy) * pan;
      clampGodFocus();
    } else {
      cam.close.dist = clamp(pinch.cam0 * ratio, 2.8, 14);
      cam.close.yaw = pinch.yaw0 - twist;
    }
    return;
  }
  if (!dragInfo || dragInfo.id !== e.pointerId) return;
  const dx = e.clientX - dragInfo.lx, dy = e.clientY - dragInfo.ly;
  dragInfo.lx = e.clientX; dragInfo.ly = e.clientY;
  if (Math.hypot(e.clientX - dragInfo.sx, e.clientY - dragInfo.sy) > 5) dragInfo.moved = true;
  if (dragInfo.moved && (sim.armedPower || armedTask) && dragInfo.button !== 2) {
    const r = canvas.getBoundingClientRect();
    const hit = sim.armedPower
      ? paintAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height)
      : taskAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    if (hit) dragInfo.painted = true;
  } else if (dragInfo.moved) orbitBy(dx, dy);
});
canvas.addEventListener('pointerleave', () => { aimClient = null; });
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch.d0 = 0;
  if (dragInfo && dragInfo.id === e.pointerId) {
    const d = dragInfo; dragInfo = null;
    if (!d.moved && !d.painted && performance.now() - d.t < 700) {
      const r = canvas.getBoundingClientRect();
      handleTap(e.clientX - r.left, e.clientY - r.top, r.width, r.height, d.button);
    }
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (sim.phase !== 'playing') return;
  e.preventDefault();
  const k = 1 + clamp(e.deltaY, -180, 180) * 0.0011;
  if (sim.mode === 'god') { cam.god.dist = clamp(cam.god.dist * k, 34, 360); cam.userZoomed = true; }
  else { cam.close.dist = clamp(cam.close.dist * k, 2.8, 14); }
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function readFrameCommands(frameDt) {
  /** @type {object[]} */
  const edges = commandQueue.splice(0, commandQueue.length);
  if (sim.phase !== 'playing') return { edges, move: null };
  if (input.pressed('cycle')) { const cmd = cycleCommand(); if (cmd) edges.push(cmd); }
  if (input.pressed('possess')) { const cmd = assumeCommand(); if (cmd) edges.push(cmd); }
  if (input.pressed('interact')) edges.push({ type: 'interact' });
  for (const action of READY_ACTIONS) {
    if (!ACTION_KEYS[action.id] || !input.pressed('action-' + action.id)) continue;
    const cmd = actCommand(action.id);
    if (cmd) edges.push(cmd);
    else if (sim.mode !== 'possess') showToast('Assume a life to ' + action.label.toLowerCase());
  }
  if (input.pressed('bless')) { armedTask = null; showCategory(categoryOf.bless || activeCategory); edges.push({ type: 'arm', power: 'bless' }); }
  if (input.pressed('harvest')) { armedTask = null; showCategory(categoryOf.harvest || activeCategory); edges.push({ type: 'arm', power: 'harvest' }); }
  if (input.pressed('meteor')) { armedTask = null; showCategory(categoryOf.meteor || activeCategory); edges.push({ type: 'arm', power: 'meteor' }); }
  if (input.pressed('rain')) { armedTask = null; showCategory(categoryOf.rain || activeCategory); edges.push({ type: 'arm', power: 'rain' }); }
  const mx = input.axis('moveX') || 0, my = input.axis('moveY') || 0;
  if (Math.abs(mx) + Math.abs(my) < 0.02) return { edges, move: null };
  if (sim.mode === 'possess' && sim.possessedId) {
    const yaw = cam.close.yaw;
    const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
    return { edges, move: { type: 'move', dx: rxD * mx + fxD * my, dy: rzD * mx + fzD * my } };
  }
  if (sim.mode === 'god') {
    // Owner answer 31 Dec 2026: the god camera moves further. With the sky
    // open it pans far enough to reach the sky isles; before the sky opens
    // it still stops at the main-isle edge.
    panGod(mx, my, frameDt);
  }
  return { edges, move: null };
}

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
function updateTaskStrip() {
  const strip = ui.taskStrip;
  if (!strip) return;
  const active = (sim.tasks || []).filter((t) => t.status === 'gathering' || t.status === 'working');
  if (!active.length) {
    if (strip.__n !== 0) { strip.replaceChildren(); strip.hidden = true; strip.__n = 0; }
    return;
  }
  strip.hidden = false;
  strip.__n = active.length;
  const key = active.map((t) => t.id).join(',');
  if (strip.__key !== key) {
    strip.__key = key;
    strip.replaceChildren();
    for (const t of active) {
      const def = TASK_RULES.tasks[t.kind];
      if (!def) continue;
      const chip = document.createElement('span');
      chip.className = 'task-chip';
      const name = document.createElement('b');
      name.textContent = def.label;
      const bar = document.createElement('span');
      bar.className = 'task-bar';
      const fill = document.createElement('i');
      bar.appendChild(fill);
      const st = document.createElement('small');
      chip.append(name, bar, st);
      strip.appendChild(chip);
      taskChips[t.id] = { fill, st };
    }
  }
  for (const t of active) {
    const chip = taskChips[t.id];
    if (!chip) continue;
    const frac = t.work > 0 ? Math.max(0, Math.min(1, t.progress / t.work)) : 0;
    const w = Math.round(frac * 100) + '%';
    if (chip.fill.__w !== w) { chip.fill.__w = w; chip.fill.style.width = w; }
    setText(chip.st, t.status === 'gathering' ? 'gathering' : Math.round(frac * 100) + '%');
  }
}
function updateHud() {
  const play = sim.phase === 'playing' ? sim.mode : 'intro';
  if (document.body.dataset.play !== play) document.body.dataset.play = play;
  syncGodStick();
  // A god task is a god-view arm. Possession puts the task aside so the
  // banner does not stay up while the player is living a citizen's life.
  if (sim.mode === 'possess') armedTask = null;
  if (ui.assumeBtn) setText(ui.assumeBtn, sim.mode === 'possess' ? 'Release' : 'Assume');
  const era = ERAS[sim.eraIndex];
  setText(ui.eraName, era.name); setText(ui.eraSub, era.sub);
  const pct = progressPct() * 100, pctStr = Math.round(pct) + '%';
  if (ui.eraFill.__p !== pctStr) { ui.eraFill.__p = pctStr; ui.eraFill.style.width = pct.toFixed(1) + '%'; setText(ui.eraPct, pctStr); }
  setText(ui.pop, String(sim.citizens.length)); setText(ui.food, String(Math.round(sim.food))); setText(ui.faith, String(Math.round(sim.faith)));
  const ci = clockInfo(sim.tod);
  setText(ui.clockText, ci.name);
  if (ui.clockChip.__phase !== ci.phase) { ui.clockChip.__phase = ci.phase; ui.clockChip.dataset.phase = ci.phase; }
  setText(ui.dayText, 'Day ' + sim.day);
  if (ui.skyPill.__open !== sim.skyOpen) { ui.skyPill.__open = sim.skyOpen; ui.skyPill.classList.toggle('open', sim.skyOpen); }
  const openCount = (sim.skyIslesOpen || []).filter(Boolean).length;
  setText(ui.skyText, sim.skyOpen ? 'Sky Open · ' + openCount + '/' + world.islands.length : 'Sky Dormant');
  const c = selectedCitizen();
  if (ui.card.__show !== !!c) { ui.card.__show = !!c; ui.card.classList.toggle('show', !!c); }
  if (c) {
    const mine = sim.mode === 'possess' && sim.possessedId === c.id;
    if (ui.card.__poss !== mine) { ui.card.__poss = mine; ui.card.classList.toggle('possessed', mine); }
    setText(ui.cardName, c.name); setText(ui.cardRole, c.role + ' · Age ' + Math.floor(c.age));
    let statusText;
    if (mine) {
      if (c.skyIsle >= 0) {
        const i = c.skyIsle, def = world.islands[i].userData.def;
        const pad = world.skyPadWorld(i);
        const dPad = Math.hypot(c.x - pad.x, c.z - pad.z);
        if (dPad <= 4.2) statusText = 'On the skyway pad — Interact to step to the next isle';
        else statusText = 'Exploring ' + def.name + ' · pad ' + Math.round(dPad) + 'm';
      } else {
        const sp = world.sites.skyport, dSp = Math.hypot(c.x - sp.x, c.z - sp.z);
        if (sim.carried > 0) statusText = 'Carrying ' + sim.carried + ' spirit bloom' + (sim.carried > 1 ? 's' : '') + ' — offer them at the altar';
        else if (dSp <= 5.2) statusText = !sim.skyOpen ? 'At the sleeping Skyport — it awakens in the Bronze Age' : (sim.eraIndex >= 3 ? 'At the Skyport — Interact to ascend the skyway' : 'At the Skyport — airships arrive in the Iron Age');
        else statusText = 'Living your life — you hold the reins';
      }
    } else statusText = c.status;
    setText(ui.cardStatus, statusText);
    const mood = Math.round(c.mood); ui.cardMoodFill.style.width = mood + '%'; setText(ui.cardMoodText, String(mood));
    const hint = mine
      ? (c.skyIsle >= 0
        ? '<b>Move</b> with WASD or the stick<br><b>Interact</b> at the glowing skyway pad<br><b>Assume</b> again to return to watching'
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
  if (sim.armedPower && armedTask) armedTask = null;
  const armed = !!sim.armedPower || !!armedTask;
  if (ui.armed.__a !== armed) { ui.armed.__a = armed; ui.armed.classList.toggle('show', armed); }
  if (armed) {
    if (armedTask) {
      const taskDefNow = TASK_RULES.tasks[armedTask];
      if (ui.armed.dataset.power !== 'task') ui.armed.dataset.power = 'task';
      setText(ui.armedText, (taskDefNow ? taskDefNow.label : 'Task') + ' armed — tap the ground');
    } else {
      const p = POWERS[sim.armedPower], cd = sim.cooldowns[sim.armedPower];
      if (ui.armed.dataset.power !== sim.armedPower) ui.armed.dataset.power = sim.armedPower;
      const cost = p.faithCost || 0;
      const afford = cost > 0 ? ' · ' + cost + ' Faith' : '';
      setText(ui.armedText, (cd > 0.05 ? p.label + ' recharging — hold to paint' : p.label + ' armed — tap or drag' + afford));
    }
  }
  const hand = $('hand-btn');
  if (hand && hand.__on !== !armed) { hand.__on = !armed; hand.classList.toggle('on', !armed); }
  syncGodStick();
  document.querySelectorAll('#speedbar [data-speed]').forEach((button) => {
    const on = Number(button.dataset.speed) === sim.speed;
    if (button.__on !== on) { button.__on = on; button.classList.toggle('on', on); }
  });
  document.querySelectorAll('#brushbar [data-brush]').forEach((button) => {
    const on = button.dataset.brush === sim.brush;
    if (button.__on !== on) { button.__on = on; button.classList.toggle('on', on); }
  });
  for (const name of POWER_LIST) {
    const el = powerEls[name]; if (!el) continue;
    const def = POWERS[name];
    const cd = sim.cooldowns[name] || 0, frac = cd > 0 ? 1 - cd / def.cd : 1;
    el.fill.style.transform = 'scaleX(' + clamp(frac, 0, 1).toFixed(3) + ')';
    const armedNow = sim.armedPower === name;
    if (el.root.__armed !== armedNow) { el.root.__armed = armedNow; el.root.classList.toggle('armed', armedNow); }
    const cooling = cd > 0.05;
    if (el.root.__cool !== cooling) { el.root.__cool = cooling; el.root.classList.toggle('cooling', cooling); }
    const poor = (def.faithCost || 0) > 0 && sim.faith + 1e-6 < def.faithCost;
    if (el.root.__poor !== poor) { el.root.__poor = poor; el.root.classList.toggle('poor', poor); }
  }
  for (const kind of TASK_LIST) {
    const el = taskEls[kind];
    if (!el) continue;
    const def = TASK_RULES.tasks[kind];
    const locked = (Number.isFinite(sim.eraIndex) ? sim.eraIndex : 0) < ((def && def.minEra) || 0);
    if (el.__locked !== locked) {
      el.__locked = locked;
      el.classList.toggle('locked', locked);
      el.classList.toggle('is-hidden', el.dataset.cat !== activeCategory || locked);
    }
    const on = armedTask === kind;
    if (el.__armed !== on) { el.__armed = on; el.classList.toggle('armed', on); }
  }
  updateTaskStrip();
  renderStory();
}
function tickOverlays(dt) {
  if (toastTime > 0) { toastTime -= dt; if (toastTime <= 0) ui.toast.classList.remove('show'); }
  if (bigTime > 0) { bigTime -= dt; if (bigTime <= 0) ui.bigtoast.classList.remove('show'); }
  if (flashAmt > 0.002) { flashAmt *= Math.exp(-dt * 5.5); ui.flash.style.opacity = flashAmt.toFixed(3); }
  else if (ui.flash.style.opacity !== '0') { flashAmt = 0; ui.flash.style.opacity = '0'; }
  if (introLeave > 0) { introLeave -= dt; if (introLeave <= 0) ui.intro.style.display = 'none'; }
}

function presentWorld(frameDt) {
  const focus = sim.mode === 'god' ? cam.god.focus : (possessedCitizen() || selectedCitizen() || cam.god.focus);
  world.update(frameDt, sim.elapsed, {
    tod: sim.tod,
    camera,
    skyOpen: sim.skyOpen,
    skyBlend: sim.skyBlend,
    skyPoses: skyPosesFromBlends(sim.skyIsleBlend, sim.elapsed),
    skyIslesOpen: sim.skyIslesOpen,
    vessels: sim.vessels,
    tradeRoutes: sim.tradeRoutes,
    blooms: sim.blooms,
    structures: sim.structures,
    eraIndex: sim.eraIndex,
    roads: sim.roads,
    bridges: sim.bridges,
    grownBuildings: sim.grownBuildings,
    civs: sim.civs,
    tasks: sim.tasks,
    canals: sim.canals,
    terrainEdits: sim.terrainEdits,
  });
  citizens.render(sim.elapsed, sim.citizens, selectedCitizen());
  civView.present(sim, sim.elapsed);
  ageView.present(sim, sim.elapsed);
  const landmarkPads = [];
  for (const kind of ['wonder', 'castle', 'cathedral', 'observatory', 'stack', 'crystal', 'lamp', 'arcology', 'star']) {
    for (const row of ageView.landmarks(kind)) landmarkPads.push(row);
  }
  const cleared = (sim.clearedLand || []).map((patch) => ({ x: patch.x, z: patch.z, r: patch.radius || 7 }));
  world.clearFoliageNear(landmarkPads.concat(cleared), 26);
  worksView.present(sim);
  tradeView.present(sim);
  fx.presentMeteors(sim.pendingMeteors.map((m) => ({ x: m.x, z: m.z, u: 1 - m.remaining / METEOR_DELAY })));
  fx.update(frameDt, sim.elapsed, {
    night: world.env.night,
    golden: world.env.golden,
    focus,
    camera,
    rainTime: sim.rainTime,
    quakeShake: sim.quakeShake || 0,
  });
}

function tick(rawDt) {
  const frameDt = clamp(rawDt || 0.016, 0.0001, 0.25);
  const frame = readFrameCommands(frameDt);
  pendingEdges.push(...frame.edges);
  const speed = SPEED_LIST.includes(sim.speed) ? sim.speed : 0;
  if (speed === 0) {
    const held = stepHost(sim, pendingEdges, null);
    pendingEdges = [];
    sim = held.state;
    for (const ev of held.events) applyViewEvent(ev);
  } else {
    // One steady 60 Hz frame is `speed` steps. A slow frame catches up the
    // same way, still in fixed 1/60 steps, and the burst is clamped.
    simAcc = Math.min(0.25 * speed, simAcc + frameDt * speed);
    let first = true;
    let guard = 0;
    const guardMax = Math.ceil((0.25 * speed) / FIXED_DT) + 1;
    while (simAcc >= FIXED_DT && guard < guardMax) {
      const cmds = [];
      if (first) { cmds.push(...pendingEdges); pendingEdges = []; first = false; }
      if (frame.move) cmds.push(frame.move);
      const stepped = stepSim(sim, cmds, FIXED_DT);
      sim = stepped.state;
      for (const ev of stepped.events) applyViewEvent(ev);
      simAcc -= FIXED_DT;
      guard++;
    }
  }
  paintLatched = false;
  noteCamera();
  updateCamera(frameDt);
  updateAimRing();
  presentWorld(frameDt);
  updateHud();
  tickOverlays(frameDt);
}
kit.onFrame(tick);

function currentCitizen() { return possessedCitizen() || selectedCitizen(); }
function playerPosCopy() {
  const c = currentCitizen();
  if (c) return { x: c.x, y: c.y, z: c.z };
  return { x: cam.god.focus.x, y: world.groundHeight(cam.god.focus.x, cam.god.focus.z), z: cam.god.focus.z };
}
function ensurePossessed() {
  let id = sim.possessedId || sim.selectedId || (sim.citizens[0] && sim.citizens[0].id);
  if (sim.possessedId) return true;
  if (!id) return false;
  const applied = applyCommand(sim, { type: 'possess', citizenId: id });
  sim = applied.state;
  for (const ev of applied.events) applyViewEvent(ev);
  noteCamera();
  return !!sim.possessedId;
}
function saveGame() {
  if (sim.phase !== 'playing') { showToast('Awaken the world before saving'); return null; }
  let text;
  try { text = saveState(sim); } catch (err) { showToast('Save failed — the world could not be saved'); return null; }
  const filename = 'aether-isles-day-' + sim.day + '.json';
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.style.display = 'none';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) { /* the download is optional; the hook still returns the save */ }
  showToast('World saved — ' + filename);
  return { filename, bytes: text.length };
}
const saveBtn = $('save-btn');
if (saveBtn) saveBtn.addEventListener('click', () => saveGame());
function begin() { if (sim.phase === 'intro') queue({ type: 'begin' }); }
$('begin').addEventListener('click', begin);
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (sim.phase === 'intro' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); begin(); return; }
  if (e.code !== 'Space' || sim.phase !== 'playing' || e.repeat) return;
  e.preventDefault();
  if (sim.speed === 0) queue({ type: 'setSpeed', multiplier: resumeSpeed || 1 });
  else { resumeSpeed = sim.speed; queue({ type: 'setSpeed', multiplier: 0 }); }
});

AS.expose('state', () => sim.phase);
AS.expose('mode', () => sim.mode);
AS.expose('selected', () => { const c = selectedCitizen(); return c ? c.name : ''; });
AS.expose('selectedId', () => sim.selectedId || 0);
AS.expose('possessed', () => { const c = possessedCitizen(); return c ? c.name : ''; });
AS.expose('citizenCount', () => sim.citizens.length);
AS.expose('population', () => sim.citizens.length);
AS.expose('eraIndex', () => sim.eraIndex);
AS.expose('eraName', () => ERAS[sim.eraIndex].name);
AS.expose('eraSub', () => ERAS[sim.eraIndex].sub);
AS.expose('progress', () => sim.progress);
AS.expose('progressPct', () => progressPct());
AS.expose('skyOpen', () => sim.skyOpen);
AS.expose('skyBlend', () => sim.skyBlend);
AS.expose('skyIslesOpen', () => (sim.skyIslesOpen || []).slice());
AS.expose('possessedSky', () => { const c = currentCitizen(); return c ? c.skyIsle : -1; });
AS.expose('selectedRole', () => { const c = currentCitizen(); return c ? c.role : ''; });
AS.expose('food', () => sim.food);
AS.expose('faith', () => sim.faith);
AS.expose('speed', () => sim.speed);
AS.expose('brush', () => sim.brush);
AS.expose('carried', () => sim.carried);
AS.expose('armedPower', () => sim.armedPower || '');
AS.expose('bloomsActive', () => sim.blooms.filter((b) => b.active).length);
AS.expose('playerPos', () => playerPosCopy());
AS.expose('godFocus', () => ({ x: cam.god.focus.x, z: cam.god.focus.z, dist: cam.god.dist, yaw: cam.god.yaw }));
AS.expose('citizenPos', () => playerPosCopy());
AS.expose('lastEvent', () => lastEvent);
AS.expose('day', () => sim.day);
AS.expose('clock', () => clockInfo(sim.tod).name);
AS.expose('tod', () => sim.tod);
AS.expose('night', () => world.env.night);
AS.expose('golden', () => world.env.golden);
AS.expose('view', () => { const r = canvas.getBoundingClientRect(); return { w: window.innerWidth, h: window.innerHeight, left: r.left, top: r.top, cw: r.width, ch: r.height }; });
AS.expose('audioReady', () => audioReady);
AS.expose('musicLoaded', () => musicLoaded);
AS.expose('isPhone', () => touchDevice);
AS.expose('meteorCasts', () => sim.meteorCasts);
AS.expose('meteorImpacts', () => sim.meteorImpacts);
AS.expose('blessCasts', () => fx.counts.bless);
AS.expose('harvestCasts', () => fx.counts.harvest);
AS.expose('rainCasts', () => fx.counts.rain);
AS.expose('pickupCasts', () => fx.counts.pickup);
AS.expose('particlesAlive', () => fx.particlesAlive);
AS.expose('activeRings', () => fx.activeRings);
AS.expose('rainTime', () => sim.rainTime);
AS.expose('terrainEdits', () => (sim.terrainEdits || []).length);
AS.expose('islandCount', () => world.islands.length);
AS.expose('drawCalls', () => (renderer.info ? renderer.info.render.calls : 0));
AS.expose('triangles', () => (renderer.info ? renderer.info.render.triangles : 0));
AS.expose('qualityTier', () => quality.tier);
AS.expose('bloomOn', () => !!bloom.enabled);
AS.exposeAction('nextCitizen', () => { const cmd = cycleCommand(); if (cmd) queue(cmd); });
AS.exposeAction('assume', () => { const cmd = assumeCommand(); if (cmd) queue(cmd); });
AS.exposeAction('nudgePlayer', (dx, dy, secs = 0.6) => {
  if (sim.mode !== 'possess' || !sim.possessedId) return false;
  const yaw = cam.close.yaw;
  const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
  const steps = Math.max(1, Math.ceil(secs * 60));
  const dirX = rxD * dx + fxD * dy, dirZ = rzD * dx + fzD * dy;
  for (let i = 0; i < steps; i++) sim = applyCommand(sim, { type: 'move', dx: dirX, dy: dirZ }).state;
  return true;
});
AS.exposeAction('armPower', (name) => queue({ type: 'arm', power: name }));
AS.exposeAction('interact', () => queue({ type: 'interact' }));
AS.exposeAction('addProgress', (amt) => {
  const events = [];
  gainProgress(sim, Number(amt) || 0, events);
  for (const ev of events) applyViewEvent(ev);
});
AS.exposeAction('setTod', (v) => { sim.tod = clamp(Number(v) || 0, 0, 0.999); return sim.tod; });
AS.exposeAction('gotoBloom', () => {
  if (!ensurePossessed()) return false;
  const b = sim.blooms.find((x) => x.active);
  if (!b) return false;
  sim = placeNear(sim, sim.possessedId, b.x, b.z, 1.6);
  const c = possessedCitizen();
  return { x: c.x, z: c.z, bloom: b.id };
});
AS.exposeAction('gotoAltar', () => {
  if (!ensurePossessed()) return false;
  sim = placeNear(sim, sim.possessedId, world.altar.x, world.altar.z, 2.7);
  const c = possessedCitizen();
  return { x: c.x, z: c.z, dist: Math.hypot(c.x - world.altar.x, c.z - world.altar.z) };
});
AS.exposeAction('gotoSkyport', () => {
  if (!ensurePossessed()) return false;
  const placed = placeAtSkyport(sim, sim.possessedId);
  sim = placed.state;
  return { x: placed.x, z: placed.z, dist: placed.dist };
});
AS.exposeAction('travelSky', (to) => {
  const n = Number(to);
  const applied = applyCommand(sim, { type: 'travel', isle: n < 0 ? -1 : (Number.isFinite(n) ? n : 0) });
  sim = applied.state;
  for (const ev of applied.events) applyViewEvent(ev);
  const c = possessedCitizen();
  return c ? c.skyIsle : -1;
});
AS.exposeAction('gotoPad', (i = 0) => {
  if (!ensurePossessed()) return false;
  const placed = placeAtPad(sim, sim.possessedId, Number(i) || 0);
  if (placed.error) return placed;
  sim = placed.state;
  for (const ev of placed.events || []) applyViewEvent(ev);
  return { x: placed.x, y: placed.y, z: placed.z, isle: placed.isle, dist: placed.dist };
});
AS.exposeAction('godView', () => {
  if (sim.phase !== 'playing' || sim.mode === 'possess') return false;
  sim.mode = 'god';
  sim.selectedId = 0;
  sim.possessedId = 0;
  return sim.mode;
});
AS.exposeAction('aimField', () => {
  if (sim.phase === 'playing' && sim.mode !== 'possess') {
    sim.mode = 'god';
    sim.selectedId = 0;
  }
  const fields = createLayout().fields;
  let best = null;
  let bd = Infinity;
  for (const f of fields) {
    const d = Math.hypot(f.x - cam.god.focus.x, f.z - cam.god.focus.z);
    if (d < bd) { bd = d; best = f; }
  }
  if (!best) return false;
  cam.god.focus.set(best.x, 2, best.z);
  cam.god.pitch = 1.1;
  cam.god.dist = 80;
  cam.userZoomed = true;
  // Snap the view. The god camera otherwise lerps, and a centre tap can land
  // before the field is under the middle of the canvas.
  tmpFocus.set(best.x, world.groundHeight(best.x, best.z) + 1.6, best.z);
  orbitOffset(cam.god.yaw, cam.god.pitch, cam.god.dist, tmpPos).add(tmpFocus);
  cam.pos.copy(tmpPos);
  cam.look.copy(tmpFocus);
  return { x: best.x, z: best.z };
});
AS.exposeAction('centreGod', () => {
  const narrow = lastLayout.narrow;
  cam.god.focus.set(narrow ? 0 : 4, 2, narrow ? 6 : 4);
  cam.god.pitch = narrow ? 0.84 : 0.62;
  cam.god.dist = narrow ? 230 : 150;
  cam.userZoomed = false;
  tmpFocus.set(cam.god.focus.x, world.groundHeight(cam.god.focus.x, cam.god.focus.z) + 1.6, cam.god.focus.z);
  orbitOffset(cam.god.yaw, cam.god.pitch, cam.god.dist, tmpPos).add(tmpFocus);
  cam.pos.copy(tmpPos);
  cam.look.copy(tmpFocus);
  return { x: cam.god.focus.x, z: cam.god.focus.z };
});
AS.exposeAction('snapCamera', () => { cam.init = false; });
AS.exposeAction('save', () => saveGame());
AS.exposeAction('lookSky', (i = 0) => {
  const isle = world.islands[Number(i) || 0];
  if (!isle) return false;
  if (sim.phase === 'playing' && sim.mode !== 'possess') {
    sim.mode = 'god';
    sim.selectedId = 0;
  }
  const x = isle.position.x, z = isle.position.z;
  cam.god.focus.set(x, isle.position.y, z);
  cam.god.pitch = 0.72;
  cam.god.dist = 120;
  cam.userZoomed = true;
  tmpFocus.set(x, isle.position.y + 4, z);
  orbitOffset(cam.god.yaw, cam.god.pitch, cam.god.dist, tmpPos).add(tmpFocus);
  cam.pos.copy(tmpPos);
  cam.look.copy(tmpFocus);
  return { x, z, y: isle.position.y };
});
AS.exposeAction('lookLandmark', (kind) => {
  const spots = ageView.landmarks(String(kind || ''));
  if (!spots.length) return false;
  if (sim.phase === 'playing' && sim.mode !== 'possess') {
    sim.mode = 'god';
    sim.selectedId = 0;
  }
  const kindName = String(kind || '');
  const phoneShot = lastLayout.narrow || lastLayout.h < 500;
  const smallMark = kindName === 'lamp' || kindName === 'star';
  const houses = [];
  for (const b of world.buildings || []) houses.push(b);
  for (const b of sim.grownBuildings || []) houses.push(b);
  let spot = spots[0];
  let bestGap = -1;
  for (const cand of spots) {
    let gap = 99;
    for (const b of houses) gap = Math.min(gap, Math.hypot(b.x - cand.x, b.z - cand.z));
    if (gap > bestGap) {
      bestGap = gap;
      spot = cand;
    }
  }
  // Pull back and look down. A close, low camera fills a phone frame with roofs.
  const dist = smallMark ? (phoneShot ? 46 : 38) : (phoneShot ? 74 : 62);
  const pitch = smallMark ? 0.98 : (phoneShot ? 1.02 : 0.92);
  const yaw = Math.atan2(spot.x - 5, spot.z - 7);
  cam.god.focus.set(spot.x, 2, spot.z);
  cam.god.yaw = yaw;
  cam.god.pitch = pitch;
  cam.god.dist = clamp(dist, 24, 92);
  cam.userZoomed = true;
  tmpFocus.set(spot.x, world.groundHeight(spot.x, spot.z) + 1.6, spot.z);
  orbitOffset(cam.god.yaw, cam.god.pitch, cam.god.dist, tmpPos).add(tmpFocus);
  cam.pos.copy(tmpPos);
  cam.look.copy(tmpFocus);
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
  return {
    x: spot.x,
    z: spot.z,
    key: spot.key,
    dist: cam.god.dist,
    yaw,
    pitch,
    gap: bestGap,
    count: spots.length,
    scale: spot.object ? spot.object.scale.x : 0,
  };
});

loadAudioAssets();
updateHud();
