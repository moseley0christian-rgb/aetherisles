/**
 * Roads, river bridges, and the five architectural families.
 * Positions come from sim records. This file does not place them.
 */
import * as THREE from 'three';
import rules from '../data/buildings.json' with { type: 'json' };
import { FAMILIES } from '../sim/architecture.js';
import { createLayout } from '../sim/layout.js';
import { groundHeight } from '../sim/terrain.js';
import { makePathTexture, makeThatchTexture } from './look.js';
import { cloneModel, finishParts, instancedFromGltf, setParts } from './art-kit.js';
import { PLAZA, TREE_POS } from '../sim/terrain.js';

const CAP = rules.growth.softCap + 32;

/**
 * @param {THREE.Scene} scene
 * @param {THREE.BufferGeometry} geo
 * @param {THREE.Material} mat
 */
function meshOf(scene, geo, mat) {
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

/**
 * @param {{ scene: THREE.Scene }} opts
 */
export function createSettlementView({ scene, art = null }) {
  const dummy = new THREE.Object3D();
  const soot = new THREE.Color('#3a241c');
  const color = new THREE.Color();
  const bannerColor = new THREE.Color();
  const pathTex = (art && art.textures && art.textures.path_albedo) ? art.textures.path_albedo : makePathTexture();
  pathTex.repeat.set(2, 8);
  const thatchTex = (art && art.textures && art.textures.thatch_albedo) ? art.textures.thatch_albedo : makeThatchTexture();
  const houseArt = {};
  if (art && art.models) {
    for (const id of ['thatch', 'cottage', 'hall', 'brick', 'aether']) {
      if (art.models['house_' + id]) {
        houseArt[id] = instancedFromGltf(scene, art.models['house_' + id], CAP, { cast: true, receive: true, textures: art.textures });
        const family = FAMILIES.find((row) => row.id === id);
        if (family) {
          for (const mesh of houseArt[id]) {
            const label = (mesh.name || mesh.material.name || '').toLowerCase();
            if (mesh.material.map) {
              mesh.material.color.set('#ffffff');
              mesh.material.color.lerp(new THREE.Color(family.wall), id === 'aether' ? 0.42 : 0.16);
            } else if (label.includes('roof') || label.includes('chimney')) mesh.material.color.set(family.roof);
            else if (label.includes('banner')) mesh.material.color.set(family.trim);
            else mesh.material.color.set(family.wall);
            if (id === 'aether') {
              mesh.material.emissive = new THREE.Color('#3dcaa0');
              mesh.material.emissiveIntensity = 0.28;
            }
          }
        }
      }
    }
  }

  const geos = {
    hut: new THREE.CylinderGeometry(0.92, 1.08, 1, 10),
    roof: new THREE.ConeGeometry(1, 1, 8),
    steep: new THREE.ConeGeometry(1, 1, 4),
    box: new THREE.BoxGeometry(1, 1, 1),
    post: new THREE.CylinderGeometry(0.07, 0.09, 1, 6),
    column: new THREE.CylinderGeometry(0.12, 0.15, 1, 8),
    crystal: new THREE.OctahedronGeometry(0.45, 0),
    window: new THREE.BoxGeometry(0.28, 0.36, 0.08),
    plinth: new THREE.CylinderGeometry(0.78, 0.96, 0.38, 8),
    door: new THREE.BoxGeometry(0.38, 0.62, 0.08),
    chimney: new THREE.BoxGeometry(0.22, 0.55, 0.22),
    eave: new THREE.BoxGeometry(1, 0.08, 1),
  };

  /** @type {Record<string, { wall: THREE.InstancedMesh, roof: THREE.InstancedMesh, trim: THREE.InstancedMesh, glow: THREE.InstancedMesh, extra: THREE.InstancedMesh }>} */
  const families = {};
  for (const family of FAMILIES) {
    const wallMat = new THREE.MeshStandardMaterial({
      color: family.wall,
      roughness: family.id === 'aether' ? 0.32 : family.id === 'brick' ? 0.78 : 0.86,
      metalness: family.id === 'aether' ? 0.2 : 0.02,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: family.roof,
      map: family.id === 'thatch' ? thatchTex : null,
      roughness: 0.78,
      metalness: 0.04,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: family.trim, roughness: 0.7 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: family.glow,
      emissive: new THREE.Color(family.glow),
      emissiveIntensity: family.id === 'aether' || family.id === 'brick' ? 0.45 : 0.12,
      roughness: 0.4,
    });
    const extraMat = new THREE.MeshStandardMaterial({ color: family.trim, roughness: 0.74 });
    const wallGeo = family.id === 'thatch' ? geos.hut : family.id === 'aether' ? geos.plinth : geos.box;
    const roofGeo = family.id === 'hall' || family.id === 'aether' ? geos.steep : family.id === 'brick' ? geos.eave : geos.roof;
    const trimGeo = family.id === 'cottage' || family.id === 'hall' ? geos.column : family.id === 'aether' ? geos.crystal : geos.post;
    const glowGeo = family.id === 'brick' || family.id === 'aether' || family.id === 'hall' ? geos.window : geos.crystal;
    const extraGeo = family.id === 'thatch' ? geos.door : family.id === 'aether' ? geos.crystal : geos.chimney;
    families[family.id] = {
      wall: meshOf(scene, wallGeo, wallMat),
      roof: meshOf(scene, roofGeo, roofMat),
      trim: meshOf(scene, trimGeo, trimMat),
      glow: meshOf(scene, glowGeo, glowMat),
      extra: meshOf(scene, extraGeo, extraMat),
    };
  }

  const accent = meshOf(scene, new THREE.BoxGeometry(0.16, 0.7, 0.9), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }));

    const roadMat = new THREE.MeshStandardMaterial({ map: pathTex, normalMap: art && art.textures ? art.textures.path_normal || null : null, color: 0xffffff, roughness: 0.96, vertexColors: true, emissive: 0x1c7a70, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x8a5c3e, roughness: 0.84 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x6d4a32, roughness: 0.8 });
  const roadGroup = new THREE.Group();
  const bridgeGroup = new THREE.Group();
  scene.add(roadGroup, bridgeGroup);
  let roadKey = '';
  let bridgeKey = '';
  const propGroup = new THREE.Group();
  scene.add(propGroup);
  let propsPlaced = false;

  function placeProp(name, x, z, yaw, scale) {
    if (!art || !art.models || !art.models[name]) return;
    const node = cloneModel(art.models[name], art.textures);
    if (!node) return;
    node.position.set(x, groundHeight(x, z), z);
    node.rotation.y = yaw;
    node.scale.setScalar(scale);
    propGroup.add(node);
  }

  function placeVillageProps() {
    if (propsPlaced) return;
    propsPlaced = true;
    placeProp('prop_stall', PLAZA.x + 7.4, PLAZA.z - 2.2, 0.4, 1.15);
    placeProp('prop_cart', PLAZA.x - 6.8, PLAZA.z + 3.4, -0.7, 1.05);
    placeProp('prop_barrel', PLAZA.x + 5.6, PLAZA.z + 4.8, 0.2, 1);
    placeProp('prop_crate', PLAZA.x + 6.5, PLAZA.z + 4.2, 0.8, 1);
    placeProp('prop_bench', PLAZA.x - 4.2, PLAZA.z - 6.4, 0.3, 1.1);
    placeProp('prop_lantern', PLAZA.x + 3.2, PLAZA.z + 6.6, 0, 1.15);
    placeProp('prop_lantern', PLAZA.x - 3.4, PLAZA.z + 6.2, 0.4, 1.15);
    placeProp('prop_fence', TREE_POS.x + 5.5, TREE_POS.z + 2.2, 0.6, 1.2);
    placeProp('prop_fence', TREE_POS.x + 7.2, TREE_POS.z + 3.4, 0.6, 1.2);
  }

  function setPart(mesh, i, x, y, z, sx, sy, sz, ry, tint) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint);
  }

  function catmull(points, samples) {
    if (points.length < 2) return points.map((p) => ({ x: p.x, z: p.z }));
    const pts = [points[0], ...points, points[points.length - 1]];
    const out = [];
    for (let i = 1; i < pts.length - 2; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2];
      for (let s = 0; s < samples; s++) {
        const t = s / samples;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push({
          x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
        });
      }
    }
    out.push({ x: points[points.length - 1].x, z: points[points.length - 1].z });
    return out;
  }

  function pinned(p, bridges) {
    if (Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < 11) return true;
    for (const bridge of bridges || []) {
      if (Math.hypot(p.x - bridge.x, p.z - bridge.z) < (bridge.span || 8) * 0.62) return true;
    }
    return false;
  }

  function resample(points, step) {
    if (points.length < 2) return points.map((p) => ({ x: p.x, z: p.z }));
    const out = [{ x: points[0].x, z: points[0].z }];
    let carry = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const ax = points[i].x;
      const az = points[i].z;
      const bx = points[i + 1].x;
      const bz = points[i + 1].z;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-5) continue;
      let d = step - carry;
      while (d < len) {
        const t = d / len;
        out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t });
        d += step;
      }
      carry = len - (d - step);
    }
    const last = points[points.length - 1];
    const tail = out[out.length - 1];
    if (Math.hypot(tail.x - last.x, tail.z - last.z) > 0.05) out.push({ x: last.x, z: last.z });
    return out;
  }

  function organic(points, seed, bridges) {
    if (points.length < 2) return [];
    const controls = [];
    let walked = 0;
    controls.push({ x: points[0].x, z: points[0].z, pin: true });
    for (let i = 1; i < points.length; i++) {
      walked += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      if (walked >= 6.5 || i === points.length - 1 || pinned(points[i], bridges)) {
        controls.push({ x: points[i].x, z: points[i].z, pin: pinned(points[i], bridges) || i === points.length - 1 });
        walked = 0;
      }
    }
    for (let i = 1; i < controls.length - 1; i++) {
      if (controls[i].pin) continue;
      const a = controls[i - 1];
      const b = controls[i + 1];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;
      const along = i / (controls.length - 1);
      const fade = Math.sin(along * Math.PI);
      const amp = (4.8 + (seed % 3) * 0.55) * fade;
      const wobble = Math.sin(i * 1.15 + seed * 0.9) * amp + Math.sin(i * 0.47 + seed * 1.4) * amp * 0.38;
      controls[i].x += nx * wobble;
      controls[i].z += nz * wobble;
    }
    return resample(catmull(controls, 10), 0.55);
  }

  function outsidePlaza(line) {
    const segs = [];
    let cur = [];
    const clear = 7.5 + rules.road.width * 0.85 + 0.45;
    for (const p of line) {
      if (Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < clear) {
        if (cur.length > 1) segs.push(cur);
        cur = [];
      } else {
        cur.push(p);
      }
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }

  function ribbon(points, seed = 1) {
    const line = points;
    const n = line.length;
    if (n < 2) return;
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const across = 5;
    const dirt = new THREE.Color('#c4a06a');
    const worn = new THREE.Color('#a78452');
    const edge = new THREE.Color('#8fb56a');
    const frames = [];
    for (let i = 0; i < n; i++) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      frames.push({ nx: -tz / l, nz: tx / l });
    }
    for (let i = 0; i < n; i++) {
      let nx = frames[i].nx;
      let nz = frames[i].nz;
      if (i > 0 && i < n - 1) {
        nx = frames[i - 1].nx + frames[i].nx;
        nz = frames[i - 1].nz + frames[i].nz;
        const l = Math.hypot(nx, nz) || 1;
        nx /= l;
        nz /= l;
        const miter = Math.min(1.55, 1 / Math.max(0.45, nx * frames[i].nx + nz * frames[i].nz));
        nx *= miter;
        nz *= miter;
      }
      const halfW = rules.road.width * (0.78 + 0.08 * Math.sin(i * 0.17 + seed));
      const y = Math.max(
        groundHeight(line[i].x, line[i].z),
        groundHeight(line[i].x + frames[i].nx * halfW, line[i].z + frames[i].nz * halfW),
        groundHeight(line[i].x - frames[i].nx * halfW, line[i].z - frames[i].nz * halfW),
      ) + 0.2 + seed * 0.006;
      for (let k = 0; k < across; k++) {
        const u = k / (across - 1);
        const side = (u - 0.5) * 2;
        const x = line[i].x + nx * halfW * side;
        const z = line[i].z + nz * halfW * side;
        pos.push(x, y, z);
        uv.push(u, i * 0.22);
        const tint = Math.abs(side) > 0.72 ? edge : Math.abs(side) < 0.28 ? worn : dirt;
        col.push(tint.r, tint.g, tint.b);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < across - 1; k++) {
        const a = i * across + k;
        idx.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roadMat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    roadGroup.add(mesh);
  }

  function drawBridge(bridge, era) {
    const y = groundHeight(bridge.x, bridge.z) + 0.15;
    const model = era >= 5 && art && art.models && art.models.bridge_stone ? art.models.bridge_stone : (art && art.models ? art.models.bridge_wood : null);
    if (model) {
      const built = cloneModel(model, art.textures);
      if (built) {
        built.position.set(bridge.x, y, bridge.z);
        built.rotation.y = bridge.yaw;
        built.scale.set((bridge.span || 8) / 8, 1, 1.15);
        bridgeGroup.add(built);
        return;
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bridge.span, 0.22, rules.road.width * 2.7), deckMat);
    deck.position.set(bridge.x, y + 0.35, bridge.z);
    deck.rotation.y = bridge.yaw;
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridgeGroup.add(deck);
  }

  function clearGroup(group) {
    for (const child of group.children) {
      child.geometry.dispose();
    }
    group.clear();
  }

  function present(st) {
    const layout = createLayout();
    const era = typeof st.eraIndex === 'number' ? st.eraIndex : 0;
    placeVillageProps();
    const roads = st.roads || layout.roads;
    const bridges = st.bridges || layout.bridges;
    const roadSig = roads.map((r) => r.id + ':' + r.points.length).join('|');
    if (roadSig !== roadKey) {
      clearGroup(roadGroup);
      roads.forEach((road, index) => {
        const curved = organic(road.points, index + 1, bridges);
        for (const seg of outsidePlaza(curved)) ribbon(seg, index + 1);
      });
      roadKey = roadSig;
    }
    const bridgeSig = bridges.map((b) => b.id + ':' + b.riverIndex).join('|');
    if (bridgeSig !== bridgeKey) {
      clearGroup(bridgeGroup);
      for (const bridge of bridges) drawBridge(bridge, era);
      bridgeKey = bridgeSig;
    }

    const wearOf = new Map();
    for (const s of st.structures || []) {
      if (s.kind !== 'building') continue;
      const integrity = s.integrity == null ? 1 : s.integrity;
      wearOf.set(s.layoutIndex, {
        wear: s.collapsed ? 1 : Math.max(0, Math.min(1, 1 - integrity)),
        collapsed: !!s.collapsed,
        civId: s.civId,
        tierId: s.tierId,
        tier: s.tier,
      });
    }
    const banners = new Map();
    for (const civ of st.civs || []) banners.set(civ.id, civ.banner && civ.banner.color);

    const list = [];
    for (const b of layout.buildings) {
      if (b.unlockEra > era) continue;
      list.push(b);
    }
    for (const b of st.grownBuildings || []) list.push(b);

    const cursor = {};
    for (const family of FAMILIES) cursor[family.id] = 0;
    let accentI = 0;

    for (const b of list) {
      const mark = wearOf.get(b.layoutIndex != null ? b.layoutIndex : b.idx);
      if (mark && mark.collapsed) continue;
      const familyId = (mark && mark.tierId) || b.tierId;
      const family = FAMILIES.find((row) => row.id === familyId) || FAMILIES[((mark && mark.tier) || b.tier || 1) - 1];
      const slot = families[family.id];
      if (!slot) continue;
      const i = cursor[family.id]++;
      if (i >= CAP) continue;
      const wear = mark ? mark.wear : 0;
      const rot = b.rot || 0;
      const y = b.y == null ? groundHeight(b.x, b.z) : b.y;
      const scale = 1.04 + (b.variant || 0) * 0.3;
      const civId = (mark && mark.civId) || b.civId;
      const banner = civId ? banners.get(civId) : null;
      color.set(family.wall);
      if (banner) {
        bannerColor.set(banner);
        color.lerp(bannerColor, 0.2);
      }
      color.lerp(soot, wear);
      const roof = new THREE.Color(family.roof).lerp(soot, Math.min(1, wear * 0.92));
      const trim = new THREE.Color(family.trim);
      if (banner) trim.lerp(bannerColor, 0.55);
      const glow = new THREE.Color(family.glow);
      const hx = b.x;
      const hz = b.z;
      const fx = Math.sin(rot);
      const fz = Math.cos(rot);
      if (family.id === 'thatch') {
        setPart(slot.wall, i, hx, y + 0.85, hz, scale, 1.65, scale, rot, color);
        setPart(slot.roof, i, hx, y + 2.05, hz, scale * 1.42, 1.28, scale * 1.42, rot, roof);
        setPart(slot.trim, i, hx + fx * scale * 0.95, y + 0.78, hz + fz * scale * 0.95, 1, 1.55, 1, rot, trim);
        setPart(slot.glow, i, hx + fx * 0.15, y + 1.18, hz + fz * 0.15, 0.32, 0.32, 0.32, rot, glow);
        setPart(slot.extra, i, hx + fx * scale * 0.92, y + 0.55, hz + fz * scale * 0.92, 1, 1, 1, rot, trim);
      } else if (family.id === 'cottage') {
        setPart(slot.wall, i, hx, y + 0.9, hz, 1.75 * scale, 1.65, 1.4 * scale, rot, color);
        setPart(slot.roof, i, hx, y + 2.05, hz, 1.22 * scale, 1.05, 1.42 * scale, rot, roof);
        setPart(slot.trim, i, hx + fx * 0.72, y + 0.85, hz + fz * 0.72, 1, 1.75, 1, rot, trim);
        setPart(slot.glow, i, hx + fx * 0.55, y + 1.12, hz + fz * 0.55, 0.85, 0.7, 0.2, rot, glow);
        setPart(slot.extra, i, hx - fx * 0.45, y + 2.35, hz - fz * 0.45, 1, 1.1, 1, rot, trim);
      } else if (family.id === 'hall') {
        setPart(slot.wall, i, hx, y + 1.2, hz, 1.95 * scale, 2.3, 1.5 * scale, rot, color);
        setPart(slot.roof, i, hx, y + 2.7, hz, 1.15 * scale, 1.85, 1.32 * scale, rot + 0.2, roof);
        setPart(slot.trim, i, hx - fx * 0.7, y + 1.15, hz - fz * 0.7, 0.85, 2.2, 0.85, rot, trim);
        setPart(slot.glow, i, hx + fx * 0.78 * scale, y + 1.45, hz + fz * 0.78 * scale, 1, 1.15, 1, rot, glow);
        setPart(slot.extra, i, hx + fx * 0.2, y + 3.15, hz + fz * 0.2, 1, 1.15, 1, rot, trim);
      } else if (family.id === 'brick') {
        setPart(slot.wall, i, hx, y + 1.4, hz, 1.6 * scale, 2.6, 1.4 * scale, rot, color);
        setPart(slot.roof, i, hx, y + 2.78, hz, 1.75 * scale, 1, 1.55 * scale, rot, roof);
        setPart(slot.trim, i, hx, y + 2.15, hz, 1.42 * scale, 0.12, 1.22 * scale, rot, trim);
        setPart(slot.glow, i, hx + fx * 0.82 * scale, y + 1.55, hz + fz * 0.82 * scale, 1.15, 1.2, 1, rot, glow);
        setPart(slot.extra, i, hx - fx * 0.4, y + 3.05, hz - fz * 0.4, 1, 1.2, 1, rot, trim);
      } else {
        setPart(slot.wall, i, hx, y + 0.22, hz, scale, 1, scale, rot, color);
        setPart(slot.roof, i, hx, y + 2.55, hz, 0.48 * scale, 3.6, 0.48 * scale, rot, roof);
        setPart(slot.trim, i, hx, y + 4.35, hz, 0.9, 1.4, 0.9, rot, trim);
        setPart(slot.glow, i, hx + fx * 0.38, y + 1.55, hz + fz * 0.38, 1.15, 0.85, 0.2, rot, glow);
        setPart(slot.extra, i, hx, y + 1.15, hz, 0.7, 0.7, 0.7, rot, glow);
      }
      if (houseArt[family.id] && houseArt[family.id].length) {
        dummy.position.set(hx, y, hz);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.setScalar(scale * 2.35);
        setParts(houseArt[family.id], i, dummy);
      }
      if (accentI < CAP) {
        const ax = hx - fx * 0.15;
        const az = hz - fz * 0.15;
        bannerColor.set(banner || family.trim);
        setPart(accent, accentI, ax, y + (family.id === 'aether' ? 2.2 : 1.55), az, 1, family.id === 'hall' ? 1.3 : 0.85, 1, rot, bannerColor);
        accentI++;
      }
    }

    for (const family of FAMILIES) {
      const slot = families[family.id];
      const n = Math.min(cursor[family.id], CAP);
      const hideProc = !!(houseArt[family.id] && houseArt[family.id].length);
      for (const mesh of [slot.wall, slot.roof, slot.trim, slot.glow, slot.extra]) {
        mesh.count = n;
        mesh.visible = n > 0 && !hideProc;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      if (hideProc) finishParts(houseArt[family.id], n);
    }
    accent.count = accentI;
    accent.visible = accentI > 0;
    accent.instanceMatrix.needsUpdate = true;
    if (accent.instanceColor) accent.instanceColor.needsUpdate = true;
  }

  function setNight(bio) {
    roadMat.emissiveIntensity = bio * 0.28;
    for (const family of FAMILIES) {
      const glow = families[family.id].glow.material;
      if (glow && 'emissiveIntensity' in glow) {
        const base = family.id === 'aether' ? 0.55 : family.id === 'brick' ? 0.35 : 0.08;
        glow.emissiveIntensity = base + bio * (family.id === 'aether' ? 1.15 : 0.55);
      }
    }
  }

  return { present, setNight };
}
