import * as THREE from 'three';
import { CITIZEN_CAP } from '../sim/citizens.js';
import { ROLE_INFO } from '../sim/roles.js';

const col = (hex) => new THREE.Color(hex);

const ROLE_TINTS = {};
for (const k of Object.keys(ROLE_INFO)) ROLE_TINTS[k] = col(ROLE_INFO[k].tint);

const BODY_COLORS = ['#2a93ad', '#3784c7', '#2fb8a4', '#6b74d8', '#2776a2', '#43a7c9', '#7a68cf', '#2f9c95'].map(col);
const SKIN_COLORS = ['#8fe9e2', '#a5dcff', '#b7f3d9', '#c5d7ff', '#7fdfd0', '#d4e8ff'].map(col);
const CLOAK_COLORS = ['#3f8f57', '#c39b4a', '#4f72a8', '#7c5fae', '#3f8f86', '#b4644b', '#6aa35a'].map(col);
const GLOW_COLORS = ['#7ee8c8', '#ffe0a0', '#5ecfc4', '#b7f0d0', '#f0c56a'].map(col);

/** Meshes only. Positions, roles, and wandering live on the sim citizen records. */
export function createCitizens({ scene }) {
  const CAP = CITIZEN_CAP + 64;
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

  const tmpCloak = new THREE.Color();
  const tmpLeg = new THREE.Color();
  /**
   * @param {number} elapsed
   * @param {readonly object[]} list
   * @param {object|null} selected
   */
  function render(elapsed, list, selected) {
    const citizens = list || [];
    const n = Math.min(citizens.length, CAP);
    const sel = selected || null;
    for (let i = 0; i < n; i++) {
      const c = citizens[i];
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

  return { render, colors: { BODY_COLORS, SKIN_COLORS, CLOAK_COLORS, GLOW_COLORS } };
}
