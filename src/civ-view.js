/**
 * Draws civilization state. Positions, claims, squads, and disasters come from
 * `sim/`. This file does not decide casualties or diplomacy.
 */
import * as THREE from 'three';

const CLAIM_N = 24;
const SQUAD_N = 8;
const FIGURES = 4;
const FLAME_N = 18;
const HAZE_N = 3;
const CRACK_N = 4;
const RUBBLE_N = 12;
const BANNER_N = 12;

/**
 * @param {{ scene: THREE.Scene, groundHeight: (x: number, z: number) => number }} opts
 */
export function createCivView({ scene, groundHeight }) {
  const claimGeo = new THREE.RingGeometry(0.9, 1, 48);
  const claims = [];
  for (let i = 0; i < CLAIM_N; i++) {
    const mesh = new THREE.Mesh(claimGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    claims.push(mesh);
  }

  const figureGeo = new THREE.ConeGeometry(0.28, 0.9, 5);
  const squads = [];
  for (let i = 0; i < SQUAD_N; i++) {
    const group = new THREE.Group();
    const figures = [];
    for (let f = 0; f < FIGURES; f++) {
      const mesh = new THREE.Mesh(figureGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
      mesh.castShadow = true;
      group.add(mesh);
      figures.push(mesh);
    }
    group.visible = false;
    scene.add(group);
    squads.push({ group, figures });
  }

  const flameGeo = new THREE.ConeGeometry(0.35, 1.15, 6);
  const flames = [];
  for (let i = 0; i < FLAME_N; i++) {
    const mesh = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({
      color: 0xff6a2a, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    mesh.visible = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    flames.push(mesh);
  }

  const hazeGeo = new THREE.CircleGeometry(1, 28);
  const hazes = [];
  for (let i = 0; i < HAZE_N; i++) {
    const mesh = new THREE.Mesh(hazeGeo, new THREE.MeshBasicMaterial({
      color: 0x6d5a86, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    hazes.push(mesh);
  }

  const crackGeo = new THREE.RingGeometry(0.72, 1, 6);
  const cracks = [];
  for (let i = 0; i < CRACK_N; i++) {
    const mesh = new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({
      color: 0x8a5a3a, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    cracks.push(mesh);
  }

  const rubbleGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const rubbles = [];
  for (let i = 0; i < RUBBLE_N; i++) {
    const mesh = new THREE.Mesh(rubbleGeo, new THREE.MeshStandardMaterial({ color: 0x5c4636, roughness: 0.95 }));
    mesh.visible = false;
    scene.add(mesh);
    rubbles.push(mesh);
  }

  const banners = [];
  for (let i = 0; i < BANNER_N; i++) {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 3.2, 5),
      new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.8 }),
    );
    pole.position.y = 1.6;
    pole.castShadow = true;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.78),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }),
    );
    cloth.position.set(0.7, 2.55, 0);
    const emblem = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
    );
    emblem.position.set(0.7, 2.55, 0.08);
    group.add(pole, cloth, emblem);
    group.visible = false;
    scene.add(group);
    banners.push({ group, cloth, emblem });
  }

  const color = new THREE.Color();

  function placeBanner(slot, civ, elapsed, sim) {
    const isleOpen = civ.location !== 'sky-isle' || !!(sim.skyIslesOpen && sim.skyIslesOpen[civ.skyIsle]);
    const y = civ.location === 'sky-isle' ? (civ.homeY || 48) : groundHeight(civ.home.x, civ.home.z);
    slot.group.visible = isleOpen;
    slot.group.position.set(civ.home.x, y, civ.home.z);
    slot.group.rotation.y = elapsed * 0.15 + civ.home.x * 0.01;
    color.set(civ.banner.color);
    slot.cloth.material.color.copy(color);
    const wave = Math.sin(elapsed * 1.6 + civ.home.z) * 0.12;
    slot.cloth.rotation.y = wave;
    slot.emblem.rotation.y = wave;
    const emblem = civ.banner.emblem;
    slot.emblem.scale.setScalar(emblem === 'sun' || emblem === 'wave' ? 1.25 : 1);
  }

  /**
   * @param {import('../sim/state.js').SimState} sim
   * @param {number} elapsed
   */
  function present(sim, elapsed) {
    const civs = sim.civs || [];
    let claimI = 0;
    for (const civ of civs) {
      for (const claim of civ.claims) {
        if (claimI >= claims.length) break;
        const mesh = claims[claimI++];
        const y = (civ.location === 'sky-isle' ? (civ.homeY || 48) : groundHeight(claim.x, claim.z)) + 0.28;
        mesh.visible = civ.location !== 'sky-isle' || !!(sim.skyIslesOpen && sim.skyIslesOpen[civ.skyIsle]);
        mesh.position.set(claim.x, y, claim.z);
        mesh.scale.setScalar(Math.max(2, claim.radius));
        mesh.material.color.set(civ.banner.color);
        mesh.material.opacity = civ.location === 'off-island' ? 0.28 : 0.4;
      }
    }
    for (let i = claimI; i < claims.length; i++) claims[i].visible = false;

    let bannerI = 0;
    for (const civ of civs) {
      if (bannerI >= banners.length) break;
      placeBanner(banners[bannerI++], civ, elapsed, sim);
    }
    for (let i = bannerI; i < banners.length; i++) banners[i].group.visible = false;

    const list = sim.squads || [];
    for (let i = 0; i < squads.length; i++) {
      const slot = squads[i];
      const squad = list[i];
      if (!squad) {
        slot.group.visible = false;
        continue;
      }
      const civ = civs.find((c) => c.id === squad.fromId);
      const y = groundHeight(squad.x, squad.z);
      slot.group.visible = true;
      slot.group.position.set(squad.x, y, squad.z);
      const face = Math.atan2(squad.tx - squad.x, squad.tz - squad.z);
      slot.group.rotation.y = face;
      const tint = civ ? civ.banner.color : '#f2efe6';
      for (let f = 0; f < FIGURES; f++) {
        const mesh = slot.figures[f];
        const show = f < squad.members;
        mesh.visible = show;
        if (!show) continue;
        const side = (f - (FIGURES - 1) / 2) * 0.55;
        mesh.position.set(side, 0.55 + Math.sin(elapsed * 6 + f + squad.id) * 0.08, (f % 2) * 0.35);
        mesh.material.color.set(tint);
      }
    }

    let flameI = 0;
    let hazeI = 0;
    let crackI = 0;
    for (const d of sim.disasters || []) {
      if (d.kind === 'wildfire') {
        const spots = [{ x: d.x, z: d.z }];
        for (const s of sim.structures || []) {
          if (spots.length >= 4) break;
          if (s.integrity >= 0.92) continue;
          if (Math.hypot(s.x - d.x, s.z - d.z) > d.radius) continue;
          spots.push(s);
        }
        for (const spot of spots) {
          if (flameI >= flames.length) break;
          const mesh = flames[flameI++];
          const y = groundHeight(spot.x, spot.z);
          const bob = 0.85 + Math.sin(elapsed * 9 + spot.x) * 0.18;
          mesh.visible = true;
          mesh.position.set(spot.x, y + bob, spot.z);
          mesh.scale.setScalar(0.7 + d.intensity * 0.8);
          mesh.material.opacity = 0.55 + d.intensity * 0.4;
        }
      } else if (d.kind === 'blight' && hazeI < hazes.length) {
        const mesh = hazes[hazeI++];
        mesh.visible = true;
        mesh.position.set(d.x, groundHeight(d.x, d.z) + 0.4, d.z);
        mesh.scale.setScalar(d.radius);
        mesh.material.opacity = 0.16 + 0.08 * Math.sin(elapsed * 0.8);
      } else if (d.kind === 'quake' && crackI < cracks.length) {
        const mesh = cracks[crackI++];
        mesh.visible = true;
        mesh.position.set(d.x, groundHeight(d.x, d.z) + 0.32, d.z);
        mesh.scale.setScalar(Math.max(3, d.radius * 0.55));
        mesh.rotation.z = elapsed * 0.4;
      }
    }
    for (let i = flameI; i < flames.length; i++) flames[i].visible = false;
    for (let i = hazeI; i < hazes.length; i++) hazes[i].visible = false;
    for (let i = crackI; i < cracks.length; i++) cracks[i].visible = false;

    let rubbleI = 0;
    for (const s of sim.structures || []) {
      if (!s.collapsed || s.kind === 'tree' || rubbleI >= rubbles.length) continue;
      const mesh = rubbles[rubbleI++];
      mesh.visible = true;
      mesh.position.set(s.x, groundHeight(s.x, s.z) + 0.35, s.z);
    }
    for (let i = rubbleI; i < rubbles.length; i++) rubbles[i].visible = false;
  }

  return { present };
}
