/**
 * Enchanted-forest dressing for the renderer.
 * Placement uses its own seed so the shared layout stream (houses, forest
 * spots, blooms, fields) stays where `sim/layout.js` put it. Nothing here
 * writes simulation state. Night glow is applied later from `tod`.
 */
import * as THREE from 'three';
import { clamp } from '../sim/math.js';
import { mulberry32 } from '../sim/rng.js';
import { distToRiver, riverHalfW } from '../sim/river.js';
import { VISUAL_RIVER, visualRiverFrame } from './visual-river.js';
import { groundHeight, radiusAt } from '../sim/terrain.js';
import { cloneModel, finishParts, instancedFromGltf, setParts } from './art-kit.js';

const TAU = Math.PI * 2;
/** Renderer-only stream. Not `WORLD_SEED`. */
const LUSH_SEED = 0x15a21e;

function mistTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.5)');
  grd.addColorStop(0.42, 'rgba(255,255,255,0.14)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @param {{ scene: THREE.Scene, phone?: boolean, foliage?: number, blocked?: (x: number, z: number) => boolean }} opts
 */
export function createJungle({ scene, phone = false, foliage = 1, blocked, art = null }) {
  const rng = mulberry32(LUSH_SEED);
  const dummy = new THREE.Object3D();
  const col = (hex) => new THREE.Color(hex);
  const deny = (x, z) => (blocked ? blocked(x, z) : false);
  const onIsle = (x, z, margin) => Math.hypot(x, z) <= radiusAt(Math.atan2(z, x)) - margin;

  function addInstanced(geo, mat, cap) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  function setInst(mesh, i, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  function finish(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  const tallPlants = [];
  const reedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });
  const fernMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const mossRockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xd5e4cc, roughness: 0.82 });
  const capEmerald = new THREE.MeshStandardMaterial({ color: 0xe7ffe9, emissive: 0x1c8f58, emissiveIntensity: 0.08, roughness: 0.42 });
  const capTeal = new THREE.MeshStandardMaterial({ color: 0xe4fff8, emissive: 0x178a84, emissiveIntensity: 0.08, roughness: 0.42 });
  const glowFernMat = new THREE.MeshStandardMaterial({ color: 0x3d9a62, emissive: 0x1f9a62, emissiveIntensity: 0.06, roughness: 0.6, flatShading: true });
  const pipMat = new THREE.MeshStandardMaterial({ color: 0xd8fff4, emissive: 0x249884, emissiveIntensity: 0.05, roughness: 0.35 });
  const shoreMat = new THREE.MeshStandardMaterial({
    color: 0x0c3330, emissive: 0x1a8f78, emissiveIntensity: 0, roughness: 0.4,
    transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const hazeMat = new THREE.MeshBasicMaterial({
    map: mistTexture(), color: 0xd7f0dc, transparent: true, opacity: 0.16,
    depthWrite: false, fog: false, side: THREE.DoubleSide,
  });
  const dayMist = col('#d7f0dc');
  const duskMist = col('#f0ddb8');
  const nightMist = col('#1c4a48');

  const dens = Math.max(0.35, foliage);
  const reedN = Math.round((phone ? 90 : 160) * dens);
  const fernN = Math.round((phone ? 80 : 140) * dens);
  const mossN = Math.round((phone ? 24 : 40) * dens);
  const shroomN = Math.round((phone ? 32 : 56) * dens);
  const glowFernN = Math.round((phone ? 64 : 96) * dens);
  const pipN = Math.round((phone ? 42 : 70) * dens);
  const hazeN = Math.round((phone ? 8 : 12) * Math.max(0.5, dens));
  const bushN = Math.round((phone ? 36 : 70) * dens);
  const bloomN = Math.round((phone ? 28 : 54) * dens);
  const vineN = Math.round((phone ? 18 : 36) * dens);

  const reedTints = ['#1b7344', '#125e48', '#2c8a50', '#0e5854', '#3a8648', '#1a6e58'].map(col);
  const fernTints = ['#1f7a42', '#14684e', '#348a48', '#0f6158', '#4a9444', '#1d7460'].map(col);
  const mossTints = ['#4d6e58', '#3e6550', '#5e7e62', '#2f5c4e', '#6a8468'].map(col);

  const reedMesh = addInstanced(new THREE.ConeGeometry(0.22, 1, 5), reedMat, reedN);
  let ri = 0;
  for (let i = 3; i < VISUAL_RIVER.length - 3 && ri < reedN; i += phone ? 2 : 1) {
    const frame = visualRiverFrame(i);
    const hw = riverHalfW(i);
    for (const side of [-1, 1]) {
      if (ri >= reedN) break;
      const along = (rng() - 0.5) * 1.4;
      const off = hw + 1.05 + rng() * 2.15;
      const x = VISUAL_RIVER[i].x + frame.nx * off * side + frame.tx * along;
      const z = VISUAL_RIVER[i].z + frame.nz * off * side + frame.tz * along;
      if (!onIsle(x, z, 2.1) || distToRiver(x, z) < 1.65 || deny(x, z)) continue;
      const s = 0.75 + rng() * 1.25;
      setInst(reedMesh, ri, x, groundHeight(x, z) + s * 0.46, z, s * (0.32 + rng() * 0.22), s, s * (0.28 + rng() * 0.2), rng() * TAU, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.16);
      reedMesh.setColorAt(ri, reedTints[ri % reedTints.length]);
      ri++;
    }
  }
  reedMesh.count = ri;
  finish(reedMesh);
  if (art && art.models && art.models.grass_1) {
    reedMesh.visible = false;
    const reedArt = instancedFromGltf(scene, art.models.grass_1, reedN, { receive: true, textures: art.textures });
    for (let i = 0; i < ri; i++) {
      reedMesh.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      dummy.position.y -= dummy.scale.y * 0.46;
      dummy.scale.setScalar(1.7 + (i % 4) * 0.12);
      setParts(reedArt, i, dummy);
    }
    finishParts(reedArt, ri);
  }

  const fernMesh = addInstanced(new THREE.ConeGeometry(0.7, 1, 6), fernMat, fernN);
  let fi = 0;
  let fernTries = 0;
  while (fi < fernN && fernTries < 2200) {
    fernTries++;
    const bank = rng() < 0.62;
    let x;
    let z;
    if (bank) {
      const i = 4 + ((rng() * (VISUAL_RIVER.length - 8)) | 0);
      const frame = visualRiverFrame(i);
      const side = rng() < 0.5 ? -1 : 1;
      const off = riverHalfW(i) + 2.2 + rng() * 3.4;
      x = VISUAL_RIVER[i].x + frame.nx * off * side;
      z = VISUAL_RIVER[i].z + frame.nz * off * side;
    } else {
      const a = rng() * TAU;
      const r = 12 + Math.sqrt(rng()) * 74;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }
    if (!onIsle(x, z, 2.4) || distToRiver(x, z) < 1.8 || deny(x, z)) continue;
    const s = 0.55 + rng() * 0.95;
    setInst(fernMesh, fi, x, groundHeight(x, z) + s * 0.28, z, s * (0.85 + rng() * 0.45), s * 0.62, s * (0.8 + rng() * 0.4), rng() * TAU, (rng() - 0.5) * 0.18, (rng() - 0.5) * 0.14);
    fernMesh.setColorAt(fi, fernTints[fi % fernTints.length].clone().multiplyScalar(0.9 + rng() * 0.22));
    fi++;
  }
  fernMesh.count = fi;
  finish(fernMesh);

  const mossMesh = addInstanced(new THREE.DodecahedronGeometry(1, 0), mossRockMat, mossN);
  let mi = 0;
  let mossTries = 0;
  while (mi < mossN && mossTries < 900) {
    mossTries++;
    const i = 4 + ((rng() * (VISUAL_RIVER.length - 8)) | 0);
    const frame = visualRiverFrame(i);
    const side = rng() < 0.5 ? -1 : 1;
    const off = riverHalfW(i) + 1.6 + rng() * 5.5;
    const x = VISUAL_RIVER[i].x + frame.nx * off * side;
    const z = VISUAL_RIVER[i].z + frame.nz * off * side;
    if (!onIsle(x, z, 2.2) || deny(x, z)) continue;
    const s = 0.28 + rng() * 0.55;
    setInst(mossMesh, mi, x, groundHeight(x, z) + s * 0.28, z, s * (0.9 + rng() * 0.4), s * (0.45 + rng() * 0.3), s * (0.85 + rng() * 0.4), rng() * TAU, rng() * 0.4, rng() * 0.4);
    mossMesh.setColorAt(mi, mossTints[mi % mossTints.length]);
    mi++;
  }
  mossMesh.count = mi;
  finish(mossMesh);

  const stemMesh = addInstanced(new THREE.CylinderGeometry(0.05, 0.07, 1, 5), stemMat, shroomN);
  const capE = addInstanced(new THREE.SphereGeometry(1, 7, 5, 0, TAU, 0, Math.PI / 2), capEmerald, shroomN);
  const capT = addInstanced(new THREE.SphereGeometry(1, 7, 5, 0, TAU, 0, Math.PI / 2), capTeal, shroomN);
  let si = 0;
  let ei = 0;
  let ti = 0;
  let shroomTries = 0;
  while (si < shroomN && shroomTries < 1600) {
    shroomTries++;
    const a = rng() * TAU;
    const r = 8 + Math.sqrt(rng()) * 76;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!onIsle(x, z, 3.2) || distToRiver(x, z) < 2.2 || deny(x, z)) continue;
    const y = groundHeight(x, z);
    const h = 0.32 + rng() * 0.42;
    const s = 0.22 + rng() * 0.2;
    setInst(stemMesh, si, x, y + h * 0.5, z, 1, h, 1);
    const emerald = si % 2 === 0;
    if (emerald && ei < shroomN) setInst(capE, ei++, x, y + h * 0.92, z, s, s * 0.7, s, rng() * 0.4);
    else if (ti < shroomN) setInst(capT, ti++, x, y + h * 0.92, z, s, s * 0.7, s, rng() * 0.4);
    si++;
  }
  stemMesh.count = si;
  capE.count = ei;
  capT.count = ti;
  finish(stemMesh);
  finish(capE);
  finish(capT);
  const glowArt = [];
  if (art && art.models && art.models.glow_1) {
    stemMesh.visible = false;
    capE.visible = false;
    capT.visible = false;
    const parts = instancedFromGltf(scene, art.models.glow_1, shroomN, { receive: true, textures: art.textures });
    for (let i = 0; i < si; i++) {
      stemMesh.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      dummy.position.y -= dummy.scale.y * 0.5;
      dummy.scale.setScalar(1.25);
      setParts(parts, i, dummy);
    }
    finishParts(parts, si);
    for (const mesh of parts) {
      mesh.material.emissive = new THREE.Color(0x5ee0c4);
      mesh.material.emissiveIntensity = 0.16;
    }
    glowArt.push(...parts);
  }

  const glowFernMesh = addInstanced(new THREE.ConeGeometry(0.85, 1, 6), glowFernMat, glowFernN);
  let gi = 0;
  let glowTries = 0;
  while (gi < glowFernN && glowTries < 1400) {
    glowTries++;
    const a = rng() * TAU;
    const r = 10 + Math.sqrt(rng()) * 72;
    const x = Math.cos(a) * r + (rng() - 0.5) * 2.4;
    const z = Math.sin(a) * r + (rng() - 0.5) * 2.4;
    if (!onIsle(x, z, 3) || distToRiver(x, z) < 2.4 || deny(x, z)) continue;
    const s = 0.85 + rng() * 0.9;
    setInst(glowFernMesh, gi, x, groundHeight(x, z) + s * 0.3, z, s, s * 0.7, s, rng() * TAU, (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.16);
    gi++;
  }
  glowFernMesh.count = gi;
  finish(glowFernMesh);

  const pipMesh = addInstanced(new THREE.SphereGeometry(0.16, 6, 5), pipMat, pipN);
  let pi = 0;
  for (let i = 5; i < VISUAL_RIVER.length - 5 && pi < pipN; i += phone ? 3 : 2) {
    const frame = visualRiverFrame(i);
    for (const side of [-1, 1]) {
      if (pi >= pipN) break;
      const off = riverHalfW(i) + 0.35 + rng() * 0.85;
      const x = VISUAL_RIVER[i].x + frame.nx * off * side;
      const z = VISUAL_RIVER[i].z + frame.nz * off * side;
      if (!onIsle(x, z, 1.8) || deny(x, z)) continue;
      const s = 0.7 + rng() * 0.8;
      setInst(pipMesh, pi, x, groundHeight(x, z) + 0.12, z, s, s * 0.45, s);
      pi++;
    }
  }
  pipMesh.count = pi;
  finish(pipMesh);

  {
    const line = VISUAL_RIVER;
    const n = line.length;
    const pos = [];
    const uv = [];
    const idx = [];
    const across = 3;
    for (let i = 0; i < n; i++) {
      const frame = visualRiverFrame(i);
      const hw = riverHalfW(i) + 1.35;
      for (let k = 0; k < across; k++) {
        const u = k / (across - 1);
        const off = (u - 0.5) * 2 * hw;
        const x = line[i].x + frame.nx * off;
        const z = line[i].z + frame.nz * off;
        pos.push(x, groundHeight(x, z) + 0.07, z);
        uv.push(u, i / n);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < across - 1; k++) {
        const a = i * across + k;
        const b = a + 1;
        const c = a + across;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const shore = new THREE.Mesh(geo, shoreMat);
    shore.renderOrder = 1;
    shore.frustumCulled = false;
    scene.add(shore);
  }

  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const bushMesh = addInstanced(new THREE.IcosahedronGeometry(1, 0), bushMat, bushN);
  const bushTints = ['#1f7a42', '#14684e', '#2f8a48', '#0f6158', '#3d8a40'].map(col);
  let bi = 0;
  let bushTries = 0;
  while (bi < bushN && bushTries < 1800) {
    bushTries++;
    const a = rng() * TAU;
    const r = 10 + Math.sqrt(rng()) * 78;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!onIsle(x, z, 2.6) || distToRiver(x, z) < 2.2 || deny(x, z)) continue;
    const s = 0.45 + rng() * 0.7;
    setInst(bushMesh, bi, x, groundHeight(x, z) + s * 0.38, z, s * 1.15, s * 0.72, s * 1.05, rng() * TAU);
    bushMesh.setColorAt(bi, bushTints[bi % bushTints.length]);
    bi++;
  }
  bushMesh.count = bi;
  finish(bushMesh);
  if (art && art.models && art.models.bush) {
    bushMesh.visible = false;
    const parts = instancedFromGltf(scene, art.models.bush, bushN, { receive: true, textures: art.textures });
    for (let i = 0; i < bi; i++) {
      bushMesh.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      dummy.position.y -= dummy.scale.y * 0.38;
      dummy.scale.setScalar(Math.max(dummy.scale.x, 0.7) * 1.15);
      setParts(parts, i, dummy);
    }
    finishParts(parts, bi);
  }
  if (art && art.models && art.models.flower) {
    const flowerN = Math.round((phone ? 40 : 72) * dens);
    const parts = instancedFromGltf(scene, art.models.flower, flowerN, { receive: true, textures: art.textures });
    for (const mesh of parts) {
      mesh.material.emissive = new THREE.Color(0x3dcaa8);
      mesh.material.emissiveIntensity = 0.08;
      glowArt.push(...parts);
    }
    let placed = 0;
    let tries = 0;
    while (placed < flowerN && tries < 1400) {
      tries++;
      const a = rng() * TAU;
      const r = 8 + Math.sqrt(rng()) * 74;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!onIsle(x, z, 3) || distToRiver(x, z) < 2.2 || deny(x, z)) continue;
      dummy.position.set(x, groundHeight(x, z), z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.setScalar(1.35 + rng() * 0.7);
      setParts(parts, placed, dummy);
      placed++;
    }
    finishParts(parts, placed);
  }

  const bloomStem = addInstanced(new THREE.CylinderGeometry(0.03, 0.045, 1, 5), stemMat, bloomN);
  const bloomPetal = addInstanced(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshStandardMaterial({
    color: 0xe8fff4, emissive: 0x3dcaa0, emissiveIntensity: 0.08, roughness: 0.35,
  }), bloomN);
  const petalMat = bloomPetal.material;
  let bfi = 0;
  let bloomTries = 0;
  while (bfi < bloomN && bloomTries < 1600) {
    bloomTries++;
    const a = rng() * TAU;
    const r = 8 + Math.sqrt(rng()) * 76;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!onIsle(x, z, 3) || distToRiver(x, z) < 2.4 || deny(x, z)) continue;
    const y = groundHeight(x, z);
    const h = 0.38 + rng() * 0.4;
    setInst(bloomStem, bfi, x, y + h * 0.5, z, 1, h, 1);
    setInst(bloomPetal, bfi, x, y + h * 0.95, z, 0.16 + rng() * 0.1, 0.1, 0.16 + rng() * 0.1);
    bfi++;
  }
  bloomStem.count = bloomPetal.count = bfi;
  finish(bloomStem);
  finish(bloomPetal);

  const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f7a60, roughness: 0.9 });
  const vineMesh = addInstanced(new THREE.CylinderGeometry(0.035, 0.02, 1, 4), vineMat, vineN);
  let vi = 0;
  let vineTries = 0;
  while (vi < vineN && vineTries < 900) {
    vineTries++;
    const a = rng() * TAU;
    const edge = radiusAt(a) - 2.4 - rng() * 3.2;
    const x = Math.cos(a) * edge;
    const z = Math.sin(a) * edge;
    if (deny(x, z)) continue;
    const len = 2.4 + rng() * 4.8;
    setInst(vineMesh, vi, x, groundHeight(x, z) - len * 0.35, z, 1, len, 1, rng() * TAU, 0.15, 0.1);
    vi++;
  }
  vineMesh.count = vi;
  finish(vineMesh);

  const hazeMesh = addInstanced(new THREE.PlaneGeometry(1, 1), hazeMat, hazeN);
  let hi = 0;
  const step = Math.max(8, Math.floor((VISUAL_RIVER.length - 8) / hazeN));
  for (let i = 6; i < VISUAL_RIVER.length - 6 && hi < hazeN; i += step) {
    const p = VISUAL_RIVER[i];
    const s = phone ? 16 : 20;
    setInst(hazeMesh, hi, p.x, groundHeight(p.x, p.z) + 2.4, p.z, s, s * 0.72, 1, 0, -Math.PI / 2, 0);
    hi++;
  }
  hazeMesh.count = hi;
  finish(hazeMesh);

  /**
   * @param {number} elapsed
   * @param {number} night
   * @param {number} dusk
   */
  function plant(name, count, scale, glow, tall = false) {
    if (!art || !art.models || !art.models[name]) return;
    const parts = instancedFromGltf(scene, art.models[name], count, { receive: true, textures: art.textures });
    if (glow) {
      for (const mesh of parts) {
        mesh.material.emissive = new THREE.Color(0x3dcaa8);
        mesh.material.emissiveIntensity = 0.08;
        glowArt.push(mesh);
      }
    }
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 18) {
      tries++;
      const a = rng() * TAU;
      const r = 8 + Math.sqrt(rng()) * 76;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!onIsle(x, z, 3) || distToRiver(x, z) < 2.4 || deny(x, z)) continue;
      dummy.position.set(x, groundHeight(x, z), z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.setScalar(scale * (0.85 + rng() * 0.4));
      setParts(parts, placed, dummy);
      if (tall) {
        dummy.updateMatrix();
        tallPlants.push({ x, z, parts, index: placed, matrix: dummy.matrix.clone(), hidden: false });
      }
      placed++;
    }
    finishParts(parts, placed);
  }

  function clearNear(points, radius) {
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const plant of tallPlants) {
      const near = points.some((p) => Math.hypot(p.x - plant.x, p.z - plant.z) < (Number.isFinite(p.r) ? p.r : radius));
      if (near === plant.hidden) continue;
      plant.hidden = near;
      const matrix = near ? hide : plant.matrix;
      for (const mesh of plant.parts) {
        mesh.setMatrixAt(plant.index, matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  plant('plant_big', Math.round((phone ? 28 : 48) * dens), 1.15, false, true);
  plant('plant_fan', Math.round((phone ? 22 : 40) * dens), 1.05, false, true);
  plant('fern_soft', Math.round((phone ? 36 : 64) * dens), 1.2, false);
  plant('bush_soft', Math.round((phone ? 18 : 32) * dens), 1.1, false);
  plant('bush_flower', Math.round((phone ? 14 : 26) * dens), 1.05, true);
  plant('flower_soft', Math.round((phone ? 24 : 42) * dens), 1.15, true);
  plant('bamboo', Math.round((phone ? 16 : 28) * dens), 1.2, false, true);
  plant('mushroom_soft', Math.round((phone ? 12 : 22) * dens), 1.1, true);

  if (art && art.models && art.models.lily) {
    const lilyN = Math.round((phone ? 18 : 32) * dens);
    const parts = instancedFromGltf(scene, art.models.lily, lilyN, { receive: true, textures: art.textures });
    let placed = 0;
    for (let i = 6; i < VISUAL_RIVER.length - 6 && placed < lilyN; i += 3) {
      const frame = visualRiverFrame(i);
      const side = placed % 2 === 0 ? -1 : 1;
      const off = riverHalfW(i) * 0.45;
      const x = VISUAL_RIVER[i].x + frame.nx * off * side;
      const z = VISUAL_RIVER[i].z + frame.nz * off * side;
      dummy.position.set(x, groundHeight(x, z) + 0.16, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.setScalar(2.4);
      setParts(parts, placed, dummy);
      placed++;
    }
    finishParts(parts, placed);
  }

  if (art && art.models && art.models.vine) {
    const vineArtN = Math.round((phone ? 10 : 18) * dens);
    for (let i = 0; i < vineArtN; i++) {
      const a = rng() * TAU;
      const edge = radiusAt(a) - 2.6;
      const node = cloneModel(art.models.vine, art.textures);
      if (!node) break;
      node.position.set(Math.cos(a) * edge, groundHeight(Math.cos(a) * edge, Math.sin(a) * edge) - 0.4, Math.sin(a) * edge);
      node.rotation.y = a;
      node.scale.setScalar(1.1);
      scene.add(node);
    }
  }

  if (art && art.models && art.models.moss_hang) {
    const mossArtN = Math.round((phone ? 12 : 22) * dens);
    for (let i = 0; i < mossArtN; i++) {
      const a = rng() * TAU;
      const edge = radiusAt(a) - 3.4 - rng() * 2.2;
      const node = cloneModel(art.models.moss_hang, art.textures);
      if (!node) break;
      const x = Math.cos(a) * edge;
      const z = Math.sin(a) * edge;
      node.position.set(x, groundHeight(x, z) + 1.4, z);
      node.rotation.y = a;
      node.scale.setScalar(1.35);
      scene.add(node);
    }
  }

  function update(elapsed, night, dusk) {
    const bio = clamp(Math.max(night, dusk * 0.5), 0, 1);
    const pulse = 0.86 + 0.14 * Math.sin(elapsed * 1.2);
    const pulseB = 0.86 + 0.14 * Math.sin(elapsed * 1.55 + 1.1);
    capEmerald.emissiveIntensity = (0.06 + bio * 1.02) * pulse;
    capTeal.emissiveIntensity = (0.05 + bio * 0.96) * pulseB;
    for (const mesh of glowArt) mesh.material.emissiveIntensity = (0.12 + bio * 2.7) * pulse;
    glowFernMat.emissiveIntensity = (0.04 + bio * 0.88) * pulse;
    pipMat.emissiveIntensity = (0.04 + bio * 1.05) * pulseB;
    petalMat.emissiveIntensity = (0.05 + bio * 1.15) * pulse;
    petalMat.color.setRGB(0.55 + bio * 0.4, 0.85 + bio * 0.12, 0.7 + bio * 0.2);
    shoreMat.emissiveIntensity = bio * 0.8;
    shoreMat.opacity = 0.08 + bio * 0.5;
    hazeMat.color.copy(dayMist).lerp(duskMist, clamp(dusk, 0, 1)).lerp(nightMist, clamp(night, 0, 1));
    hazeMat.opacity = 0.015 + dusk * 0.04 + night * 0.06;
  }

  return { update, clearNear, plants: tallPlants };
}
