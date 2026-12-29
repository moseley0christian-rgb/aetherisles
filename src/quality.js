/**
 * Renderer quality. Auto detection, plus a saved Graphics setting.
 * Modern phones boot high. Nothing here is a sim rule.
 */

const STORE = 'aether-graphics';

/**
 * @typedef {'low'|'medium'|'high'} QualityTier
 * @typedef {'auto'|QualityTier} QualityPref
 * @typedef {{
 *   tier: QualityTier,
 *   pref: QualityPref,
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

function isPhoneLike() {
  try {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod|Android/i.test(ua)) return true;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 520;
  } catch (e) {
    return window.innerWidth < 520;
  }
}

function isAppleMobile() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

/** @returns {QualityPref} */
export function readGraphicsPref() {
  try {
    const q = new URLSearchParams(location.search).get('quality');
    if (q === 'low' || q === 'medium' || q === 'high' || q === 'auto') return q;
  } catch (e) { /* ignore */ }
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === 'low' || saved === 'medium' || saved === 'high' || saved === 'auto') return saved;
  } catch (e) { /* ignore */ }
  return 'auto';
}

/** @param {QualityPref} pref */
export function writeGraphicsPref(pref) {
  try { localStorage.setItem(STORE, pref); } catch (e) { /* ignore */ }
}

/**
 * @param {QualityTier} tier
 * @param {boolean} phone
 * @param {QualityPref} pref
 * @returns {Quality}
 */
export function qualityForTier(tier, phone, pref) {
  if (tier === 'low') {
    return {
      tier, pref, phone, pixelRatio: 1.25, shadows: false, shadowMap: 512,
      foliage: 0.55, particles: 0.55, bloom: false, mist: 0.5, extraFalls: 1,
      citizenDetail: true,
    };
  }
  if (tier === 'medium') {
    return {
      tier, pref, phone, pixelRatio: 1.6, shadows: true, shadowMap: 1024,
      foliage: 0.82, particles: 0.8, bloom: true, mist: 0.8, extraFalls: 2,
      citizenDetail: true,
    };
  }
  return {
    tier: 'high', pref, phone, pixelRatio: 2, shadows: true, shadowMap: 2048,
    foliage: 1, particles: 1, bloom: true, mist: 1, extraFalls: 3,
    citizenDetail: true,
  };
}

/** @returns {QualityTier} */
export function detectTier() {
  const phone = isPhoneLike();
  const mem = Number(navigator.deviceMemory) || 0;
  const cores = Number(navigator.hardwareConcurrency) || 0;
  const gpu = rendererName().toLowerCase();
  const software = /swiftshader|llvmpipe|softpipe|microsoft basic/.test(gpu);
  const apple = isAppleMobile() || /apple gpu|apple a\d|apple m\d/.test(gpu);

  if (apple && !software) return 'high';
  if (software && !apple) return 'medium';
  if ((mem && mem <= 2) || (cores && cores <= 2)) return 'low';
  if (phone && cores && cores <= 4 && mem && mem <= 3) return 'medium';
  if (phone) return 'high';
  if ((mem && mem <= 4) || (cores && cores <= 4)) return 'medium';
  return 'high';
}

/**
 * @returns {Quality}
 */
export function detectQuality() {
  const pref = readGraphicsPref();
  const phone = isPhoneLike();
  const tier = pref === 'auto' ? detectTier() : pref;
  return qualityForTier(tier, phone, pref);
}

/**
 * @param {Quality} quality
 * @param {number} highCount
 */
export function scaledCount(quality, highCount) {
  return Math.max(1, Math.round(highCount * quality.foliage));
}
