/**
 * Helpers that turn loaded GLBs into instanced scene meshes.
 */
import * as THREE from 'three';
import { meshesOf } from './assets.js';

/** Shared clock for foliage sway. The renderer writes elapsed seconds here. */
export const windClock = { value: 0 };

const WIND_KEYS = ['leaf', 'grass', 'fern', 'bush', 'flower', 'plant', 'vine', 'clover', 'petal'];

function wantsWind(mat, meshName) {
  const label = ((mat && mat.name) || '') + ' ' + (meshName || '');
  const lower = label.toLowerCase();
  return WIND_KEYS.some((key) => lower.includes(key));
}

/**
 * One stylized treatment for mixed packs: soft painted contrast, and wind on foliage.
 * @param {THREE.Material} mat
 * @param {string} [meshName]
 */
export function stylizeMaterial(mat, meshName = '') {
  if (!mat || mat.userData.stylized) return mat;
  mat.userData.stylized = true;
  const wind = wantsWind(mat, meshName);
  if ('roughness' in mat) mat.roughness = Math.min(1, (mat.roughness ?? 0.75) * 0.85 + 0.12);
  const label = ((mat.name || '') + ' ' + meshName).toLowerCase();
  if (label.includes('leaf') || label.includes('grass') || label.includes('bush') || label.includes('plant') || label.includes('fern')) {
    mat.color.lerp(new THREE.Color('#3f9a58'), 0.18);
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windClock;
    if (wind) {
      shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float sway = sin(uWindTime * 1.55 + transformed.x * 1.8 + transformed.z * 1.4);
        float lift = max(transformed.y, 0.0);
        transformed.x += sway * lift * 0.05;
        transformed.z += cos(uWindTime * 1.2 + transformed.x) * lift * 0.025;
      `);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
      float painted = dot(gl_FragColor.rgb, vec3(0.30, 0.59, 0.11));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * (0.76 + 0.34 * smoothstep(0.12, 0.9, painted)), 0.38);
      #include <dithering_fragment>
    `);
  };
  mat.customProgramCacheKey = () => (wind ? 'aether-stylize-wind' : 'aether-stylize');
  mat.needsUpdate = true;
  return mat;
}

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
    stylizeMaterial(mat, src.name || mat.name);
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
      stylizeMaterial(obj.material, obj.name || obj.material.name);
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
