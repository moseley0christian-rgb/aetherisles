/**
 * Draws boats, airships, and trade-route lines from sim poses.
 * This file does not settle cargo or choose routes.
 */
import * as THREE from 'three';
import tradeTable from '../data/trade.json' with { type: 'json' };

const VESSEL_N = tradeTable.maxVessels;
const ROUTE_N = 16;

/**
 * @param {{ scene: THREE.Scene }} opts
 */
export function createTradeView({ scene }) {
  const vessels = [];
  for (let i = 0; i < VESSEL_N; i++) {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.38, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.8 }),
    );
    hull.position.y = 0.2;
    const sail = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.7, side: THREE.DoubleSide }),
    );
    sail.position.set(0, 0.9, 0);
    const balloon = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8c48a, roughness: 0.45 }),
    );
    balloon.position.y = 1.35;
    balloon.scale.set(1.15, 0.8, 0.8);
    group.add(hull, sail, balloon);
    group.visible = false;
    scene.add(group);
    vessels.push({ group, hull, sail, balloon });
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

  /**
   * @param {import('../sim/state.js').SimState} sim
   */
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
      slot.sail.visible = !air;
      slot.balloon.visible = air;
      slot.hull.scale.set(air ? 0.85 : 1, 1, 1);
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
