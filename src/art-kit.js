/**
 * Helpers that turn loaded GLBs into instanced scene meshes.
 */
import * as THREE from 'three';
import { meshesOf } from './assets.js';

/**
 * @param {THREE.Scene} scene
 * @param {any} gltf
 * @param {number} cap
 * @param {{ cast?: boolean, receive?: boolean }} [opts]
 */
export function dressMaterial(mat, textures) {
  if (!mat || !textures) return mat;
  // Third-party models already carry their own maps. Leave those alone.
  if (mat.map) return mat;
  const name = (mat.name || '').toLowerCase();
  if (name.includes('green') || name.includes('leaf')) {
    mat.color.multiplyScalar(0.78);
  }
  if (name.includes('leaf') || name.includes('fern')) {
    applyMaps(mat, textures.leaf_albedo, textures.canopy_normal);
    mat.alphaTest = 0.35;
    mat.transparent = false;
    mat.side = THREE.DoubleSide;
  } else if (name.includes('canopy') || name.includes('bush')) {
    applyMaps(mat, textures.canopy_albedo, textures.canopy_normal);
    mat.color = new THREE.Color(0xf2ffe8);
    mat.emissive = new THREE.Color(0x1a6a40);
    mat.emissiveIntensity = 0.12;
  } else if (name.includes('bark') || name.includes('root') || name.includes('wood') || name.includes('dock') || name.includes('hull') || name.includes('gondola')) {
    applyMaps(mat, textures.bark_albedo || textures.wood_albedo, textures.bark_normal || textures.wood_normal);
  } else if (name.includes('thatch') || name.includes('roof')) {
    applyMaps(mat, textures.thatch_albedo, textures.thatch_normal);
  } else if (name.includes('brick')) {
    applyMaps(mat, textures.brick_albedo, textures.brick_normal);
  } else if (name.includes('wall') || name.includes('plaster')) {
    applyMaps(mat, textures.plaster_albedo, textures.plaster_normal);
  } else if (name.includes('rock') || name.includes('cliff') || name.includes('stone')) {
    applyMaps(mat, textures.rock_albedo, textures.rock_normal);
  } else if (name.includes('cloth') || name.includes('sail') || name.includes('bag')) {
    applyMaps(mat, textures.cloth_albedo, null);
  }
  return mat;
}

export function instancedFromGltf(scene, gltf, cap, opts = {}) {
  if (!gltf || !gltf.scene) return [];
  gltf.scene.updateMatrixWorld(true);
  const parts = [];
  for (const src of meshesOf(gltf.scene)) {
    const mat = src.material.clone();
    mat.name = src.material.name;
    dressMaterial(mat, opts.textures);
    // Instancing ignores node transforms. Bake them so a multi-piece house stays assembled.
    const geometry = src.geometry.clone();
    geometry.applyMatrix4(src.matrixWorld);
    const mesh = new THREE.InstancedMesh(geometry, mat, cap);
    mesh.name = src.name || src.material.name || '';
    mesh.castShadow = !!opts.cast;
    mesh.receiveShadow = !!opts.receive;
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    parts.push(mesh);
  }
  return parts;
}

export function setParts(parts, i, dummy) {
  dummy.updateMatrix();
  for (const mesh of parts) mesh.setMatrixAt(i, dummy.matrix);
}

export function finishParts(parts, count) {
  for (const mesh of parts) {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

export function cloneModel(gltf, textures) {
  if (!gltf || !gltf.scene) return null;
  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      obj.material = obj.material.clone();
      obj.material.name = obj.material.name || '';
      dressMaterial(obj.material, textures);
    }
  });
  return root;
}

export function applyMaps(material, map, normal) {
  if (!material) return;
  if (map) {
    material.map = map;
    material.needsUpdate = true;
  }
  if (normal && 'normalMap' in material) {
    material.normalMap = normal;
    material.normalScale = new THREE.Vector2(0.7, 0.7);
    material.needsUpdate = true;
  }
}
