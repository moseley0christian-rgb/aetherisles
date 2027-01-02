/**
 * Draws the later god-task works from sim state. View only.
 */
import * as THREE from 'three';
import { cloneModel } from './art-kit.js';

/**
 * @param {{ scene: THREE.Scene, groundHeight: (x: number, z: number) => number, art?: any }} opts
 */
export function createWorksView({ scene, groundHeight, art = null }) {
  const root = new THREE.Group();
  root.name = 'god-works';
  scene.add(root);
  /** @type {Map<string, THREE.Object3D>} */
  const placed = new Map();

  function keep(key, make) {
    let obj = placed.get(key);
    if (!obj) {
      obj = make();
      root.add(obj);
      placed.set(key, obj);
    }
    obj.visible = true;
    return obj;
  }

  function hideMissing(seen) {
    for (const [key, obj] of placed) {
      if (!seen.has(key)) obj.visible = false;
    }
  }

  function treeMesh() {
    if (art && art.models && art.models.tree_0) {
      const cloned = cloneModel(art.models.tree_0, art.textures);
      if (cloned) return cloned;
    }
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.4, 1.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 }),
    );
    trunk.position.y = 0.8;
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: 0x3f8a4a, roughness: 0.85, flatShading: true }),
    );
    crown.position.y = 2.1;
    group.add(trunk, crown);
    return group;
  }

  /**
   * @param {any} state
   */
  function present(state) {
    const seen = new Set();
    for (const grove of (state && state.plantedForests) || []) {
      (grove.trees || []).forEach((tree, i) => {
        const key = 'tree:' + grove.id + ':' + i;
        const obj = keep(key, treeMesh);
        obj.position.set(tree.x, groundHeight(tree.x, tree.z), tree.z);
        seen.add(key);
      });
    }
    for (const farm of (state && state.farms) || []) {
      const key = 'farm:' + farm.id;
      const obj = keep(key, () => {
        const mesh = new THREE.Mesh(
          new THREE.CircleGeometry(3.1, 16),
          new THREE.MeshStandardMaterial({ color: 0xb7a24a, roughness: 1 }),
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.receiveShadow = true;
        return mesh;
      });
      obj.position.set(farm.x, groundHeight(farm.x, farm.z) + 0.12, farm.z);
      seen.add(key);
    }
    for (const well of (state && state.wells) || []) {
      const key = 'well:' + well.id;
      const obj = keep(key, () => {
        const group = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.25, 0.55, 12),
          new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.8 }),
        );
        ring.position.y = 0.28;
        const water = new THREE.Mesh(
          new THREE.CircleGeometry(0.85, 12),
          new THREE.MeshStandardMaterial({ color: 0x3aa0b8, roughness: 0.3 }),
        );
        water.rotation.x = -Math.PI / 2;
        water.position.y = 0.5;
        group.add(ring, water);
        return group;
      });
      obj.position.set(well.x, groundHeight(well.x, well.z), well.z);
      seen.add(key);
    }
    for (const dock of (state && state.docks) || []) {
      const key = 'dock:' + dock.id;
      const obj = keep(key, () => {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.22, 1.3),
          new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.85 }),
        );
        mesh.position.y = 0.2;
        mesh.castShadow = true;
        return mesh;
      });
      obj.position.set(dock.x, groundHeight(dock.x, dock.z), dock.z);
      seen.add(key);
    }
    for (const temple of (state && state.temples) || []) {
      const key = 'temple:' + temple.id;
      const obj = keep(key, () => {
        const group = new THREE.Group();
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 0.4, 3.2),
          new THREE.MeshStandardMaterial({ color: 0xd8c7a0, roughness: 0.7 }),
        );
        base.position.y = 0.2;
        const hall = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 2.2, 2.2),
          new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.65 }),
        );
        hall.position.y = 1.5;
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(1.9, 1.3, 4),
          new THREE.MeshStandardMaterial({ color: 0xb5523a, roughness: 0.6 }),
        );
        roof.position.y = 3.2;
        roof.rotation.y = Math.PI / 4;
        group.add(base, hall, roof);
        return group;
      });
      obj.position.set(temple.x, groundHeight(temple.x, temple.z), temple.z);
      seen.add(key);
    }
    for (const wall of (state && state.walls) || []) {
      const key = 'wall:' + wall.id;
      const obj = keep(key, () => {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(wall.length || 10, 1.6, 0.55),
          new THREE.MeshStandardMaterial({ color: 0x9a9488, roughness: 0.85 }),
        );
        mesh.position.y = 0.8;
        mesh.castShadow = true;
        return mesh;
      });
      obj.position.set(wall.x, groundHeight(wall.x, wall.z), wall.z);
      obj.rotation.y = wall.rot || 0;
      seen.add(key);
    }
    hideMissing(seen);
  }

  return { present };
}
