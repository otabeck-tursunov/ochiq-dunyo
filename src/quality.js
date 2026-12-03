// Grafika sifati: kuchsiz kompyuterlar uchun yengil sozlamalar.
import * as THREE from 'three';
import { isTouch } from './device.js';

const PRESETS = {
  low: {
    pixelRatio: 0.65, antialias: false, shadows: 0, grass: 0, viewDistance: 260, fogStart: 60,
    simpleMaterials: true, simpleProps: true, soldierDistance: 90, terrainSegments: 200,
  },
  medium: {
    pixelRatio: 1, antialias: true, shadows: 1024, grass: 26, viewDistance: 520, fogStart: 90,
    simpleMaterials: false, simpleProps: false, soldierDistance: 120, terrainSegments: 240,
  },
  high: {
    pixelRatio: 1.25, antialias: true, shadows: 2048, grass: 42, viewDistance: 1200, fogStart: 110,
    simpleMaterials: false, simpleProps: false, soldierDistance: 150, terrainSegments: 300,
  },
};
const KEY = 'grafika';

// Videokarta va protsessorga qarab darajani taxmin qiladi.
function detect() {
  // Telefon va planshetlar uchun yengil sozlama.
  if (isTouch) return 'low';
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const threads = navigator.hardwareConcurrency || 4;
  if (threads <= 4 || (navigator.deviceMemory ?? 8) <= 4) return 'low';
  if (/SwiftShader|llvmpipe|Basic Render/i.test(gpu)) return 'low';
  // O'rnatilgan videokartalar.
  if (/Intel|Radeon\(TM\) Graphics|Mali|Adreno/i.test(gpu)) return 'medium';
  return 'high';
}

function stored() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const choice = PRESETS[stored()] ? stored() : 'auto';
export const level = choice === 'auto' ? detect() : choice;
// Telefon ekrani mayda: past sifatda ham tasvir juda xira bo'lib qolmasin.
export const quality = isTouch ? { ...PRESETS[level], pixelRatio: Math.max(PRESETS[level].pixelRatio, 0.95) } : PRESETS[level];

// Sozlama o'zgarsa sahifa qayta yuklanadi — soya va materiallar boshidan yaratiladi.
export function saveChoice(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    return;
  }
  location.reload();
}

// Past sifatda og'ir PBR materiallar oddiy Lambert materialiga almashtiriladi.
const converted = new Map();
export function simplify(object) {
  if (!quality.simpleMaterials) return object;
  object.traverse((o) => {
    const m = o.material;
    if (!m?.isMeshStandardMaterial) return;
    if (!converted.has(m)) {
      const color = m.color.clone();
      // Yaltiroq metallar atrof aksisiz juda qora ko'rinadi.
      if (m.metalness > 0.5) color.lerp(new THREE.Color(0x777777), 0.2);
      converted.set(m, new THREE.MeshLambertMaterial({
        color, map: m.map, transparent: m.transparent, opacity: m.opacity, side: m.side,
        alphaTest: m.alphaTest, emissive: m.emissive,
      }));
    }
    o.material = converted.get(m);
  });
  return object;
}

// Sekundiga kadr kam bo'lsa, "Avto" rejimida tasvir o'lchamini asta kichraytiradi.
export function createAutoScaler(renderer) {
  let ratio = Math.min(devicePixelRatio, quality.pixelRatio);
  let frames = 0;
  let since = performance.now();
  return () => {
    if (choice !== 'auto') return;
    frames++;
    const now = performance.now();
    if (now - since < 3000) return;
    const fps = (frames * 1000) / (now - since);
    // Orqa fondagi oynada kadrlar sun'iy sekinlashadi — hisobga olinmaydi.
    if (!document.hidden && fps > 5 && fps < 28 && ratio > 0.45) {
      ratio = Math.max(0.45, ratio - 0.1);
      renderer.setPixelRatio(ratio);
    }
    frames = 0;
    since = now;
  };
}
