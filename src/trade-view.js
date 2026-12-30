/**
 * Draws boats, airships, and trade-route lines from sim poses.
 * This file does not settle cargo or choose routes.
 */
import * as THREE from 'three';
import tradeTable from '../data/trade.json' with { type: 'json' };
import { cloneModel } from './art-kit.js';

const VESSEL_N = tradeTable.maxVessels;
const ROUTE_N = 16;

/**
 * @param {{ scene: THREE.Scene }} opts
 */
export function createTradeView({ scene, art = null }) {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc4a06a, roughness: 0.7 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.7, side: THREE.DoubleSide });
  const balloonMat = new THREE.MeshStandardMaterial({ color: 0xd8c48a, roughness: 0.42, metalness: 0.06 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xdffaf4, emissive: 0x1a8f84, emissiveIntensity: 0.35, roughness: 0.3 });
  const vessels = [];
  for (let i = 0; i < VESSEL_N; i++) {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), hullMat);
    hull.scale.set(1.7, 0.42, 0.72);
    hull.position.y = 0.18;
    hull.castShadow = true;
    const keel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.18), trimMat);
    keel.position.y = 0.02;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.35, 6), trimMat);
    mast.position.set(0.05, 0.95, 0);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.15), sailMat);
    sail.position.set(0.08, 1.05, 0.02);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.38), trimMat);
    cabin.position.set(-0.35, 0.42, 0);
    const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.78, 12, 10), balloonMat);
    balloon.position.y = 1.55;
    balloon.scale.set(1.2, 0.82, 0.82);
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.42), hullMat);
    gondola.position.y = 0.85;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 5), glowMat);
    fin.rotation.z = Math.PI / 2;
    fin.position.set(-0.7, 1.55, 0);
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), glowMat);
    lamp.position.set(0.55, 0.42, 0);
    group.add(hull, keel, mast, sail, cabin, balloon, gondola, fin, lamp);
    const artBoat = art && art.models && art.models.boat ? cloneModel(art.models.boat, art.textures) : null;
    const artAir = art && art.models && art.models.airship ? cloneModel(art.models.airship, art.textures) : null;
    if (artBoat) { artBoat.visible = false; group.add(artBoat); }
    if (artAir) { artAir.visible = false; group.add(artAir); }
    group.visible = false;
    scene.add(group);
    vessels.push({ group, hull, keel, mast, sail, cabin, balloon, gondola, fin, lamp, artBoat, artAir });
  }

  const routes = [];
  for (let i = 0; i < ROUTE_N; i++) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0xf0d48a, transparent: true, opacity: 0.55,
    }));
    line.visible = false;
    line.frustumCulled = false;
    scene.add(line);
    routes.push(line);
  }

  function present(sim) {
    const list = sim.vessels || [];
    for (let i = 0; i < vessels.length; i++) {
      const slot = vessels[i];
      const vessel = list[i];
      if (!vessel) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      slot.group.position.set(vessel.x, vessel.y, vessel.z);
      slot.group.rotation.y = Math.atan2(vessel.tx - vessel.x, vessel.tz - vessel.z);
      const air = vessel.kind === 'airship';
      if (slot.artBoat || slot.artAir) {
        slot.hull.visible = slot.keel.visible = slot.mast.visible = slot.sail.visible = slot.cabin.visible = false;
        slot.balloon.visible = slot.gondola.visible = slot.fin.visible = slot.lamp.visible = false;
        if (slot.artBoat) slot.artBoat.visible = !air;
        if (slot.artAir) slot.artAir.visible = air;
        continue;
      }
      slot.sail.visible = !air;
      slot.mast.visible = !air;
      slot.cabin.visible = !air;
      slot.keel.visible = !air;
      slot.balloon.visible = air;
      slot.gondola.visible = air;
      slot.fin.visible = air;
      slot.hull.visible = !air;
      slot.lamp.position.y = air ? 0.95 : 0.42;
    }

    const lines = sim.tradeRoutes || [];
    for (let i = 0; i < routes.length; i++) {
      const line = routes[i];
      const route = lines[i];
      if (!route) {
        line.visible = false;
        continue;
      }
      const pts = [
        new THREE.Vector3(route.ax, (route.ay || 0) + 0.6, route.az),
        new THREE.Vector3(route.bx, (route.by || 0) + 0.6, route.bz),
      ];
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      line.visible = true;
    }
  }

  return { present };
}
