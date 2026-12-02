// Qishloqlar joylashuvi (sof ma'lumot — sinov skriptlari ham o'qiydi).
export const WALL = 0.3;
export const HEIGHT = 3;
export const FLAT_RADIUS = 20;

// door: eshik qaysi tomonda — 0 janub (+Z), 1 sharq (+X), 2 shimol (-Z), 3 g'arb (-X)
const LAYOUT = [
  { x: -10, z: -9, w: 8, d: 7, door: 0 },
  { x: 9, z: -8, w: 7, d: 8, door: 3 },
  { x: -8, z: 9, w: 7, d: 7, door: 1 },
  { x: 10, z: 10, w: 9, d: 7, door: 2 },
];

export const VILLAGES = [
  { name: 'Markaz', x: 40, z: 20 },
  { name: 'Shimol qishloq', x: 100, z: -110 },
  { name: "G'arb qishloq", x: -120, z: 40 },
  { name: 'Janub qishloq', x: -20, z: 170 },
];

export const HOUSES = VILLAGES.flatMap((v) => LAYOUT.map((h) => ({ ...h, x: v.x + h.x, z: v.z + h.z })));
