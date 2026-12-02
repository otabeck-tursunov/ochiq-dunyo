// Arena: oroldan tashqarida, dengiz ustidagi devor bilan o'ralgan maydon.
// Mijoz ham, server ham shu fayldan foydalanadi.
export const ARENA = { x: 0, z: 362, half: 30, y: 2 };
export const ARENA_SCORE_LIMIT = 20;

export const TEAMS = [
  { name: 'Qizil', color: 0xe0483c, css: '#ff6b5e' },
  { name: "Ko'k", color: 0x3c7be0, css: '#5ea0ff' },
];

// Har jamoa o'z tomonida tiriladi: 0 — shimol (-Z), 1 — janub (+Z).
export const TEAM_SPAWNS = [-1, 1].map((side) =>
  [-24, -9, 9, 24].map((x) => [ARENA.x + x, ARENA.z + side * 26]));

export const insideArena = (x, z) => Math.abs(x - ARENA.x) <= ARENA.half + 1 && Math.abs(z - ARENA.z) <= ARENA.half + 1;
