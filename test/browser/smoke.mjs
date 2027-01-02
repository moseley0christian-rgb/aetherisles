/**
 * Boots the repo root over HTTP, opens index.html in headless Chrome, and
 * checks the live page. Run from the repository root:
 *
 *   npm run test:browser
 *
 * `npm test` does not run this file. The sim workflow's browser job does.
 * Chrome is `CHROME_PATH`, or `google-chrome` / `google-chrome-stable` on PATH.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const failures = [];
const pageErrors = [];

function fail(message) {
  failures.push(message);
  console.error('FAIL', message);
}

function ignoreNoise(text) {
  return /favicon\.ico/i.test(text);
}

function noteConsole(text) {
  if (!text || ignoreNoise(text)) return;
  pageErrors.push(text);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function waitFor(stream, pattern, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => {
      stream.off('data', onData);
      reject(new Error('timed out waiting for ' + pattern + '\n' + buf.slice(-500)));
    }, timeoutMs);
    function onData(chunk) {
      buf += chunk.toString();
      const match = buf.match(pattern);
      if (match) {
        clearTimeout(timer);
        stream.off('data', onData);
        resolve(match);
      }
    }
    stream.on('data', onData);
  });
}

function chromeBin() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      execFileSync('which', [name], { stdio: 'ignore' });
      return name;
    } catch {
      /* try the next name */
    }
  }
  throw new Error('Chrome was not found. Set CHROME_PATH.');
}

function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  /** @type {Map<number, { resolve: Function, reject: Function }>} */
  const pending = new Map();
  /** @type {Array<(msg: any) => void>} */
  const listeners = [];
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('CDP socket failed for ' + wsUrl)));
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const waiter = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) waiter.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else waiter.resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  });
  return {
    ready: opened,
    on(fn) { listeners.push(fn); },
    send(method, params = {}) {
      const msgId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(msgId, { resolve, reject });
        ws.send(JSON.stringify({ id: msgId, method, params }));
      });
    },
    close() { ws.close(); },
  };
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
    throw new Error(text);
  }
  return result.result?.value;
}

async function readPage(cdp) {
  return evaluate(cdp, `(() => {
    const canvas = document.querySelector('#app canvas');
    const hud = document.getElementById('hud');
    const fill = document.getElementById('era-fill');
    return {
      engine: canvas ? (canvas.getAttribute('data-engine') || '') : '',
      canvasW: canvas ? canvas.clientWidth : 0,
      canvasH: canvas ? canvas.clientHeight : 0,
      hudHidden: hud ? hud.classList.contains('is-hidden') : true,
      era: document.getElementById('era-name') ? document.getElementById('era-name').textContent : '',
      pct: document.getElementById('era-pct') ? document.getElementById('era-pct').textContent : '',
      fill: fill ? fill.style.width : '',
      pop: document.getElementById('stat-pop') ? document.getElementById('stat-pop').textContent : '',
      food: document.getElementById('stat-food') ? document.getElementById('stat-food').textContent : '',
      faith: document.getElementById('stat-faith') ? document.getElementById('stat-faith').textContent : '',
      sky: document.getElementById('sky-text') ? document.getElementById('sky-text').textContent : '',
      chron: document.getElementById('chron-text') ? document.getElementById('chron-text').textContent : '',
      chronLines: Array.from(document.querySelectorAll('#chron-list li .chron-line')).map((el) => el.textContent),
      card: document.getElementById('card-name') ? document.getElementById('card-name').textContent : '',
      status: document.getElementById('card-status') ? document.getElementById('card-status').textContent : '',
      cardShow: document.getElementById('card') ? document.getElementById('card').classList.contains('show') : false,
      possessed: document.getElementById('card') ? document.getElementById('card').classList.contains('possessed') : false,
      armed: document.getElementById('armed-text') ? document.getElementById('armed-text').textContent : '',
      powers: Array.from(document.querySelectorAll('.power')).map((el) => ({
        name: el.dataset.power,
        armed: el.classList.contains('armed'),
        cooling: el.classList.contains('cooling'),
        poor: el.classList.contains('poor'),
        hidden: el.classList.contains('is-hidden'),
        cost: el.querySelector('.pf') ? el.querySelector('.pf').textContent : '',
      })),
    };
  })()`);
}

async function frames(cdp, n) {
  await evaluate(cdp, `new Promise((resolve) => {
    let left = ${n};
    const step = () => { if (--left <= 0) resolve(true); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  })`);
}

function overlapArea(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w <= 1 || h <= 1) return 0;
  return w * h;
}

async function layoutBoxes(cdp) {
  return evaluate(cdp, `(() => {
    function box(el) {
      if (!el) return null;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
    const card = document.getElementById('card');
    const armed = document.getElementById('armed');
    const log = document.getElementById('chron-log');
    return {
      boxes: {
        top: box(document.querySelector('.top')),
        chronicle: box(document.getElementById('chron-toggle')),
        log: log && !log.hidden ? box(log) : null,
        life: box(document.getElementById('life-bar')),
        power: box(document.getElementById('powerbar')),
        card: card && card.classList.contains('show') ? box(card) : null,
        armed: armed && armed.classList.contains('show') ? box(armed) : null,
        stick: box(document.querySelector('.ak-stick')),
        speed: box(document.getElementById('speedbar')),
        camera: box(document.getElementById('hand-btn')),
        brush: box(document.getElementById('brushbar')),
        tabs: box(document.getElementById('power-tabs')),
        dock: box(document.getElementById('dock-toggle')),
      },
      vw: window.innerWidth,
      vh: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      collapsed: document.getElementById('chronicle').classList.contains('is-collapsed'),
      expanded: document.getElementById('chron-toggle').getAttribute('aria-expanded'),
      lines: Array.from(document.querySelectorAll('#chron-list li .chron-line')).map((el) => el.textContent),
      latest: document.getElementById('chron-text').textContent,
      assume: document.getElementById('assume-btn').textContent,
      legacy: document.querySelectorAll('.ak-btn').length,
      play: document.body.dataset.play || '',
      acts: Array.from(document.querySelectorAll('#life-bar .act-btn')).map((el) => ({ id: el.dataset.action, label: el.textContent, box: box(el) })),
      powerH: box(document.querySelector('.power:not(.is-hidden)')),
    };
  })()`);
}

function assertNoOverlap(layout, label) {
  const insidePower = new Set(['speed', 'camera', 'brush', 'tabs']);
  const keys = Object.keys(layout.boxes).filter((key) => layout.boxes[key]);
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i];
      const b = keys[j];
      if ((a === 'power' && insidePower.has(b)) || (b === 'power' && insidePower.has(a))) continue;
      const area = overlapArea(layout.boxes[a], layout.boxes[b]);
      if (area > 0) fail(label + ' overlap ' + a + ' × ' + b + ' ' + Math.round(area) + 'px');
    }
  }
}

function assertInside(layout, label, keys) {
  for (const key of keys) {
    const box = layout.boxes[key];
    if (!box) {
      fail(label + ' missing ' + key);
      continue;
    }
    if (box.left < -1 || box.top < -1 || box.right > layout.vw + 1 || box.bottom > layout.vh + 1) {
      fail(label + ' ' + key + ' is off-screen');
    }
  }
  if (layout.scrollW > layout.vw + 2 || layout.scrollH > layout.vh + 2) {
    fail(label + ' page overflow ' + layout.scrollW + 'x' + layout.scrollH + ' vs ' + layout.vw + 'x' + layout.vh);
  }
}

async function simSnap(cdp) {
  return evaluate(cdp, `({
    pop: window.AuraSlice.values.population(),
    faith: window.AuraSlice.values.faith(),
    speed: window.AuraSlice.values.speed(),
    era: window.AuraSlice.values.eraName(),
    mode: window.AuraSlice.values.mode(),
    brush: window.AuraSlice.values.brush()
  })`);
}

async function setViewport(cdp, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await evaluate(cdp, `window.dispatchEvent(new Event('resize'))`);
  await frames(cdp, 3);
}

async function saveShot(cdp, filename) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  mkdirSync('/opt/cursor/artifacts', { recursive: true });
  writeFileSync('/opt/cursor/artifacts/' + filename, Buffer.from(shot.data, 'base64'));
  console.log('shot', filename);
}

async function until(cdp, predicate, label, timeoutMs) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await readPage(cdp);
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  fail(label + ' — last page ' + JSON.stringify(last));
  return last;
}

const port = await freePort();
const profile = mkdtempSync(join(tmpdir(), 'aether-smoke-'));
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
  cwd: root,
  env: { ...process.env, PYTHONUNBUFFERED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let chrome;
let cdp;

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('static server did not start')), 8000);
    const onData = (chunk) => {
      const text = chunk.toString();
      if (/Serving HTTP/.test(text) || text.length) {
        clearTimeout(timer);
        server.stdout.off('data', onData);
        resolve();
      }
    };
    server.stdout.on('data', onData);
    server.stderr.on('data', onData);
    server.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('static server exited ' + code));
    });
  });

  chrome = spawn(chromeBin(), [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--window-size=1280,800',
    '--user-data-dir=' + profile,
    '--remote-debugging-port=0',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const listening = await waitFor(chrome.stderr, /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//, 20000);
  const debugPort = listening[1];
  const targets = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome opened no page target');
  cdp = connectCdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Log.enable');
  cdp.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params.exceptionDetails;
      noteConsole('uncaught: ' + (details.exception?.description || details.text));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const text = msg.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
      noteConsole('console.error: ' + text);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      noteConsole('log: ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
    }
  });

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  // The page already registers addProgress on AuraSlice when a host provides one.
  // GitHub Pages does not. This smoke is that host, so Bronze does not take a
  // real-time age. The public page is unchanged.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.AuraSlice = {
      actions: {},
      values: {},
      expose(name, fn) { this.values[name] = fn; },
      exposeAction(name, fn) { this.actions[name] = fn; },
      state: { get: async () => ({ value: null }), set: async () => {}, delete: async () => {} }
    };`,
  });
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' });

  const booted = await until(cdp, (p) => p.engine.includes('three.js r186') && p.fill.endsWith('%') && p.era === 'Stone', 'page did not boot Three.js r186', 60000);
  if (booted && booted.engine.includes('three.js r186')) console.log('boot', booted.engine, 'era', booted.era, 'fill', booted.fill, 'pop', booted.pop);
  if (booted && !(booted.canvasW > 0 && booted.canvasH > 0)) fail('canvas has no size');

  await evaluate(cdp, `document.getElementById('begin').click()`);
  const awoke = await until(cdp, (p) => p.hudHidden === false && p.chron !== 'The world sleeps before its first dawn.', 'Awaken the World did not show the HUD', 10000);
  if (awoke) console.log('awake', 'era', awoke.era, 'pop', awoke.pop, 'food', awoke.food, 'faith', awoke.faith, 'sky', awoke.sky, 'chron', awoke.chron);
  if (awoke && awoke.sky !== 'Sky Dormant') fail('sky pill before Bronze was ' + awoke.sky);
  if (awoke && !/^[0-9]+$/.test(awoke.pop)) fail('population is not a count: ' + awoke.pop);
  if (awoke && !/^[0-9]+$/.test(awoke.food)) fail('food is not a count: ' + awoke.food);
  if (awoke && !/^[0-9]+$/.test(awoke.faith)) fail('faith is not a count: ' + awoke.faith);

  await frames(cdp, 8);
  const afterFrames = await readPage(cdp);
  if (afterFrames.era !== 'Stone') fail('era left Stone during the first frames: ' + afterFrames.era);

  const saved = await evaluate(cdp, `(() => {
    const btn = document.getElementById('save-btn');
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.save;
    const out = typeof fn === 'function' ? fn() : null;
    return { hasButton: !!btn, filename: out && out.filename, bytes: out && out.bytes };
  })()`);
  if (!saved.hasButton) fail('Save button is missing from the god controls');
  if (!saved.filename || !saved.filename.endsWith('.json') || !(saved.bytes > 100)) fail('Save hook did not return a save file: ' + JSON.stringify(saved));
  else console.log('save', saved.filename, saved.bytes + ' bytes');

  await evaluate(cdp, `(() => {
    const canvas = document.querySelector('#app canvas');
    const r = canvas.getBoundingClientRect();
    const x0 = r.left + r.width * 0.45;
    const y0 = r.top + r.height * 0.45;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x0, clientY: y0, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x0 + 40, clientY: y0 + 24, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x0 + 40, clientY: y0 + 24, pointerId: 1, pointerType: 'mouse', button: 0 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }));
  })()`);
  await frames(cdp, 6);
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true }))`);

  const beforeWatch = await readPage(cdp);
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Tab', key: 'Tab', bubbles: true }));`);
  await frames(cdp, 3);
  const watched = await readPage(cdp);
  if (!watched.cardShow || !watched.card) fail('Tab did not watch a citizen');
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Tab', key: 'Tab', bubbles: true }));`);
  await frames(cdp, 3);
  const watchedNext = await readPage(cdp);
  if (watched.card && watchedNext.card === watched.card) fail('second Tab did not move to another citizen (' + watched.card + ')');
  else console.log('watch', beforeWatch.card || '(none)', '->', watched.card, '->', watchedNext.card);

  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));`);
  await frames(cdp, 3);
  const possessed = await readPage(cdp);
  if (!possessed.possessed) fail('E did not possess ' + possessed.card);
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG', bubbles: true }));`);
  await frames(cdp, 3);
  const worked = await readPage(cdp);
  if (!/takes up today's calling/.test(worked.chron)) fail('G did not take up work — ' + worked.chron);
  else console.log('work', worked.chron);
  const storySim = () => evaluate(cdp, `({ speed: window.AuraSlice.values.speed(), brush: window.AuraSlice.values.brush(), armed: window.AuraSlice.values.armedPower() })`);
  const storyBefore = Object.assign({ card: worked.card, possessed: worked.possessed }, await storySim());
  await evaluate(cdp, `document.getElementById('story-btn').click()`);
  await frames(cdp, 3);
  const story = await evaluate(cdp, `(() => {
    const panel = document.getElementById('story-panel');
    const r = panel.getBoundingClientRect();
    return {
      hidden: panel.hidden,
      title: document.getElementById('story-title').textContent,
      sub: document.getElementById('story-sub').textContent,
      lines: Array.from(document.querySelectorAll('#story-list .story-line')).map((el) => el.textContent),
      inside: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
      expanded: document.getElementById('story-btn').getAttribute('aria-expanded'),
    };
  })()`);
  if (story.hidden || !story.inside || story.expanded !== 'true') fail('desktop citizen story did not open — ' + JSON.stringify(story));
  if (story.title !== worked.card) fail('story title was ' + story.title + ', wanted ' + worked.card);
  if (!/Standing \d+/.test(story.sub)) fail('story header did not show standing — ' + story.sub);
  if (!story.lines.some((line) => /takes up today's calling/.test(line))) fail('story did not list the work deed — ' + JSON.stringify(story.lines));
  await evaluate(cdp, `document.getElementById('story-close').click()`);
  await frames(cdp, 3);
  const storyClosed = await evaluate(cdp, `({ hidden: document.getElementById('story-panel').hidden, expanded: document.getElementById('story-btn').getAttribute('aria-expanded') })`);
  const storyAfterPage = await readPage(cdp);
  const storyAfter = Object.assign({ card: storyAfterPage.card, possessed: storyAfterPage.possessed }, await storySim());
  if (!storyClosed.hidden || storyClosed.expanded !== 'false') fail('story did not close — ' + JSON.stringify(storyClosed));
  if (JSON.stringify(storyAfter) !== JSON.stringify(storyBefore)) fail('opening the citizen story changed the sim — ' + JSON.stringify({ before: storyBefore, after: storyAfter }));
  console.log('story', story.title, story.lines.length, 'entries');
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));`);
  await frames(cdp, 3);
  const released = await readPage(cdp);
  if (released.possessed) fail('second E did not release ' + released.card);
  else console.log('possess', possessed.card, 'then release');

  for (const power of ['bless', 'harvest', 'meteor', 'rain']) {
    // Harvest reads the field records. Frame the nearest field first so the
    // centre-of-canvas tap lands on real farmland, then return to the plaza.
    if (power === 'harvest') {
      // Release leaves watch mode, where the close camera is not looking at a field.
      await evaluate(cdp, `window.AuraSlice.actions.godView()`);
      await evaluate(cdp, `window.AuraSlice.actions.aimField()`);
      await frames(cdp, 8);
    }
    await evaluate(cdp, `document.querySelector('.power[data-power="${power}"]').click()`);
    await frames(cdp, 2);
    const armed = await readPage(cdp);
    const row = armed.powers.find((p) => p.name === power);
    if (!row?.armed) fail(power + ' did not arm');
    await evaluate(cdp, `(() => {
      const canvas = document.querySelector('#app canvas');
      const r = canvas.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0 }));
    })()`);
    await frames(cdp, 3);
    const cast = await readPage(cdp);
    const after = cast.powers.find((p) => p.name === power);
    if (!after?.cooling) fail(power + ' cast did not start its cooldown — ' + JSON.stringify(cast));
    else console.log('cast', power);
    if (power === 'meteor') {
      const impacted = await until(
        cdp,
        (p) => /A star falls/.test(p.chron) || (p.chronLines || []).some((line) => /A star falls/.test(line)),
        'meteor impact did not reach the chronicle',
        8000,
      );
      if (impacted) console.log('meteor impact', (impacted.chronLines || []).find((line) => /A star falls/.test(line)) || impacted.chron);
    }
    if (power === 'harvest') {
      await evaluate(cdp, `window.AuraSlice.actions.centreGod()`);
      await frames(cdp, 70);
    }
  }

  const controls = await evaluate(cdp, `(() => {
    const speeds = Array.from(document.querySelectorAll('#speedbar [data-speed]')).map((el) => ({
      speed: el.dataset.speed,
      text: el.textContent,
      on: el.classList.contains('on'),
    }));
    const brushes = Array.from(document.querySelectorAll('#brushbar [data-brush]')).map((el) => el.dataset.brush);
    const tabs = Array.from(document.querySelectorAll('#power-tabs [data-cat]')).map((el) => ({
      cat: el.dataset.cat,
      text: el.textContent,
      on: el.classList.contains('on'),
    }));
    const bar = getComputedStyle(document.getElementById('powerbar'));
    return {
      speeds,
      brushes,
      tabs,
      display: bar.display,
      hand: document.getElementById('hand-btn') ? document.getElementById('hand-btn').textContent : '',
      lightning: document.querySelector('.power[data-power="lightning"] .pf') ? document.querySelector('.power[data-power="lightning"] .pf').textContent : '',
    };
  })()`);
  const speedValues = (controls.speeds || []).map((row) => row.speed);
  if (speedValues.join(',') !== '0,1,2,5') fail('speed controls were ' + JSON.stringify(controls.speeds));
  else console.log('speed controls', controls.speeds.map((row) => row.text).join(' '));
  if ((controls.brushes || []).join(',') !== 'S,M,L') fail('brush controls were ' + JSON.stringify(controls.brushes));
  const tabNames = (controls.tabs || []).map((row) => row.text).join(',');
  if (tabNames !== 'Miracles,Nature,Wrath,Tasks,Land') fail('power tabs were ' + tabNames);
  if (controls.lightning !== '16') fail('lightning faith cost label was ' + controls.lightning);
  if (controls.display === 'none') fail('power bar is hidden on the desktop layout');
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="tools"]').click()`);
  const taskButtons = await evaluate(cdp, `Array.from(document.querySelectorAll('#powers .task-arm')).map((el) => {
    const r = el.getBoundingClientRect();
    return { kind: el.dataset.task, hidden: el.classList.contains('is-hidden'), box: r.width > 2 && r.height > 2, label: el.textContent };
  })`);
  const stoneTasks = ['dig_river', 'build_house', 'mine_mountain', 'plant_forest', 'clear_land', 'dig_well'];
  const shownTasks = (taskButtons || []).filter((row) => !row.hidden && row.box);
  const hiddenLater = (taskButtons || []).filter((row) => row.hidden).map((row) => row.kind);
  if (shownTasks.map((row) => row.kind).join(',') !== stoneTasks.join(',')) fail('Tasks tab buttons were ' + JSON.stringify(taskButtons));
  else if (!hiddenLater.includes('build_farm') || !hiddenLater.includes('build_wall')) fail('later Tasks stayed visible in Stone — ' + JSON.stringify(hiddenLater));
  else console.log('task buttons', shownTasks.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="land"]').click()`);
  const landButtons = await evaluate(cdp, `Array.from(document.querySelectorAll('#powers .task-arm')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
    const r = el.getBoundingClientRect();
    return { kind: el.dataset.task, box: r.width > 2 && r.height > 2 };
  })`);
  if (landButtons.map((row) => row.kind).join(',') !== 'raise_hill,lower_land,flatten_land' || landButtons.some((row) => !row.box)) fail('Land tab buttons were ' + JSON.stringify(landButtons));
  else console.log('land buttons', landButtons.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);

  async function simNow() {
    return evaluate(cdp, `({ speed: window.AuraSlice.values.speed(), brush: window.AuraSlice.values.brush(), armed: window.AuraSlice.values.armedPower() })`);
  }
  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="2"]').click()`);
  await frames(cdp, 2);
  let simNowState = await simNow();
  if (simNowState.speed !== 2) fail('2× did not set speed — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="5"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.speed !== 5) fail('5× did not set speed — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="0"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.speed !== 0) fail('Pause did not set speed 0 — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }))`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.speed !== 5) fail('Space did not resume 5× — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="1"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.speed !== 1) fail('1× did not restore speed — ' + JSON.stringify(simNowState));
  else console.log('speed', 'pause', '1×', '2×', '5×', 'space resume');

  await evaluate(cdp, `document.querySelector('#brushbar [data-brush="L"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.brush !== 'L') fail('brush L did not apply — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `document.querySelector('#brushbar [data-brush="S"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.brush !== 'S') fail('brush S did not apply — ' + JSON.stringify(simNowState));
  await evaluate(cdp, `document.querySelector('#brushbar [data-brush="M"]').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.brush !== 'M') fail('brush M did not apply — ' + JSON.stringify(simNowState));
  else console.log('brush', 'S', 'M', 'L');

  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="wrath"]').click()`);
  const wrath = await readPage(cdp);
  const shown = wrath.powers.filter((p) => !p.hidden).map((p) => p.name);
  if (shown.join(',') !== 'lightning,meteor,quake,blight,wildfire,tempest,swarm,deluge,pestilence,hail,sinkhole,tornado') fail('Wrath tab showed ' + shown.join(','));
  else console.log('tabs', 'Wrath', shown.join(' '));
  await evaluate(cdp, `document.querySelector('.power[data-power="lightning"]').click()`);
  await frames(cdp, 2);
  const armedBolt = await readPage(cdp);
  if (!armedBolt.powers.find((p) => p.name === 'lightning' && p.armed)) fail('lightning did not arm');
  await evaluate(cdp, `(() => {
    const canvas = document.querySelector('#app canvas');
    const r = canvas.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0 }));
  })()`);
  await frames(cdp, 3);
  const bolted = await readPage(cdp);
  if (!bolted.powers.find((p) => p.name === 'lightning' && p.cooling)) fail('lightning cast did not start its cooldown — ' + JSON.stringify(bolted.powers));
  else console.log('cast', 'lightning');
  await evaluate(cdp, `document.getElementById('hand-btn').click()`);
  await frames(cdp, 2);
  simNowState = await simNow();
  if (simNowState.armed) fail('Camera did not disarm — ' + simNowState.armed);
  else console.log('camera', 'disarmed');
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);
  const miracles = await readPage(cdp);
  const miracleNames = miracles.powers.filter((p) => !p.hidden).map((p) => p.name);
  if (miracleNames.join(',') !== 'bless,inspire,calm,bounty,restore,festival,oracle,feast,accord,benediction') fail('Miracles tab showed ' + miracleNames.join(','));

  await evaluate(cdp, `window.AuraSlice.actions.setTod(0.4)`);
  await frames(cdp, 3);
  const daySky = await evaluate(cdp, `({ tod: window.AuraSlice.values.tod(), clock: window.AuraSlice.values.clock(), night: window.AuraSlice.values.night() })`);
  if (!(daySky.tod > 0.39 && daySky.tod < 0.42)) fail('pinned morning tod was ' + JSON.stringify(daySky));
  if (daySky.clock !== 'Morning') fail('pinned morning clock was ' + daySky.clock);
  if (!(daySky.night < 0.2)) fail('morning night weight was ' + daySky.night);
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="nature"]').click()`);
  await evaluate(cdp, `document.querySelector('.power[data-power="shift_sky"]').click()`);
  await frames(cdp, 2);
  await evaluate(cdp, `(() => {
    const canvas = document.querySelector('#app canvas');
    const r = canvas.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0 }));
  })()`);
  await frames(cdp, 4);
  const nightSky = await evaluate(cdp, `({ tod: window.AuraSlice.values.tod(), clock: window.AuraSlice.values.clock(), night: window.AuraSlice.values.night(), chron: document.getElementById('chron-text').textContent, chronLines: Array.from(document.querySelectorAll('#chron-list li .chron-line')).map((el) => el.textContent) })`);
  if (!(nightSky.tod > 0.88 && nightSky.tod < 0.96)) fail('Shift Sky did not move tod into night — ' + JSON.stringify(nightSky));
  if (!/Night/.test(nightSky.clock)) fail('Shift Sky clock was ' + nightSky.clock);
  if (!(nightSky.night > 0.65)) fail('Shift Sky night weight was ' + nightSky.night);
  if (!/heavens shift/.test(nightSky.chron) && !(nightSky.chronLines || []).some((line) => /heavens shift/.test(line))) fail('Shift Sky chronicle was ' + nightSky.chron);
  else console.log('shift sky', nightSky.clock, 'night', nightSky.night.toFixed(2), 'tod', nightSky.tod.toFixed(3));
  await evaluate(cdp, `window.AuraSlice.actions.setTod(0.4)`);
  await frames(cdp, 3);
  const backSky = await evaluate(cdp, `({ tod: window.AuraSlice.values.tod(), clock: window.AuraSlice.values.clock(), night: window.AuraSlice.values.night() })`);
  if (backSky.clock !== 'Morning' || !(backSky.night < 0.2)) fail('day did not return when tod did — ' + JSON.stringify(backSky));
  await evaluate(cdp, `document.querySelector('.power[data-power="bloom"]').click()`);
  await frames(cdp, 2);
  await evaluate(cdp, `(() => {
    const canvas = document.querySelector('#app canvas');
    const r = canvas.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0 }));
  })()`);
  await frames(cdp, 3);
  const bloomCast = await readPage(cdp);
  if (!bloomCast.powers.find((p) => p.name === 'bloom' && p.cooling)) fail('bloom cast did not start its cooldown — ' + JSON.stringify(bloomCast.powers));
  else console.log('cast', 'bloom', (bloomCast.chronLines || []).find((line) => /Spirit blooms open/.test(line)) || '');
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);

  const advanced = await evaluate(cdp, `(() => {
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.addProgress;
    if (typeof fn !== 'function') return 'missing';
    fn(12);
    return 'ok';
  })()`);
  if (advanced !== 'ok') fail('addProgress hook was ' + advanced);
  const sky = await until(
    cdp,
    (p) => /Sky Open · 1\/4/.test(p.sky) && p.era === 'Bronze',
    'Bronze did not open the first sky isle',
    8000,
  );
  if (sky) console.log('sky', sky.sky, 'era', sky.era);

  await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));`);
  await frames(cdp, 3);
  const blocked = await evaluate(cdp, `(() => {
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.travelSky;
    if (typeof fn !== 'function') return -2;
    return fn(0);
  })()`);
  await frames(cdp, 2);
  if (blocked !== -1) fail('Bronze travel to the first sky isle should stay blocked, got ' + blocked);

  const iron = await evaluate(cdp, `(() => {
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.addProgress;
    if (typeof fn !== 'function') return 'missing';
    fn(20);
    return 'ok';
  })()`);
  if (iron !== 'ok') fail('Iron addProgress hook was ' + iron);
  await until(cdp, (p) => p.era === 'Iron' || p.era === 'Classical' || p.era === 'Medieval', 'Iron did not arrive', 8000);

  const isle = await evaluate(cdp, `(() => {
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.travelSky;
    if (typeof fn !== 'function') return -2;
    return fn(0);
  })()`);
  await frames(cdp, 3);
  const arrived = await readPage(cdp);
  if (isle !== 0) fail('travel to the first sky isle returned ' + isle);
  if (!arrived.possessed || !/Verdant Reach/.test(arrived.status + ' ' + arrived.chron)) {
    fail('arrival did not name Verdant Reach — ' + arrived.status + ' / ' + arrived.chron);
  } else console.log('isle', arrived.status);

  const deskChron = await layoutBoxes(cdp);
  if (!deskChron.collapsed || deskChron.expanded !== 'false') fail('desktop chronicle did not start collapsed');
  if (deskChron.lines.length < 2) fail('chronicle history has ' + deskChron.lines.length + ' lines');
  if (deskChron.lines[0] !== deskChron.latest) fail('newest chronicle line is not first');
  if (new Set(deskChron.lines).size < 2) fail('chronicle history did not keep distinct events');
  if (deskChron.boxes.life) fail('desktop shows the phone citizen pill');
  if (!deskChron.boxes.power) fail('desktop power bar is hidden while possessing');
  assertNoOverlap(deskChron, 'desktop');
  await evaluate(cdp, `document.getElementById('chron-toggle').click()`);
  await frames(cdp, 2);
  const deskOpen = await layoutBoxes(cdp);
  if (deskOpen.collapsed || deskOpen.expanded !== 'true' || !deskOpen.boxes.log) fail('desktop chronicle did not expand');
  assertNoOverlap(deskOpen, 'desktop open');
  await evaluate(cdp, `document.getElementById('chron-toggle').click()`);
  await frames(cdp, 1);
  console.log('chronicle', deskChron.lines.length, 'lines', 'desktop collapsed');

  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await setViewport(cdp, 390, 844);
  await evaluate(cdp, `document.getElementById('assume-btn').click()`);
  await frames(cdp, 3);
  await evaluate(cdp, `window.AuraSlice.actions.godView()`);
  await frames(cdp, 4);
  const portrait = await layoutBoxes(cdp);
  if (portrait.play !== 'god') fail('phone god view was ' + portrait.play);
  if (!portrait.collapsed || portrait.expanded !== 'false') fail('chronicle is not collapsed at 390×844');
  if (portrait.legacy !== 0) fail('legacy touch power buttons are still on screen');
  if (!portrait.boxes.stick) fail('god view joystick is hidden on the phone');
  if (!(portrait.boxes.stick.width >= 88 && portrait.boxes.stick.height >= 88)) fail('god joystick is not touch-sized');
  if (!portrait.boxes.life || portrait.assume !== 'Assume') fail('god view citizen pill was ' + portrait.assume);
  if (portrait.acts.some((a) => a.box)) fail('god view shows action buttons');
  if (!portrait.boxes.power) fail('power bar is hidden in phone god view');
  if (!(portrait.powerH && portrait.powerH.width >= 40 && portrait.powerH.height >= 40)) fail('power button is not touch-sized on a phone');
  const godKeys = ['top', 'chronicle', 'life', 'power', 'speed', 'camera', 'brush', 'tabs', 'dock', 'stick'];
  assertInside(portrait, 'portrait 390×844', godKeys);
  assertNoOverlap(portrait, 'portrait 390×844');
  const portraitHud = await evaluate(cdp, `(() => {
    function box(el) { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    function hit(a, b) { return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); }
    const stick = box(document.querySelector('.ak-stick'));
    return ['watch-btn', 'assume-btn', 'next-btn'].filter((id) => hit(stick, box(document.getElementById(id))));
  })()`);
  if (portraitHud.length) fail('god joystick overlaps ' + portraitHud.join(', '));
  if (!(portrait.boxes.dock && portrait.boxes.dock.height >= 24 && portrait.boxes.dock.width >= 40)) fail('phone dock toggle is not touch-sized');
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="tools"]').click()`);
  await frames(cdp, 2);
  const phoneTasks = await evaluate(cdp, `(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pane = document.getElementById('powers').getBoundingClientRect();
    return {
      pane: { left: pane.left, right: pane.right, top: pane.top, bottom: pane.bottom, height: pane.height },
      paneOnScreen: pane.left >= -1 && pane.right <= vw + 1 && pane.top >= -1 && pane.bottom <= vh + 1 && pane.height > 40,
      buttons: Array.from(document.querySelectorAll('#powers .task-arm')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
        const r = el.getBoundingClientRect();
        const onScreen = r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1 && r.width > 2 && r.height > 2;
        const across = r.left >= -1 && r.right <= vw + 1 && r.width > 2 && r.height > 2;
        return { kind: el.dataset.task, left: r.left, right: r.right, top: r.top, bottom: r.bottom, onScreen, across };
      }),
    };
  })()`);
  const phoneNeed = ['dig_river', 'build_house', 'mine_mountain', 'plant_forest', 'clear_land', 'dig_well'];
  if (!phoneTasks.paneOnScreen || !phoneTasks.buttons.length || phoneNeed.some((kind) => !phoneTasks.buttons.some((row) => row.kind === kind && row.onScreen)) || phoneTasks.buttons.some((row) => !row.across)) fail('phone Tasks buttons are cut off — ' + JSON.stringify(phoneTasks));
  else console.log('phone tasks', phoneTasks.buttons.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="land"]').click()`);
  await frames(cdp, 2);
  const phoneLand = await evaluate(cdp, `(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return Array.from(document.querySelectorAll('#powers .task-arm')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { kind: el.dataset.task, onScreen: r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1 && r.width > 2 && r.height > 2 };
    });
  })()`);
  if (phoneLand.map((row) => row.kind).join(',') !== 'raise_hill,lower_land,flatten_land' || phoneLand.some((row) => !row.onScreen)) fail('phone Land tab buttons are cut off — ' + JSON.stringify(phoneLand));
  else console.log('phone land', phoneLand.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('.task-arm[data-task="raise_hill"]').click()`);
  await frames(cdp, 2);
  const landArmed = await evaluate(cdp, `document.getElementById('armed-text') ? document.getElementById('armed-text').textContent : ''`);
  if (!/Raise Hill armed/.test(landArmed || '')) fail('phone touch did not arm Raise Hill — ' + landArmed);
  await evaluate(cdp, `document.querySelector('.task-arm[data-task="raise_hill"]').click()`);
  await frames(cdp, 2);
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);
  await frames(cdp, 2);
  const wantPowers = {
    miracles: 'bless,inspire,calm,bounty,restore,festival,oracle,feast,accord,benediction',
    nature: 'harvest,rain,new_life,shift_sky,magnet,bloom,snow,fog,storm,sunbreak,herd,flock',
    wrath: 'lightning,meteor,quake,blight,wildfire,tempest,swarm,deluge,pestilence,hail,sinkhole,tornado',
  };
  const phonePowerRows = async () => evaluate(cdp, `(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const want = ${JSON.stringify(Object.keys(wantPowers))};
    const out = {};
    for (const cat of want) {
      document.querySelector('#power-tabs [data-cat="' + cat + '"]').click();
      out[cat] = Array.from(document.querySelectorAll('#powers .power')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return { name: el.dataset.power, onScreen: r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1 && r.width > 2 && r.height > 2 };
      });
    }
    document.querySelector('#power-tabs [data-cat="miracles"]').click();
    return out;
  })()`);
  const checkPowers = (rowsByCat, label) => {
    const bad = [];
    for (const [cat, names] of Object.entries(wantPowers)) {
      const rows = rowsByCat[cat] || [];
      if (rows.map((row) => row.name).join(',') !== names) bad.push(cat + ' showed ' + rows.map((row) => row.name).join(','));
      else if (rows.some((row) => !row.onScreen)) bad.push(cat + ' cut off ' + rows.filter((row) => !row.onScreen).map((row) => row.name).join(','));
    }
    if (bad.length) fail(label + ' power buttons — ' + bad.join(' | '));
    else console.log(label, 'powers', 'miracles nature wrath on screen');
  };
  checkPowers(await phonePowerRows(), 'phone');
  await evaluate(cdp, `document.querySelector('.power[data-power="bounty"]').click()`);
  await frames(cdp, 2);
  const bountyArmed = await evaluate(cdp, `document.getElementById('armed-text') ? document.getElementById('armed-text').textContent : ''`);
  if (!/Bounty armed/.test(bountyArmed || '')) fail('phone touch did not arm Bounty — ' + bountyArmed);
  await evaluate(cdp, `document.getElementById('hand-btn').click()`);
  await frames(cdp, 3);
  await saveShot(cdp, 'phone-portrait-390x844.png');
  console.log('phone', '390×844', 'god', Math.round(portrait.powerH.width) + '×' + Math.round(portrait.powerH.height));
  const focusBefore = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    stick.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 21, pointerType: 'touch', clientX: cx, clientY: cy }));
    stick.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 21, pointerType: 'touch', clientX: cx + 28, clientY: cy - 34 }));
  })()`);
  await frames(cdp, 24);
  const focusAfter = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    stick.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 21, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  })()`);
  const pan = Math.hypot(focusAfter.x - focusBefore.x, focusAfter.z - focusBefore.z);
  if (!(pan > 1.2)) fail('god joystick did not pan the camera — ' + pan.toFixed(2));
  else console.log('joystick', 'portrait pan', pan.toFixed(2));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);
  await evaluate(cdp, `document.querySelector('.power[data-power="bless"]').click()`);
  await frames(cdp, 3);
  const armedStick = await layoutBoxes(cdp);
  if (armedStick.boxes.stick) fail('armed god power still shows the joystick');
  await evaluate(cdp, `document.getElementById('hand-btn').click()`);
  await frames(cdp, 3);
  const disarmed = await layoutBoxes(cdp);
  if (!disarmed.boxes.stick) fail('disarming the power did not restore the god joystick');
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="tools"]').click()`);
  await evaluate(cdp, `document.querySelector('.task-arm[data-task="dig_river"]').click()`);
  await frames(cdp, 3);
  const armedTaskStick = await layoutBoxes(cdp);
  if (armedTaskStick.boxes.stick) fail('armed god task still shows the joystick');
  await evaluate(cdp, `document.getElementById('hand-btn').click()`);
  await frames(cdp, 3);
  const taskDisarmed = await layoutBoxes(cdp);
  if (!taskDisarmed.boxes.stick) fail('disarming the task did not restore the god joystick');
  await evaluate(cdp, `window.AuraSlice.actions.centreGod()`);
  await frames(cdp, 3);
  const future = await evaluate(cdp, `(() => {
    const fn = window.AuraSlice && window.AuraSlice.actions && window.AuraSlice.actions.addProgress;
    if (typeof fn !== 'function') return 'missing';
    fn(80);
    return 'ok';
  })()`);
  if (future !== 'ok') fail('Future addProgress hook was ' + future);
  await until(cdp, (p) => /Sky Open · 4\/4/.test(p.sky), 'the far sky isles did not open', 12000);
  for (let i = 0; i < 24; i++) {
    const era = await evaluate(cdp, `window.AuraSlice.values.eraName()`);
    if (era === 'Future') break;
    await evaluate(cdp, `window.AuraSlice.actions.addProgress(40)`);
    await frames(cdp, 2);
  }
  const eraNow = await evaluate(cdp, `window.AuraSlice.values.eraName()`);
  if (eraNow !== 'Future') fail('Future did not arrive for the landmark check — ' + eraNow);
  await frames(cdp, 8);
  const marks = await evaluate(cdp, `(() => {
    const kinds = ['wonder', 'castle', 'cathedral', 'observatory', 'stack', 'crystal', 'lamp', 'arcology', 'star'];
    return kinds.map((kind) => {
      const hit = window.AuraSlice.actions.lookLandmark(kind);
      return hit && hit.key ? { kind, key: hit.key, gap: hit.gap, count: hit.count, scale: hit.scale } : { kind, key: '' };
    });
  })()`);
  if (marks.some((m) => !m.key)) fail('age landmarks missing — ' + JSON.stringify(marks));
  else {
    const cramped = marks.filter((m) => (m.kind === 'lamp' ? m.count < 6 || m.scale < 2.4 : m.gap < 8));
    if (cramped.length) fail('age landmarks lack room from houses — ' + JSON.stringify(cramped));
    else console.log('landmarks', marks.map((m) => m.key).join(', '));
  }
  await evaluate(cdp, `window.AuraSlice.actions.centreGod()`);
  await frames(cdp, 3);
  const skyIsle = { x: -220, z: 334, r: 27 };
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    stick.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 23, pointerType: 'touch', clientX: cx, clientY: cy }));
  })()`);
  let skyAfter = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  for (let step = 0; step < 48; step++) {
    const dx = skyIsle.x - skyAfter.x, dz = skyIsle.z - skyAfter.z;
    if (Math.hypot(dx, dz) < skyIsle.r + 36) break;
    const yaw = skyAfter.yaw;
    const fxD = -Math.sin(yaw), fzD = -Math.cos(yaw), rxD = Math.cos(yaw), rzD = -Math.sin(yaw);
    let mx = dx * rxD + dz * rzD;
    let my = dx * fxD + dz * fzD;
    const len = Math.hypot(mx, my) || 1;
    mx /= len; my /= len;
    await evaluate(cdp, `(() => {
      const stick = document.querySelector('.ak-stick');
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const reach = r.width * 0.36;
      stick.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 23, pointerType: 'touch', clientX: cx + (${mx}) * reach, clientY: cy - (${my}) * reach }));
    })()`);
    await frames(cdp, 10);
    skyAfter = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  }
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    stick.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 23, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  })()`);
  const skyGap = Math.hypot(skyAfter.x - skyIsle.x, skyAfter.z - skyIsle.z);
  const skyRadius = Math.hypot(skyAfter.x, skyAfter.z);
  if (!(skyRadius > 220 && skyGap < skyIsle.r + 48)) {
    fail('god joystick did not reach the far sky isle — r=' + skyRadius.toFixed(1) + ' gap=' + skyGap.toFixed(1));
  } else console.log('joystick', 'sky isle', skyRadius.toFixed(1), 'gap', skyGap.toFixed(1));
  await evaluate(cdp, `window.AuraSlice.actions.centreGod()`);
  await frames(cdp, 3);

  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="0"]').click()`);
  await frames(cdp, 2);
  const beforeToggle = await simSnap(cdp);
  await evaluate(cdp, `document.getElementById('chron-toggle').click()`);
  await frames(cdp, 2);
  const opened = await layoutBoxes(cdp);
  if (opened.collapsed || !opened.boxes.log) fail('chronicle did not expand on the phone');
  assertInside(opened, 'portrait open', ['top', 'chronicle', 'log', 'life', 'power', 'speed', 'camera', 'brush', 'tabs']);
  assertNoOverlap(opened, 'portrait open');
  const duringToggle = await simSnap(cdp);
  if (duringToggle.speed !== 0 || duringToggle.pop !== beforeToggle.pop || duringToggle.faith !== beforeToggle.faith || duringToggle.mode !== beforeToggle.mode || duringToggle.era !== beforeToggle.era || duringToggle.brush !== beforeToggle.brush) {
    fail('opening the chronicle changed the sim — ' + JSON.stringify({ before: beforeToggle, after: duringToggle }));
  }
  await evaluate(cdp, `document.getElementById('chron-toggle').click()`);
  await frames(cdp, 2);
  const closed = await layoutBoxes(cdp);
  if (!closed.collapsed || closed.boxes.log) fail('chronicle did not collapse on the phone');
  const afterToggle = await simSnap(cdp);
  if (afterToggle.speed !== 0 || afterToggle.pop !== beforeToggle.pop || afterToggle.mode !== beforeToggle.mode) {
    fail('closing the chronicle changed the sim — ' + JSON.stringify(afterToggle));
  }
  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="1"]').click()`);
  await frames(cdp, 2);
  console.log('chronicle', 'expand and collapse', 'sim unchanged');

  await evaluate(cdp, `document.querySelector('#speedbar [data-speed="0"]').click()`);
  await frames(cdp, 2);
  const beforeDock = await simSnap(cdp);
  await evaluate(cdp, `document.getElementById('dock-toggle').click()`);
  await frames(cdp, 8);
  const dockShut = await layoutBoxes(cdp);
  if (!dockShut.boxes.dock) fail('dock toggle disappeared when the panel collapsed');
  if (dockShut.boxes.power || dockShut.boxes.life) fail('collapsed dock still shows the power bar or citizen pill');
  if (dockShut.boxes.top == null || dockShut.boxes.chronicle == null) fail('collapsing the dock hid the top HUD');
  const dockPref = await evaluate(cdp, `localStorage.getItem('aether-dock-collapsed')`);
  if (dockPref !== '1') fail('collapsed dock was not remembered');
  const duringDock = await simSnap(cdp);
  if (duringDock.speed !== 0 || duringDock.pop !== beforeDock.pop || duringDock.faith !== beforeDock.faith || duringDock.mode !== beforeDock.mode || duringDock.brush !== beforeDock.brush) {
    fail('collapsing the dock changed the sim — ' + JSON.stringify({ before: beforeDock, after: duringDock }));
  }
  await evaluate(cdp, `document.getElementById('dock-toggle').click()`);
  await frames(cdp, 8);
  const dockOpen = await layoutBoxes(cdp);
  if (!dockOpen.boxes.power || !dockOpen.boxes.life) fail('expanding the dock did not restore the controls');
  assertInside(dockOpen, 'portrait dock open', godKeys);
  assertNoOverlap(dockOpen, 'portrait dock open');
  console.log('dock', 'collapse and expand');

  await evaluate(cdp, `document.getElementById('assume-btn').click()`);
  await frames(cdp, 3);
  const held = await layoutBoxes(cdp);
  if (held.play !== 'possess' || held.assume !== 'Release') fail('Assume did not enter possession — ' + held.play + ' ' + held.assume);
  if (held.boxes.power) fail('power bar still covers possession controls');
  if (!held.boxes.stick) fail('possession did not show the walking stick');
  if (!held.boxes.life) fail('possession did not show Gather / Release');
  if (held.acts.length !== 2 || held.acts.some((a) => !a.box)) fail('possession action buttons were ' + JSON.stringify(held.acts.map((a) => [a.id, !!a.box])));
  for (const a of held.acts) {
    if (a.box.left < 0 || a.box.top < 0 || a.box.right > held.vw || a.box.bottom > held.vh) fail('action button ' + a.id + ' is off screen');
    if (overlapArea(a.box, held.boxes.stick)) fail('action button ' + a.id + ' overlaps the walking stick');
  }
  assertInside(held, 'portrait possess', ['top', 'chronicle', 'life', 'stick']);
  assertNoOverlap(held, 'portrait possess');
  const storyBtnBox = await evaluate(cdp, `(() => { const btn = document.getElementById('story-btn'); const r = btn.getBoundingClientRect(); return { w: r.width, h: r.height, display: getComputedStyle(btn).display }; })()`);
  if (storyBtnBox.display === 'none' || storyBtnBox.w < 24 || storyBtnBox.h < 24) fail('phone story button is not visible — ' + JSON.stringify(storyBtnBox));
  const beforeStory = await simSnap(cdp);
  await evaluate(cdp, `document.getElementById('story-btn').click()`);
  await frames(cdp, 3);
  const phoneStory = await evaluate(cdp, `(() => {
    const panel = document.getElementById('story-panel');
    const r = panel.getBoundingClientRect();
    return {
      hidden: panel.hidden,
      title: document.getElementById('story-title').textContent,
      card: document.getElementById('card-name').textContent,
      items: document.querySelectorAll('#story-list li').length,
      lines: Array.from(document.querySelectorAll('#story-list .story-line')).map((el) => el.textContent),
      inside: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.width > 100 && r.height > 30,
    };
  })()`);
  if (phoneStory.hidden || !phoneStory.inside) fail('phone story panel is not on screen — ' + JSON.stringify(phoneStory));
  if (phoneStory.title !== phoneStory.card) fail('phone story title did not match the possessed citizen — ' + JSON.stringify(phoneStory));
  if (phoneStory.items < 1) fail('phone story panel showed no entry or empty note');
  await evaluate(cdp, `document.getElementById('story-close').click()`);
  await frames(cdp, 3);
  const storyGone = await evaluate(cdp, `document.getElementById('story-panel').hidden`);
  if (!storyGone) fail('phone story panel did not close');
  const afterStory = await simSnap(cdp);
  if (afterStory.speed !== beforeStory.speed || afterStory.pop !== beforeStory.pop || afterStory.faith !== beforeStory.faith || afterStory.mode !== beforeStory.mode || afterStory.era !== beforeStory.era || afterStory.brush !== beforeStory.brush) {
    fail('opening the phone citizen story changed the sim — ' + JSON.stringify({ before: beforeStory, after: afterStory }));
  }
  console.log('phone', 'citizen story', phoneStory.title, phoneStory.items, 'entries');
  await saveShot(cdp, 'phone-portrait-possess-390x844.png');
  console.log('phone', '390×844', 'possess');

  await evaluate(cdp, `document.getElementById('assume-btn').click()`);
  await frames(cdp, 3);
  await setViewport(cdp, 844, 390);
  await evaluate(cdp, `window.AuraSlice.actions.godView()`);
  await frames(cdp, 4);
  const land = await layoutBoxes(cdp);
  if (land.play !== 'god') fail('landscape did not return to god view — ' + land.play);
  if (!land.collapsed) fail('landscape chronicle is not collapsed');
  if (!land.boxes.stick) fail('landscape god view hides the joystick');
  if (!(land.boxes.stick.width >= 64 && land.boxes.stick.height >= 64)) fail('landscape god joystick is not touch-sized');
  if (!land.boxes.power || !land.boxes.life) fail('landscape god view lost the power bar or citizen pill');
  const landKeys = ['top', 'chronicle', 'life', 'power', 'speed', 'camera', 'brush', 'tabs', 'dock', 'stick'];
  assertInside(land, 'landscape 844×390', landKeys);
  assertNoOverlap(land, 'landscape 844×390');
  const landHud = await evaluate(cdp, `(() => {
    function box(el) { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    function hit(a, b) { return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); }
    const stick = box(document.querySelector('.ak-stick'));
    return ['watch-btn', 'assume-btn', 'next-btn'].filter((id) => hit(stick, box(document.getElementById(id))));
  })()`);
  if (landHud.length) fail('landscape god joystick overlaps ' + landHud.join(', '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="tools"]').click()`);
  await frames(cdp, 2);
  const landTasks = await evaluate(cdp, `(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pane = document.getElementById('powers').getBoundingClientRect();
    return {
      paneOnScreen: pane.left >= -1 && pane.right <= vw + 1 && pane.top >= -1 && pane.bottom <= vh + 1 && pane.height > 24,
      buttons: Array.from(document.querySelectorAll('#powers .task-arm')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
        const r = el.getBoundingClientRect();
        const onScreen = r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1 && r.width > 2 && r.height > 2;
        const across = r.left >= -1 && r.right <= vw + 1 && r.width > 2 && r.height > 2;
        return { kind: el.dataset.task, left: r.left, right: r.right, top: r.top, bottom: r.bottom, onScreen, across };
      }),
    };
  })()`);
  if (!landTasks.paneOnScreen || !landTasks.buttons.length || phoneNeed.some((kind) => !landTasks.buttons.some((row) => row.kind === kind && row.onScreen)) || landTasks.buttons.some((row) => !row.across)) fail('landscape Tasks buttons are cut off — ' + JSON.stringify(landTasks));
  else console.log('landscape tasks', landTasks.buttons.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="land"]').click()`);
  await frames(cdp, 2);
  const landLand = await evaluate(cdp, `(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return Array.from(document.querySelectorAll('#powers .task-arm')).filter((el) => !el.classList.contains('is-hidden')).map((el) => {
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { kind: el.dataset.task, onScreen: r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1 && r.width > 2 && r.height > 2 };
    });
  })()`);
  if (landLand.map((row) => row.kind).join(',') !== 'raise_hill,lower_land,flatten_land' || landLand.some((row) => !row.onScreen)) fail('landscape Land tab buttons are cut off — ' + JSON.stringify(landLand));
  else console.log('landscape land', landLand.map((row) => row.kind).join(' '));
  await evaluate(cdp, `document.querySelector('#power-tabs [data-cat="miracles"]').click()`);
  await frames(cdp, 2);
  checkPowers(await phonePowerRows(), 'landscape');
  const landFocusBefore = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    stick.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 22, pointerType: 'touch', clientX: cx, clientY: cy }));
    stick.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 22, pointerType: 'touch', clientX: cx + 22, clientY: cy - 26 }));
  })()`);
  await frames(cdp, 24);
  const landFocusAfter = await evaluate(cdp, `window.AuraSlice.values.godFocus()`);
  await evaluate(cdp, `(() => {
    const stick = document.querySelector('.ak-stick');
    const r = stick.getBoundingClientRect();
    stick.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 22, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  })()`);
  const landPan = Math.hypot(landFocusAfter.x - landFocusBefore.x, landFocusAfter.z - landFocusBefore.z);
  if (!(landPan > 1.2)) fail('landscape god joystick did not pan the camera — ' + landPan.toFixed(2));
  else console.log('joystick', 'landscape pan', landPan.toFixed(2));
  await evaluate(cdp, `document.getElementById('assume-btn').click()`);
  await frames(cdp, 3);
  const landHeld = await layoutBoxes(cdp);
  if (landHeld.play !== 'possess' || landHeld.boxes.power || !landHeld.boxes.stick) fail('landscape possession layout is wrong');
  if (landHeld.acts.some((a) => !a.box)) fail('landscape possession hides the action buttons');
  assertInside(landHeld, 'landscape possess', ['top', 'chronicle', 'life', 'stick']);
  assertNoOverlap(landHeld, 'landscape possess');
  console.log('phone', '844×390', 'god and possess');

  if (pageErrors.length) {
    for (const err of pageErrors) fail(err);
  }
} catch (err) {
  fail(err && err.stack ? err.stack : String(err));
} finally {
  if (cdp) {
    try { cdp.close(); } catch { /* socket already closed */ }
  }
  if (chrome && chrome.exitCode === null) {
    chrome.kill('SIGKILL');
    await new Promise((resolve) => {
      chrome.once('exit', resolve);
      setTimeout(resolve, 2000);
    });
  }
  if (server.exitCode === null) server.kill('SIGKILL');
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (err) {
    console.error('could not remove Chrome profile', err && err.message);
  }
}

if (failures.length) {
  console.error('browser smoke failed (' + failures.length + ')');
  process.exit(1);
}
console.log('browser smoke passed');
