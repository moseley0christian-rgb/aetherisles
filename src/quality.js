/**
 * Automatic renderer quality. Detects phones and low-end devices, then
 * scales shadows, particles, foliage, and bloom. Nothing here is a sim rule.
 */

/**
 * @typedef {'low'|'medium'|'high'} QualityTier
 * @typedef {{
 *   tier: QualityTier,
 *   phone: boolean,
 *   pixelRatio: number,
 *   shadows: boolean,
 *   shadowMap: number,
 *   foliage: number,
 *   particles: number,
 *   bloom: boolean,
 *   mist: number,
 *   extraFalls: number,
 *   citizenDetail: boolean,
 * }} Quality
 */

function rendererName() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '') : '';
  } catch (e) {
    return '';
  }
}

/**
 * @returns {Quality}
 */
export function detectQuality() {
  const phone = (() => {
    try {
      return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 520;
    } catch (e) {
      return window.innerWidth < 520;
    }
  })();
  const mem = Number(navigator.deviceMemory) || 8;
  const cores = Number(navigator.hardwareConcurrency) || 8;
  const gpu = rendererName().toLowerCase();
  const software = /swiftshader|llvmpipe|softpipe|microsoft basic/.test(gpu);
  /** @type {QualityTier} */
  let tier = 'high';
  if (phone || mem <= 3 || cores <= 2) tier = 'low';
  else if (software || mem <= 4 || cores <= 4 || window.innerWidth < 900) tier = 'medium';

  if (tier === 'low') {
    return {
      tier, phone: true, pixelRatio: 1.25, shadows: false, shadowMap: 512,
      foliage: 0.42, particles: 0.5, bloom: false, mist: 0.45, extraFalls: 1,
      citizenDetail: false,
    };
  }
  if (tier === 'medium') {
    return {
      tier, phone, pixelRatio: 1.5, shadows: true, shadowMap: 1024,
      foliage: 0.72, particles: 0.75, bloom: false, mist: 0.75, extraFalls: 2,
      citizenDetail: true,
    };
  }
  return {
    tier, phone, pixelRatio: 2, shadows: true, shadowMap: 2048,
    foliage: 1, particles: 1, bloom: true, mist: 1, extraFalls: 3,
    citizenDetail: true,
  };
}

/**
 * @param {Quality} quality
 * @param {number} highCount
 */
export function scaledCount(quality, highCount) {
  return Math.max(1, Math.round(highCount * quality.foliage));
}
