// Yer balandligi va asosiy joylar (brauzersiz ham ishlaydi).
import * as THREE from 'three';
import { VILLAGES, FLAT_RADIUS } from './villages.js';
import { ARENA, insideArena } from './arenaData.js';

export const WORLD_SIZE = 600;
export const HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = -2;

export const CAMPS = [
  { name: 'Shimol', x: 20, z: -170 },
  { name: 'Sharq', x: 175, z: -30 },
  { name: 'G\'arb', x: -170, z: -50 },
  { name: 'Janubi-sharq', x: 110, z: 150 },
  { name: 'Janubi-g\'arb', x: -125, z: 140 },
];

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function noise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(xi, zi), hash(xi + 1, zi), u),
    THREE.MathUtils.lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u),
    v,
  );
}

function rawHeight(x, z) {
  let h = (noise(x / 90, z / 90) - 0.45) * 26;
  h += (noise(x / 35, z / 35) - 0.5) * 7;
  h += (noise(x / 12, z / 12) - 0.5) * 1.2;
  // Orol chetlari suvga tushadi.
  const edge = THREE.MathUtils.smoothstep(Math.hypot(x, z), HALF * 0.78, HALF * 0.98);
  return THREE.MathUtils.lerp(h, -12, edge);
}

export const FLAT_ZONES = [{ x: 0, z: 0 }, ...CAMPS].map((c) => ({
  x: c.x,
  z: c.z,
  y: Math.max(rawHeight(c.x, c.z), 1),
}));

export const VILLAGE_ZONES = VILLAGES.map((v) => ({ x: v.x, z: v.z, y: Math.max(rawHeight(v.x, v.z), 0.5) }));

export function heightAt(x, z) {
  // Arena dengiz ustida, o'z poliga ega.
  if (insideArena(x, z)) return ARENA.y;
  let h = rawHeight(x, z);
  for (const f of FLAT_ZONES) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < 40) h = THREE.MathUtils.lerp(f.y, h, THREE.MathUtils.smoothstep(d, 18, 40));
  }
  // Qishloqlar tagidagi yer tekislanadi.
  for (const f of VILLAGE_ZONES) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < 36) h = THREE.MathUtils.lerp(f.y, h, THREE.MathUtils.smoothstep(d, FLAT_RADIUS, 36));
  }
  return h;
}
