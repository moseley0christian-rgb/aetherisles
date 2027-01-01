/**
 * Progressive art loader. Visual only. Falls back to procedural meshes
 * when a file is missing or GLTFLoader cannot start.
 */
import * as THREE from 'three';

const TEXTURES = [
  'grass_albedo', 'grass_normal', 'grass_rough',
  'dirt_albedo', 'dirt_normal',
  'rock_albedo', 'rock_normal',
  'bark_albedo', 'bark_normal',
  'leaf_albedo', 'canopy_albedo', 'canopy_normal',
  'thatch_albedo', 'thatch_normal',
  'wood_albedo', 'wood_normal',
  'brick_albedo', 'brick_normal',
  'plaster_albedo', 'plaster_normal',
  'cloth_albedo', 'water_normal',
  'path_albedo', 'path_normal',
];

const MODELS = [
  'tree_0', 'tree_1', 'tree_2', 'tree_3', 'tree_soft_0', 'tree_soft_1', 'tree_soft_2', 'great_tree',
  'fern', 'fern_soft', 'bush', 'bush_soft', 'bush_flower', 'flower', 'flower_soft',
  'plant_big', 'plant_fan', 'grass_0', 'grass_1', 'glow_0', 'glow_1', 'mushroom_soft',
  'rock_0', 'rock_1', 'rock_soft', 'cliff', 'lily', 'bamboo', 'vine', 'moss_hang', 'fall_rock', 'fall_top',
  'house_thatch', 'house_cottage', 'house_hall', 'house_brick', 'house_aether',
  'bridge_wood', 'bridge_stone', 'harbor', 'skyport', 'boat', 'airship', 'roots', 'citizen',
  'prop_stall', 'prop_cart', 'prop_barrel', 'prop_crate', 'prop_bench', 'prop_lantern', 'prop_fence',
  'wonder', 'castle', 'cathedral', 'observatory', 'smokestack', 'lift_crystal', 'lamp', 'arcology', 'living_star',
];

function setProgress(ratio, label) {
  const bar = document.getElementById('load-fill');
  const text = document.getElementById('load-text');
  if (bar) bar.style.width = Math.round(ratio * 100) + '%';
  if (text && label) text.textContent = label;
}

function prepTex(tex, srgb) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * @param {(n: number, label: string) => void} [onProgress]
 */
export async function loadArtPack(onProgress) {
  const report = (n, label) => {
    setProgress(n, label);
    if (onProgress) onProgress(n, label);
  };
  report(0.02, 'Loading the isles');
  const pack = { textures: {}, models: {}, ok: false };
  const loader = new THREE.TextureLoader();
  let done = 0;
  const total = TEXTURES.length + MODELS.length;

  await Promise.all(TEXTURES.map((name) => new Promise((resolve) => {
    loader.load('./assets/textures/' + name + '.webp', (tex) => {
      const srgb = name.endsWith('albedo') || name === 'leaf_albedo' || name === 'cloth_albedo';
      pack.textures[name] = prepTex(tex, srgb);
      done++;
      report(done / total, 'Painting the jungle');
      resolve();
    }, undefined, () => {
      done++;
      report(done / total, 'Painting the jungle');
      resolve();
    });
  })));

  let GLTFLoader = null;
  try {
    ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
  } catch (err) {
    console.warn('GLTFLoader unavailable, using procedural meshes.', err);
    report(1, 'Ready');
    return pack;
  }
  const gltf = new GLTFLoader();
  await Promise.all(MODELS.map((name) => new Promise((resolve) => {
    gltf.load('./assets/models/' + name + '.glb', (file) => {
      pack.models[name] = file;
      done++;
      report(done / total, 'Raising the groves');
      resolve();
    }, undefined, () => {
      done++;
      report(done / total, 'Raising the groves');
      resolve();
    });
  })));

  pack.ok = !!(pack.models.tree_0 && pack.textures.grass_albedo);
  report(1, pack.ok ? 'Ready' : 'Using the drawn world');
  return pack;
}

export function hideLoader() {
  const el = document.getElementById('loader');
  if (el) el.classList.add('is-done');
}

/**
 * Collect mesh geometries from a loaded GLB, in scene order.
 * @param {import('three').Object3D | null} root
 */
export function meshesOf(root) {
  const list = [];
  if (!root) return list;
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) list.push(obj);
  });
  return list;
}
