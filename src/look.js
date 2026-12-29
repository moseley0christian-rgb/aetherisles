/**
 * Procedural canvas textures and small shader snippets for the renderer.
 * No binary assets. Visual only.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;

function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y) {
  return noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17;
}

/**
 * @param {number} size
 * @param {(g: CanvasRenderingContext2D, s: number) => void} draw
 * @param {boolean} [repeat]
 */
export function canvasTex(size, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function makeGroundTexture() {
  return canvasTex(512, (g, s) => {
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const n = fbm(x * 0.035, y * 0.035);
        const n2 = fbm(x * 0.11 + 8, y * 0.11);
        const moss = fbm(x * 0.02 + 20, y * 0.02);
        const i = (y * s + x) * 4;
        const lush = 0.42 + n * 0.38;
        img.data[i] = Math.round(28 + n2 * 36 + moss * 18);
        img.data[i + 1] = Math.round(78 + lush * 90);
        img.data[i + 2] = Math.round(42 + n * 28 + (1 - moss) * 10);
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    g.globalAlpha = 0.18;
    for (let i = 0; i < 900; i++) {
      g.fillStyle = i % 3 ? '#1d6a40' : '#3d8a48';
      g.beginPath();
      g.ellipse(hash(i, 2) * s, hash(i, 5) * s, 2 + hash(i, 7) * 7, 1 + hash(i, 9) * 3, hash(i, 1) * TAU, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  });
}

export function makeCanopyTexture() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#14543c';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 340; i++) {
      const x = hash(i, 1) * s;
      const y = hash(i, 2) * s;
      const r = 5 + hash(i, 3) * 16;
      g.fillStyle = ['#1c7a48', '#2f9a58', '#146858', '#3aaa62', '#0f5e48', '#4aaa58'][(hash(i, 4) * 6) | 0];
      g.globalAlpha = 0.55;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.55, hash(i, 5) * TAU, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  });
}

export function makePathTexture() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#b08958';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = ['#9a7348', '#c4a06a', '#8a6840', '#d2b48a'][(hash(i, 3) * 4) | 0];
      g.globalAlpha = 0.35;
      g.fillRect(hash(i, 1) * s, hash(i, 2) * s, 2 + hash(i, 4) * 6, 1 + hash(i, 5) * 3);
    }
    g.globalAlpha = 1;
  });
}

export function makeThatchTexture() {
  return canvasTex(128, (g, s) => {
    g.fillStyle = '#8d6a3a';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3) {
      g.strokeStyle = y % 6 ? '#7a5a30' : '#a07a44';
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(s, y + 1);
      g.stroke();
    }
  });
}

export function mistSprite() {
  return canvasTex(128, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.16)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  }, false);
}
