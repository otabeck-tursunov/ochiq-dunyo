// 14 ta qurolning modeli. Stvol -Z tomonga qaraydi.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildAssaultRifle, buildShotgun } from './models.js';
import { WEAPONS } from './weaponData.js';

const std = (color, roughness = 0.5, metalness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const metal = std(0x26282a, 0.4, 0.8);
const black = std(0x17181a, 0.65, 0.15);
const wood = std(0x6e3f1e, 0.55, 0);
const tan = std(0x8a7650, 0.7, 0.1);
const green = std(0x3f4a2e, 0.65, 0.1);
const silver = std(0x9ea3a8, 0.3, 0.9);

// Yuklangan modelni stvoli -Z ga qaraydigan qilib markazlaydi.
function loadedGun(model, hidden, offsetZ) {
  const gun = model.clone();
  gun.traverse((o) => {
    if (hidden?.test(o.name)) o.visible = false;
  });
  gun.rotation.y = Math.PI / 2;
  gun.position.z = offsetZ;
  const group = new THREE.Group();
  group.add(gun);
  return group;
}

// Umumiy quruvchi: o'lchamlar va qismlar har qurolda boshqacha.
function custom(o) {
  const group = new THREE.Group();
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d, x, y, z, material) => add(new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.2), material, x, y, z);
  const rod = (radius, length, y, z, material) => add(new THREE.CylinderGeometry(radius, radius, length, 10).rotateX(Math.PI / 2), material, 0, y, z);

  const body = o.body ?? 0.32;
  const front = -body / 2;
  box(o.width ?? 0.06, o.height ?? 0.085, body, 0, 0, 0, o.receiver ?? metal);
  if (o.guard) box(0.064, 0.065, o.guard, 0, -0.004, front - o.guard / 2, o.guardMaterial ?? black);
  const barrel = o.barrel ?? 0.25;
  const start = front - (o.guard ?? 0) * 0.6;
  rod(o.bore ?? 0.012, barrel, 0.01, start - barrel / 2, metal);
  if (o.muzzle) rod((o.bore ?? 0.012) * 1.8, 0.07, 0.01, start - barrel, black);

  if (o.mag === 'curved') {
    box(0.036, 0.11, 0.07, 0, -0.095, -0.06, o.magMaterial ?? black).rotation.x = 0.18;
    box(0.036, 0.1, 0.07, 0, -0.18, -0.092, o.magMaterial ?? black).rotation.x = 0.5;
  } else if (o.mag === 'straight') {
    box(0.036, 0.19, 0.055, 0, -0.13, -0.055, black);
  } else if (o.mag === 'grip') {
    box(0.03, 0.14, 0.04, 0, -0.19, 0.085, black);
  } else if (o.mag === 'drum') {
    add(new THREE.CylinderGeometry(0.085, 0.085, 0.09, 18).rotateZ(Math.PI / 2), green, 0, -0.13, -0.05);
  } else if (o.mag === 'box') {
    box(0.11, 0.13, 0.14, -0.01, -0.12, -0.05, green);
  }
  box(0.038, 0.13, 0.055, 0, -0.095, 0.09, o.gripMaterial ?? black).rotation.x = -0.35;

  const back = body / 2;
  if (o.stock === 'solid') {
    box(0.048, 0.085, 0.26, 0, -0.035, back + 0.12, o.stockMaterial ?? wood).rotation.x = 0.13;
    box(0.052, 0.13, 0.04, 0, -0.055, back + 0.25, black);
  } else if (o.stock === 'skeleton') {
    box(0.025, 0.022, 0.22, 0, 0.015, back + 0.11, o.stockMaterial ?? black);
    box(0.025, 0.022, 0.2, 0, -0.06, back + 0.12, o.stockMaterial ?? black).rotation.x = -0.2;
    box(0.045, 0.13, 0.035, 0, -0.03, back + 0.23, black);
  } else if (o.stock === 'tube') {
    rod(0.018, 0.2, 0, back + 0.1, metal);
    box(0.044, 0.11, 0.05, 0, -0.025, back + 0.2, black);
  }

  if (o.scope) {
    rod(0.028, o.scope, 0.095, -0.02, black);
    rod(0.037, 0.05, 0.095, -0.02 - o.scope / 2, black);
    rod(0.034, 0.04, 0.095, -0.02 + o.scope / 2, black);
    for (const z of [-0.07, 0.04]) box(0.02, 0.05, 0.025, 0, 0.06, z, metal);
  } else {
    box(0.01, 0.035, 0.02, 0, 0.06, front + 0.03, metal);
    box(0.03, 0.03, 0.02, 0, 0.056, back - 0.04, metal);
  }
  if (o.bipod) {
    for (const side of [-1, 1]) box(0.012, 0.16, 0.012, side * 0.04, -0.07, start - barrel * 0.5, metal).rotation.z = side * 0.4;
  }
  return group;
}

// Qurol raqami bo'yicha modellar ro'yxati (tartib weaponData.js bilan bir xil).
export function buildGuns(assets) {
  const pistolHidden = /pistol_b|slide_b|hammer_b|trigger_b|magazine|bullet/;
  const guns = [
    buildAssaultRifle(),
    buildShotgun(assets.textures),
    loadedGun(assets.models.rifle, null, -0.08),
    loadedGun(assets.models.pistol, pistolHidden, 0.04),
    custom({ guard: 0.17, guardMaterial: wood, barrel: 0.24, mag: 'curved', magMaterial: std(0x7a3a1c, 0.5, 0.4), stock: 'solid', gripMaterial: wood }), // AKM
    custom({ receiver: tan, guard: 0.2, guardMaterial: tan, barrel: 0.18, muzzle: true, mag: 'curved', stock: 'skeleton', stockMaterial: tan, height: 0.1 }), // SCAR-L
    custom({ body: 0.34, guard: 0.1, barrel: 0.08, bore: 0.017, mag: 'straight', stock: 'skeleton', height: 0.095 }), // UMP45
    custom({ body: 0.22, barrel: 0.08, mag: 'grip', stock: 'none', height: 0.09 }), // Micro UZI
    custom({ body: 0.26, height: 0.15, receiver: black, barrel: 0.09, muzzle: true, mag: 'straight', stock: 'tube' }), // Vector
    custom({ guard: 0.18, barrel: 0.2, bore: 0.019, mag: 'drum', stock: 'solid', stockMaterial: black }), // S12K
    custom({ body: 0.34, receiver: metal, guard: 0.2, guardMaterial: wood, barrel: 0.3, mag: 'straight', stock: 'solid', scope: 0.2 }), // SKS
    custom({ body: 0.36, receiver: green, guard: 0.16, guardMaterial: green, barrel: 0.42, bore: 0.015, muzzle: true, mag: 'straight', stock: 'solid', stockMaterial: green, scope: 0.3, bipod: true }), // AWM
    custom({ body: 0.4, height: 0.11, width: 0.075, guard: 0.16, barrel: 0.34, bore: 0.017, muzzle: true, mag: 'box', stock: 'skeleton', bipod: true }), // M249
    custom({ body: 0.2, width: 0.048, height: 0.075, receiver: silver, barrel: 0.04, bore: 0.016, stock: 'none' }), // Deagle
  ];
  if (guns.length !== WEAPONS.length) throw new Error('Qurol modellari soni jadvalga mos emas');
  return guns;
}

// Qo'l joylari va stvol uchi — birinchi shaxs ko'rinishi uchun.
export function holdPoints(id) {
  const { type } = WEAPONS[id];
  if (type === 'pistol') return { muzzle: 0.2, hands: [[0, -0.09, 0.07]] };
  if (id === 0) return { muzzle: 0.68, hands: [[0, -0.13, 0.13], [-0.02, -0.06, -0.28]] };
  if (id === 2) return { muzzle: 0.7, hands: [[0, -0.1, 0.17], [-0.02, -0.08, -0.2]] };
  if (type === 'smg') return { muzzle: 0.34, hands: [[0, -0.11, 0.1], [-0.02, -0.07, -0.18]] };
  return { muzzle: { sniper: 0.68, lmg: 0.66, dmr: 0.6, shotgun: 0.55 }[type] ?? 0.52, hands: [[0, -0.11, 0.1], [-0.02, -0.05, -0.27]] };
}

// Yerda yotadigan va boshqalar qo'lidagi qurol: bir materialli qismlar birlashtiriladi
// (chizish buyruqlari kamayadi).
export function bakeGun(source) {
  source.updateMatrixWorld(true);
  const parts = new Map();
  source.traverseVisible((o) => {
    if (!o.isMesh) return;
    const geometry = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    }
    if (!parts.has(o.material)) parts.set(o.material, []);
    parts.get(o.material).push(geometry);
  });
  const group = new THREE.Group();
  for (const [material, geometries] of parts) group.add(new THREE.Mesh(mergeGeometries(geometries), material));
  return group;
}
