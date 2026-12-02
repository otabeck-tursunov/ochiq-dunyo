// Qurollar jadvali. Mijoz ham, server ham shu fayldan foydalanadi.
// Birinchi to'rttasining tartibini o'zgartirmang — raqam tarmoqda yuboriladi.

export const AMMO = {
  '5.56': { name: '5.56 mm', color: 0x3f8f45, box: 30 },
  '7.62': { name: '7.62 mm', color: 0xa8662c, box: 30 },
  '9mm': { name: '9 mm', color: 0xc9b23a, box: 30 },
  '12g': { name: '12 kalibr', color: 0xb03030, box: 10 },
  '.300': { name: '.300 Magnum', color: 0x35608f, box: 10 },
};

const w = (name, type, ammo, damage, delay, mag, spread, reload, recoil, range, extra = {}) =>
  ({ name, type, ammo, damage, delay, mag, spread, reload, recoil, range, pellets: 1, auto: false, zoom: 48, ...extra });

export const WEAPONS = [
  w('M416', 'rifle', '5.56', 22, 0.09, 30, 0.016, 1.7, 0.008, 250, { auto: true }),
  w('S1897', 'shotgun', '12g', 14, 0.8, 5, 0.07, 2.4, 0.045, 70, { pellets: 9 }),
  w('Kar98k', 'sniper', '7.62', 110, 1.2, 5, 0.002, 2.6, 0.06, 450, { zoom: 22 }),
  w('P92', 'pistol', '9mm', 30, 0.22, 15, 0.014, 1.2, 0.022, 120),
  w('AKM', 'rifle', '7.62', 30, 0.11, 30, 0.022, 2.1, 0.015, 250, { auto: true }),
  w('SCAR-L', 'rifle', '5.56', 23, 0.1, 30, 0.014, 1.9, 0.007, 260, { auto: true }),
  w('UMP45', 'smg', '9mm', 24, 0.095, 25, 0.02, 1.8, 0.007, 150, { auto: true }),
  w('Micro UZI', 'smg', '9mm', 17, 0.055, 25, 0.034, 1.6, 0.007, 90, { auto: true }),
  w('Vector', 'smg', '9mm', 19, 0.055, 19, 0.018, 1.5, 0.006, 120, { auto: true }),
  w('S12K', 'shotgun', '12g', 11, 0.28, 8, 0.085, 2.8, 0.035, 60, { pellets: 9 }),
  w('SKS', 'dmr', '7.62', 52, 0.28, 10, 0.006, 2.4, 0.028, 350, { zoom: 30 }),
  w('AWM', 'sniper', '.300', 160, 1.6, 5, 0.001, 3.2, 0.08, 460, { zoom: 18 }),
  w('M249', 'lmg', '5.56', 21, 0.075, 100, 0.028, 4.8, 0.009, 260, { auto: true }),
  w('Deagle', 'pistol', '.300', 62, 0.42, 7, 0.012, 1.6, 0.055, 150),
];

export const isPistol = (id) => WEAPONS[id].type === 'pistol';
export const START_WEAPON = 3;
