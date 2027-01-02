import * as THREE from 'three';

const callbacks = [];
let activeInput = null;
let started = false;

export function createScene(options = {}) {
  const container = options.container || document.body;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.background || '#06171d');
  const camera = new THREE.PerspectiveCamera(50, (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight), 0.1, 1000);
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 0, 0);
  if (options.lights !== false) {
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4b38, 1.2));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(6, 12, 8);
    scene.add(d);
  }
  let draw = function () { renderer.render(scene, camera); };
  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    const now = t * 0.001;
    let dt = last ? now - last : 0.016;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (dt < 0.0001) dt = 0.0001;
    if (activeInput) activeInput.update();
    for (const fn of callbacks.slice()) {
      try { fn(dt, now); } catch (err) { console.error(err); }
    }
    if (callbacks.length) {
      try { draw(); } catch (err) { console.error(err); }
    }
    if (activeInput) activeInput.endFrame();
  }
  if (!started) {
    started = true;
    requestAnimationFrame(frame);
  }
  return {
    THREE: THREE,
    scene: scene,
    camera: camera,
    renderer: renderer,
    controls: null,
    onFrame: function (fn) {
      callbacks.push(fn);
      return function () { const i = callbacks.indexOf(fn); if (i >= 0) callbacks.splice(i, 1); };
    },
    setRender: function (fn) { if (typeof fn === 'function') draw = fn; },
    resize: resize
  };
}

function ensureTouchCss() {
  if (document.getElementById('ak-touch-style')) return;
  const style = document.createElement('style');
  style.id = 'ak-touch-style';
  style.textContent = [
    '.ak-touch{position:fixed;inset:0;z-index:22;pointer-events:none;display:none;font-family:Segoe UI,system-ui,sans-serif;user-select:none;-webkit-user-select:none}',
    '.ak-touch.ak-enabled{display:block}',
    'body:not([data-play="possess"]):not([data-play="god"]) .ak-stick{display:none}',
    'body.power-armed .ak-stick{display:none}',
    '.ak-stick{position:absolute;left:calc(env(safe-area-inset-left,0px) + 14px);bottom:calc(env(safe-area-inset-bottom,0px) + 16px);width:118px;height:118px;border-radius:50%;background:radial-gradient(circle at 40% 32%,rgba(143,244,226,.14),rgba(7,24,30,.52));border:1px solid rgba(154,240,226,.3);box-shadow:0 12px 30px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.1);pointer-events:auto;touch-action:none}',
    'body[data-play="god"] .ak-stick{bottom:var(--god-stick-bottom, calc(env(safe-area-inset-bottom,0px) + 228px))}',
    '.ak-stick-knob{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px;border-radius:50%;background:radial-gradient(circle at 36% 30%,#b6fff0,#4ab7bd 65%,#1b5968);border:1px solid rgba(255,255,255,.55);box-shadow:0 0 18px rgba(111,230,255,.4);pointer-events:none}',
    '@media (max-height:480px) and (max-width:940px){.ak-stick{width:72px;height:72px;bottom:calc(env(safe-area-inset-bottom,0px) + 8px)}.ak-stick-knob{width:32px;height:32px;margin:-16px}body[data-play="god"] .ak-stick{bottom:var(--god-stick-bottom, calc(env(safe-area-inset-bottom,0px) + 8px))}}',
    '.ak-buttons{position:absolute;right:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);width:190px;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;pointer-events:none}',
    '.ak-btn{pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;min-height:46px;padding:4px 2px;border-radius:13px;border:1px solid rgba(154,240,226,.3);background:rgba(7,24,30,.66);color:#eef9f5;font:600 9.5px/1.15 Segoe UI,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;box-shadow:0 8px 20px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.08);backdrop-filter:blur(8px)}',
    '.ak-btn.is-down{background:rgba(255,216,138,.28);border-color:rgba(255,216,138,.7);color:#fff8e6}'
  ].join('');
  document.head.appendChild(style);
}

export function createInput(actions = {}, options = {}) {
  const keyMap = new Map();
  const down = new Set();
  const just = new Set();
  const actionNames = Object.keys(actions);
  const virtual = { x: 0, y: 0 };
  const padPrev = {};
  const touchButtons = [];
  const block = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

  function addKey(code, entry) {
    if (!code) return;
    if (!keyMap.has(code)) keyMap.set(code, []);
    keyMap.get(code).push(entry);
  }
  for (const name of actionNames) {
    const def = actions[name] || {};
    if (def.keys) for (const code of def.keys) addKey(code, { name: name, kind: 'button' });
    if (def.axis) {
      for (const code of def.axis.negative || []) addKey(code, { name: name, kind: 'axis' });
      for (const code of def.axis.positive || []) addKey(code, { name: name, kind: 'axis' });
    }
  }
  function onKeyDown(e) {
    const code = e.code;
    if (!code || !keyMap.has(code)) return;
    if (block.has(code)) e.preventDefault();
    if (!e.repeat) {
      for (const entry of keyMap.get(code)) if (entry.kind === 'button') just.add(entry.name);
    }
    down.add(code);
  }
  function onKeyUp(e) { down.delete(e.code); }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', function () { down.clear(); if (stick) setStick(0, 0, stick); });

  function gamepadList() {
    try { return navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch (e) { return []; }
  }
  function padAxis(index) {
    let best = 0;
    for (const pad of gamepadList()) {
      if (!pad || !pad.axes || typeof pad.axes[index] !== 'number') continue;
      let v = pad.axes[index];
      if (index === 1) v = -v;
      if (Math.abs(v) < 0.18) v = 0;
      if (Math.abs(v) > Math.abs(best)) best = v;
    }
    return best;
  }
  function axis(name) {
    const def = actions[name];
    if (!def || !def.axis) return 0;
    let v = 0;
    for (const code of def.axis.negative || []) if (down.has(code)) v -= 1;
    for (const code of def.axis.positive || []) if (down.has(code)) v += 1;
    if (name === 'moveX') v += virtual.x;
    else if (name === 'moveY') v += virtual.y;
    if (typeof def.axis.gamepadAxis === 'number') v += padAxis(def.axis.gamepadAxis);
    return Math.max(-1, Math.min(1, v));
  }

  let stick = null;
  function setStick(nx, ny, root) {
    virtual.x = nx; virtual.y = ny;
    const knob = root && root.querySelector('.ak-stick-knob');
    if (knob) knob.style.transform = 'translate(' + (nx * 32).toFixed(1) + 'px,' + (-ny * 32).toFixed(1) + 'px)';
  }
  function enableTouch() {
    if (options.touch === false || !touchRoot) return;
    touchRoot.classList.add('ak-enabled');
  }
  let touchRoot = null;
  if (options.touch !== false) {
    ensureTouchCss();
    touchRoot = document.createElement('div');
    touchRoot.className = 'ak-touch';
    const stickEl = document.createElement('div');
    stickEl.className = 'ak-stick';
    const knob = document.createElement('div');
    knob.className = 'ak-stick-knob';
    stickEl.appendChild(knob);
    touchRoot.appendChild(stickEl);
    const buttonWrap = document.createElement('div');
    buttonWrap.className = 'ak-buttons';
    for (const name of actionNames) {
      const def = actions[name];
      if (!def || def.axis || !def.touch) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ak-btn';
      b.textContent = def.touch || name;
      b.dataset.action = name;
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        b.classList.add('is-down');
        just.add(name);
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });
      const up = function (e) { b.classList.remove('is-down'); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      buttonWrap.appendChild(b);
      touchButtons.push(name);
    }
    if (touchButtons.length) touchRoot.appendChild(buttonWrap);
    document.body.appendChild(touchRoot);
    let stickId = null;
    function moveStick(e) {
      const r = stickEl.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.36);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.36);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      setStick(dx, -dy, stickEl);
    }
    stickEl.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      stick = stickEl; stickId = e.pointerId;
      try { stickEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      moveStick(e);
    });
    stickEl.addEventListener('pointermove', function (e) { if (stickId === e.pointerId) moveStick(e); });
    const release = function (e) { if (stickId === e.pointerId) { stickId = null; setStick(0, 0, stickEl); } };
    stickEl.addEventListener('pointerup', release);
    stickEl.addEventListener('pointercancel', release);
    function phoneLayout() {
      try {
        return window.matchMedia('(max-width: 700px), (max-height: 480px) and (max-width: 940px)').matches;
      } catch (e) {
        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        return w <= 700 || (h <= 480 && w <= 940);
      }
    }
    function syncTouch() {
      if (phoneLayout()) enableTouch();
      else if (touchRoot) touchRoot.classList.remove('ak-enabled');
    }
    syncTouch();
    window.addEventListener('resize', syncTouch);
    try {
      const phoneMedia = window.matchMedia('(max-width: 700px), (max-height: 480px) and (max-width: 940px)');
      if (phoneMedia.addEventListener) phoneMedia.addEventListener('change', syncTouch);
    } catch (e) { /* matchMedia is optional */ }
    window.addEventListener('touchstart', enableTouch, { passive: true, once: true });
  }

  const api = {
    pressed: function (name) { return just.has(name); },
    held: function (name) { return down.has(name); },
    axis: axis,
    simulate: function (name, value) {
      const def = actions[name];
      if (def && def.axis) {
        if (name === 'moveX') virtual.x = Number(value) || 0;
        else if (name === 'moveY') virtual.y = Number(value) || 0;
      } else if (value) just.add(name);
    },
    trigger: function (name) { just.add(name); },
    update: function () {
      for (const name of actionNames) {
        const def = actions[name];
        if (!def || !def.gamepadButtons) continue;
        let pressedNow = false;
        for (const pad of gamepadList()) {
          if (!pad || !pad.buttons) continue;
          for (const idx of def.gamepadButtons) {
            const b = pad.buttons[idx];
            if (b && (b.pressed || b.value > 0.5)) pressedNow = true;
          }
        }
        const key = name;
        if (pressedNow && !padPrev[key]) just.add(name);
        padPrev[key] = pressedNow;
      }
    },
    endFrame: function () { just.clear(); },
    touchButtons: touchButtons,
    enableTouch: enableTouch
  };
  activeInput = api;
  return api;
}
