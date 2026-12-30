import * as THREE from 'three';
import civTable from '../data/civs.json' with { type: 'json' };
import { CITIZEN_CAP } from '../sim/citizens.js';
import { ROLE_INFO } from '../sim/roles.js';

import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const col = (hex) => new THREE.Color(hex);

const ROLE_TINTS = {};
for (const k of Object.keys(ROLE_INFO)) ROLE_TINTS[k] = col(ROLE_INFO[k].tint);

const BODY_COLORS = ['#2a93ad', '#3784c7', '#2fb8a4', '#6b74d8', '#2776a2', '#43a7c9', '#7a68cf', '#2f9c95'].map(col);
const SKIN_COLORS = ['#8fe9e2', '#a5dcff', '#b7f3d9', '#c5d7ff', '#7fdfd0', '#d4e8ff'].map(col);
const CLOAK_COLORS = ['#3f8f57', '#c39b4a', '#4f72a8', '#7c5fae', '#3f8f86', '#b4644b', '#6aa35a'].map(col);
const GLOW_COLORS = ['#7ee8c8', '#ffe0a0', '#5ecfc4', '#b7f0d0', '#f0c56a'].map(col);
const TRIBE = {};
for (const tribe of civTable.tribes || []) TRIBE[tribe.id] = col(tribe.banner.color);

/** Meshes only. Positions, roles, and wandering live on the sim citizen records. */
export function createCitizens({ scene, detail = true, art = null }) {
  const CAP = CITIZEN_CAP + 64;
  const dummy = new THREE.Object3D();
  const qYaw = new THREE.Quaternion();
  const qSwing = new THREE.Quaternion();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.04 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0.02 });
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const legMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.02 });
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff3c8, toneMapped: false });
  function makeMesh(geo, mat, cap, cast) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = false; m.count = cap;
    scene.add(m); return m;
  }
  const bodyMesh = makeMesh(new THREE.CylinderGeometry(0.16, 0.22, 0.72, 8), bodyMat, CAP, true);
  const hipMesh = makeMesh(new THREE.CylinderGeometry(0.2, 0.18, 0.22, 8), bodyMat, CAP, true);
  const headMesh = makeMesh(new THREE.SphereGeometry(1, 12, 10), headMat, CAP, true);
  const hairMesh = makeMesh(new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, CAP, false);
  const cloakMesh = makeMesh(new THREE.ConeGeometry(1, 1, 8, 1, true), cloakMat, CAP, true);
  const sashMesh = makeMesh(new THREE.TorusGeometry(0.2, 0.035, 5, 12), sashMat, CAP, false);
  const armMesh = makeMesh(new THREE.CylinderGeometry(0.045, 0.04, 0.46, 5), bodyMat, CAP * 2, false);
  const legMesh = makeMesh(new THREE.CylinderGeometry(0.055, 0.045, 0.58, 5), legMat, CAP * 2, false);
  const markMesh = makeMesh(new THREE.OctahedronGeometry(1, 0), markMat, CAP, false);
  const eyeMesh = makeMesh(new THREE.SphereGeometry(1, 6, 5), eyeMat, CAP * 2, false);
  [bodyMesh, hipMesh, headMesh, hairMesh, cloakMesh, sashMesh, armMesh, legMesh, markMesh, eyeMesh].forEach((m) => { m.count = 0; });
  const artRoot = art && art.models && art.models.citizen ? art.models.citizen.scene : null;
  const artPeople = [];
  const artMixers = [];
  const artActions = [];
  if (artRoot) {
    [bodyMesh, hipMesh, headMesh, hairMesh, cloakMesh, sashMesh, armMesh, legMesh, markMesh, eyeMesh].forEach((m) => { m.visible = false; });
    const clips = art.models.citizen.animations || [];
    for (let i = 0; i < CAP; i++) {
      const clone = cloneSkinned(artRoot);
      clone.visible = false;
      clone.scale.setScalar(1.55);
      clone.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.material = obj.material.clone();
          obj.material.transparent = false;
          obj.material.opacity = 1;
          obj.material.depthWrite = true;
        }
      });
      scene.add(clone);
      artPeople.push(clone);
      const mixer = new THREE.AnimationMixer(clone);
      const actions = {};
      for (const clip of clips) actions[clip.name] = mixer.clipAction(clip);
      artMixers.push(mixer);
      artActions.push(actions);
    }
  }

  const selMat = new THREE.MeshBasicMaterial({ color: 0xffd681, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const selRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.055, 6, 30), selMat);
  selRing.rotation.x = -Math.PI / 2; selRing.visible = false; selRing.frustumCulled = false; scene.add(selRing);
  const selMarker = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.48, 4), new THREE.MeshBasicMaterial({ color: 0xffd681, toneMapped: false }));
  selMarker.rotation.x = Math.PI; selMarker.visible = false; selMarker.frustumCulled = false; scene.add(selMarker);
  const selLight = new THREE.PointLight(0xffe4ad, 0, 7, 1.8); scene.add(selLight);
  const markerMat = selMarker.material;

  const tmpCloak = new THREE.Color();
  const tmpLeg = new THREE.Color();
  const tmpHair = new THREE.Color();
  const tmpSash = new THREE.Color();
  /**
   * @param {number} elapsed
   * @param {readonly object[]} list
   * @param {object|null} selected
   */
  let lastElapsed = 0;
  function render(elapsed, list, selected) {
    const dt = Math.min(0.05, Math.max(0, elapsed - lastElapsed));
    lastElapsed = elapsed;
    const citizens = list || [];
    const n = Math.min(citizens.length, CAP);
    const sel = selected || null;
    for (let i = 0; i < n; i++) {
      const c = citizens[i];
      const walking = !!c.moving;
      const working = !walking && c.routine && c.routine !== 'sleep' && c.routine !== 'leisure' && c.state !== 'player';
      const sleeping = !walking && c.routine === 'sleep';
      const bob = walking ? Math.abs(Math.sin(c.phase)) * 0.055 : sleeping ? -0.04 : Math.sin(elapsed * 1.7 + c.seed) * 0.022;
      const lean = walking ? 0.08 : working ? 0.12 : 0;
      const y = c.y, h = c.heading;
      const sinH = Math.sin(h), cosH = Math.cos(h);
      dummy.position.set(c.x, y + 1.02 + bob, c.z);
      dummy.rotation.set(lean, h, 0); dummy.scale.set(1, sleeping ? 0.92 : 1, 1); dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, y + 0.62 + bob, c.z);
      dummy.rotation.set(lean * 0.4, h, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      hipMesh.setMatrixAt(i, dummy.matrix);
      const idleLook = walking ? 0 : Math.sin(elapsed * 0.7 + c.seed * 2) * 0.3;
      const hrot = h + idleLook;
      dummy.position.set(c.x, y + 1.58 + bob * 1.1, c.z);
      dummy.rotation.set(Math.sin(elapsed * 0.9 + c.seed) * 0.04, hrot, 0); dummy.scale.set(0.22, 0.24, 0.22); dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, y + 1.68 + bob * 1.1, c.z);
      dummy.rotation.set(0.1, hrot, 0); dummy.scale.set(0.23, 0.16, 0.23); dummy.updateMatrix();
      hairMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, y + 0.86 + bob, c.z);
      dummy.rotation.set(lean, h, 0); dummy.scale.set(0.38, 0.52, 0.38); dummy.updateMatrix();
      cloakMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(c.x, y + 0.78 + bob, c.z);
      dummy.rotation.set(Math.PI / 2, h, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      sashMesh.setMatrixAt(i, dummy.matrix);
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const swing = walking ? Math.sin(c.phase + (s === 0 ? 0 : Math.PI)) * 0.62 : working ? Math.sin(elapsed * 6 + c.seed + s) * 0.45 : 0.06 * side;
        qYaw.setFromAxisAngle(Y_AXIS, h);
        qSwing.setFromAxisAngle(X_AXIS, swing);
        dummy.quaternion.copy(qYaw).multiply(qSwing);
        const lift = walking ? Math.max(0, Math.sin(c.phase + (s === 0 ? 0 : Math.PI))) * 0.035 : 0;
        dummy.position.set(c.x + cosH * 0.1 * side, y + 0.32 + lift, c.z - sinH * 0.1 * side);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        legMesh.setMatrixAt(i * 2 + s, dummy.matrix);
        const armSwing = walking ? Math.sin(c.phase + (s === 0 ? Math.PI : 0)) * 0.7 : working ? -0.8 + Math.sin(elapsed * 7 + s) * 0.35 : 0.12 * side;
        qSwing.setFromAxisAngle(X_AXIS, armSwing);
        dummy.quaternion.copy(qYaw).multiply(qSwing);
        dummy.position.set(c.x + cosH * 0.22 * side + sinH * 0.02, y + 1.12 + bob, c.z - sinH * 0.22 * side + cosH * 0.02);
        dummy.updateMatrix();
        armMesh.setMatrixAt(i * 2 + s, dummy.matrix);
      }
      const pulse = 1 + 0.16 * Math.sin(elapsed * 3.4 + c.seed);
      dummy.quaternion.identity();
      dummy.position.set(c.x + sinH * 0.215, y + 1.27 + bob, c.z + cosH * 0.215);
      dummy.rotation.set(0, elapsed * 1.4 + c.seed, 0); dummy.scale.setScalar(0.072 * pulse); dummy.updateMatrix();
      markMesh.setMatrixAt(i, dummy.matrix);
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const lx = 0.08 * side, lz = 0.196, ly = 0.64;
        dummy.position.set(c.x + cosH * lx + sinH * lz, y + 0.96 + ly + bob * 1.1, c.z - sinH * lx + cosH * lz);
        dummy.rotation.set(0, hrot, 0); dummy.scale.setScalar(0.034); dummy.updateMatrix();
        eyeMesh.setMatrixAt(i * 2 + s, dummy.matrix);
      }
      const bc = BODY_COLORS[c.bodyIdx], hc = SKIN_COLORS[c.skinIdx], cc = CLOAK_COLORS[c.cloakIdx], gc = GLOW_COLORS[c.glowIdx];
      const tint = ROLE_TINTS[c.role];
      tmpCloak.copy(cc);
      if (tint) tmpCloak.lerp(tint, 0.45);
      const tribe = c.civId && TRIBE[c.civId] ? TRIBE[c.civId] : tmpCloak;
      tmpSash.copy(tribe);
      tmpCloak.lerp(tribe, 0.38);
      tmpHair.copy(hc).multiplyScalar(0.55).lerp(tribe, 0.2);
      bodyMesh.setColorAt(i, bc); hipMesh.setColorAt(i, bc); headMesh.setColorAt(i, hc);
      hairMesh.setColorAt(i, tmpHair); cloakMesh.setColorAt(i, tmpCloak); sashMesh.setColorAt(i, tmpSash);
      markMesh.setColorAt(i, gc);
      legMesh.setColorAt(i * 2, tmpLeg.copy(bc).multiplyScalar(0.5)); legMesh.setColorAt(i * 2 + 1, tmpLeg.copy(bc).multiplyScalar(0.5));
      armMesh.setColorAt(i * 2, bc); armMesh.setColorAt(i * 2 + 1, bc);
    }
    bodyMesh.count = hipMesh.count = headMesh.count = hairMesh.count = cloakMesh.count = sashMesh.count = markMesh.count = n;
    legMesh.count = armMesh.count = eyeMesh.count = n * 2;
    if (!detail) {
      hairMesh.count = 0;
      armMesh.count = 0;
    }
    if (artPeople.length) {
      for (let i = 0; i < CAP; i++) {
        const node = artPeople[i];
        if (i >= n) { node.visible = false; continue; }
        const c = citizens[i];
        const walking = !!c.moving;
        const working = !walking && c.routine && c.routine !== 'sleep' && c.routine !== 'leisure' && c.state !== 'player';
        const bob = walking ? Math.abs(Math.sin(c.phase)) * 0.06 : Math.sin(elapsed * 1.7 + c.seed) * 0.02;
        node.visible = true;
        node.position.set(c.x, c.y + bob, c.z);
        node.rotation.set(walking ? 0.06 : working ? 0.1 : 0, c.heading, 0);
        node.rotation.z = 0;
        const tribe = c.civId && TRIBE[c.civId] ? TRIBE[c.civId] : CLOAK_COLORS[c.cloakIdx];
        node.traverse((obj) => {
          if (!obj.isMesh || !obj.material || !obj.material.color) return;
          const matName = (obj.material.name || '').toLowerCase();
          const meshName = (obj.name || '').toLowerCase();
          if (matName === 'cloth' || matName === 'shirt' || matName === 'belt' || meshName.includes('cape') || meshName.includes('body') || (obj.material.userData && obj.material.userData.cloth)) {
            obj.material.color.set('#ffffff').lerp(tribe, 0.55);
          }
        });
        const actions = artActions[i];
        const mixer = artMixers[i];
        if (mixer && actions) {
          const want = walking ? 'Walk' : working ? (actions.Interact ? 'Interact' : 'PickUp') : 'Idle';
          for (const key of Object.keys(actions)) {
            const action = actions[key];
            if (key === want) {
              if (!action.isRunning()) action.reset().fadeIn(0.15).play();
            } else if (action.isRunning()) action.fadeOut(0.15);
          }
          mixer.update(dt);
        }
      }
    }
    for (const m of [bodyMesh, hipMesh, headMesh, hairMesh, cloakMesh, sashMesh, armMesh, legMesh, markMesh, eyeMesh]) {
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
      selMarker.position.set(sel.x, sel.y + 2.55 + Math.sin(elapsed * 2.6) * 0.09, sel.z);
      selMarker.rotation.y = elapsed * 1.8;
      selLight.position.set(sel.x, sel.y + 1.8, sel.z);
      selLight.color.setHex(color); selLight.intensity = 5.5 + Math.sin(elapsed * 3.1) * 1.2;
    } else {
      selRing.visible = selMarker.visible = false; selLight.intensity = 0;
    }
  }

  return { render, colors: { BODY_COLORS, SKIN_COLORS, CLOAK_COLORS, GLOW_COLORS } };
}
