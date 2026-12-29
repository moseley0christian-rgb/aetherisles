/**
 * Light bloom on emissive night flora. High tier only.
 * Falls back to a no-op if the Three.js addons fail to load.
 */
import * as THREE from 'three';

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {boolean} enabled
 */
export async function createBloom(renderer, scene, camera, enabled) {
  if (!enabled) {
    return {
      enabled: false,
      setSize() {},
      render() { renderer.render(scene, camera); },
    };
  }
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
    ]);
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.08, 0.28, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    return {
      enabled: true,
      setSize(w, h) { composer.setSize(w, h); },
      render() { composer.render(); },
    };
  } catch (err) {
    console.warn('Bloom unavailable, drawing without postprocess.', err);
    return {
      enabled: false,
      setSize() {},
      render() { renderer.render(scene, camera); },
    };
  }
}
