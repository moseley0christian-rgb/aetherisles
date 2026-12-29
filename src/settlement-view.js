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
            if (label.includes('roof') || label.includes('chimney')) mesh.material.color.set(family.roof);
            else if (label.includes('banner')) mesh.material.color.set(family.trim);
            else mesh.material.color.set(family.wall);
            if (id === 'aether') {
              mesh.material.emissive = new THREE.Color(family.glow);
              mesh.material.emissiveIntensity = 0.18;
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

    const roadMat = new THREE.MeshStandardMaterial({ map: pathTex, normalMap: art && art.textures ? art.textures.path_normal || null : null, color: 0xe2d0ae, roughness: 0.96, emissive: 0x1c7a70, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x8a5c3e, roughness: 0.84 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x6d4a32, roughness: 0.8 });
  const roadGroup = new THREE.Group();
  const bridgeGroup = new THREE.Group();
  scene.add(roadGroup, bridgeGroup);
  let roadKey = '';
  let bridgeKey = '';

  function setPart(mesh, i, x, y, z, sx, sy, sz, ry, tint) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint);
  }

  function ribbon(points) {
    const halfW = rules.road.width;
    const n = points.length;
    if (n < 2) return;
    const pos = [];
    const uv = [];
    const idx = [];
    const across = 2;
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x;
      let tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const nx = -tz;
      const nz = tx;
      for (const side of [-1, 1]) {
        const x = points[i].x + nx * halfW * side;
        const z = points[i].z + nz * halfW * side;
        pos.push(x, groundHeight(x, z) + 0.07, z);
        uv.push(side < 0 ? 0 : 1, i * 0.35);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * across;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roadMat);
    mesh.receiveShadow = true;
    roadGroup.add(mesh);
  }

  function drawBridge(bridge) {
    const y = groundHeight(bridge.x, bridge.z) + 0.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bridge.span, 0.22, rules.road.width * 2.7), deckMat);
    deck.position.set(bridge.x, y, bridge.z);
    deck.rotation.y = bridge.yaw;
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridgeGroup.add(deck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bridge.span, 0.12, 0.1), railMat);
      rail.position.set(
        bridge.x + bridge.tx * side * rules.road.width * 1.2,
        y + 0.42,
        bridge.z + bridge.tz * side * rules.road.width * 1.2,
      );
      rail.rotation.y = bridge.yaw;
      rail.castShadow = true;
      bridgeGroup.add(rail);
      for (const end of [-0.42, 0.42]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 6), railMat);
        post.position.set(
          bridge.x + Math.cos(bridge.yaw) * bridge.span * end + bridge.tx * side * rules.road.width * 1.2,
          y + 0.28,
          bridge.z + Math.sin(bridge.yaw) * bridge.span * end + bridge.tz * side * rules.road.width * 1.2,
        );
        bridgeGroup.add(post);
      }
    }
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
    const roads = st.roads || layout.roads;
    const bridges = st.bridges || layout.bridges;
    const roadSig = roads.map((r) => r.id + ':' + r.points.length).join('|');
    if (roadSig !== roadKey) {
      clearGroup(roadGroup);
      for (const road of roads) ribbon(road.points);
      roadKey = roadSig;
    }
    const bridgeSig = bridges.map((b) => b.id + ':' + b.riverIndex).join('|');
    if (bridgeSig !== bridgeKey) {
      clearGroup(bridgeGroup);
      for (const bridge of bridges) drawBridge(bridge);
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
        dummy.scale.setScalar(scale * 2.85);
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
