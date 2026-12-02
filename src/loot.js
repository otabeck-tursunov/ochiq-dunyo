// Yerda yotgan qurol, o'q-dori va dorilar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { heightAt, CAMPS } from './terrain.js';
import { HOUSES } from './villages.js';
import { ARENA } from './arenaData.js';
import { WEAPONS, AMMO } from './weaponData.js';
import { bakeGun } from './gunModels.js';
import { quality } from './quality.js';

const AUTO_RESPAWN = 60; // dori va o'q-dori qayta paydo bo'ladi (yakka o'yin)
const REACH = 2.2;
// Kuchli qurollar kamroq uchraydi.
const RARITY = [8, 8, 5, 4, 8, 6, 7, 6, 4, 4, 4, 1.5, 2, 3];

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bir xil urug' (seed) hamma o'yinchida bir xil o'ljani beradi.
export function generateLoot(seed, arena = false) {
  const random = randomFrom(seed);
  const items = [];
  const pickWeapon = () => {
    let roll = random() * RARITY.reduce((a, b) => a + b, 0);
    return RARITY.findIndex((weight) => (roll -= weight) < 0);
  };
  const add = (item, x, z) => items.push({ ...item, i: items.length, x, z, y: heightAt(x, z) + 0.09 });
  const weapon = (x, z, id = pickWeapon()) => {
    add({ kind: 'weapon', id, amount: WEAPONS[id].mag }, x, z);
    const type = WEAPONS[id].ammo;
    add({ kind: 'ammo', id: type, amount: AMMO[type].box }, x + 0.7, z + 0.3);
  };

  if (arena) {
    // Arena: qurollar maydon bo'ylab, eng kuchlilari markaziy supada.
    const spots = [[-25, -20], [25, 20], [20, -25], [-20, 25], [-8, -10], [8, 10], [10, -8], [-10, 8], [-23, 3], [23, -3], [3, -23], [-3, 23]];
    for (const [dx, dz] of spots) weapon(ARENA.x + dx, ARENA.z + dz);
    for (const [dx, id] of [[-1.8, 11], [1.8, 12]]) {
      weapon(ARENA.x + dx, ARENA.z, id);
      for (const item of items.slice(-2)) item.y = ARENA.y + 2.29;
    }
    for (const [dx, dz] of [[-17, -17], [17, 17], [17, -17], [-17, 17], [0, -8], [0, 8]]) add({ kind: 'medkit' }, ARENA.x + dx, ARENA.z + dz);
    return items;
  }
  for (const h of HOUSES) {
    // Uy ichidagi burchaklarga qo'yiladi.
    const spot = (sx, sz) => [h.x + sx * (h.w / 2 - 1.3), h.z + sz * (h.d / 2 - 1.2)];
    weapon(...spot(-0.8, -0.5));
    if (random() < 0.6) weapon(...spot(0.5, 0.7));
    if (random() < 0.5) add({ kind: 'medkit' }, ...spot(-0.6, 0.8));
    const types = Object.keys(AMMO);
    const type = types[Math.floor(random() * types.length)];
    add({ kind: 'ammo', id: type, amount: AMMO[type].box }, ...spot(0.9, -0.7));
  }
  for (const c of CAMPS) {
    weapon(c.x - 2, c.z + 5);
    add({ kind: 'medkit' }, c.x - 3, c.z - 3);
    add({ kind: 'ammo', id: '5.56', amount: 60 }, c.x + 3, c.z + 3);
    add({ kind: 'ammo', id: '7.62', amount: 60 }, c.x + 3, c.z + 4.2);
  }
  // Boshlang'ich joy yonida bitta avtomat va miltiq.
  weapon(5, -4, 0);
  weapon(-5, -4, 1);
  add({ kind: 'medkit' }, -6, -6);
  return items;
}

export function itemName(item) {
  if (item.kind === 'weapon') return WEAPONS[item.id].name;
  return item.kind === 'ammo' ? AMMO[item.id].name : 'Dori qutisi';
}

export class Loot {
  constructor(scene, guns) {
    this.scene = scene;
    this.items = new Map();
    this.guns = guns.map((gun) => bakeGun(gun));
    const ring = new THREE.RingGeometry(0.42, 0.52, 20).rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.7, depthWrite: false }));
    this.ammoShape = new RoundedBoxGeometry(0.34, 0.22, 0.24, 2, 0.03);
    this.ammoMaterials = Object.fromEntries(Object.entries(AMMO).map(([k, v]) => [k, new THREE.MeshLambertMaterial({ color: v.color })]));
    this.stripe = new THREE.MeshLambertMaterial({ color: 0xe8e8e2 });
    this.red = new THREE.MeshLambertMaterial({ color: 0xc41c1c, emissive: 0x3a0000 });
  }

  model(item) {
    const group = new THREE.Group();
    const box = (w, h, d, material, y = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.y = y;
      group.add(mesh);
    };
    if (item.kind === 'weapon') {
      const gun = this.guns[item.id].clone();
      // Yonboshlab yotadi.
      gun.rotation.z = Math.PI / 2;
      gun.scale.setScalar(1.25);
      group.add(gun, this.ring.clone());
    } else if (item.kind === 'ammo') {
      const mesh = new THREE.Mesh(this.ammoShape, this.ammoMaterials[item.id]);
      mesh.position.y = 0.04;
      group.add(mesh);
      box(0.35, 0.04, 0.08, this.stripe, 0.14);
    } else {
      box(0.46, 0.26, 0.32, this.stripe, 0.07);
      box(0.2, 0.02, 0.07, this.red, 0.21);
      box(0.07, 0.02, 0.2, this.red, 0.21);
    }
    group.position.set(item.x, item.y, item.z);
    group.rotation.y = (item.i * 2.4) % 6.28;
    return group;
  }

  add(item) {
    this.remove(item.i);
    this.items.set(item.i, { ...item, mesh: null, wait: 0 });
  }

  remove(i) {
    const item = this.items.get(i);
    if (item?.mesh) this.scene.remove(item.mesh);
    this.items.delete(i);
  }

  reset(seed, arena = false) {
    for (const i of [...this.items.keys()]) this.remove(i);
    for (const item of generateLoot(seed, arena)) this.add(item);
    this.next = 100000; // yakka o'yinda tashlangan narsalar raqami
  }

  // Multiplayer: olingan narsa yashiriladi, server qaytarsa yana chiqadi.
  setTaken(i, taken) {
    const item = this.items.get(i);
    if (item) item.wait = taken ? Infinity : 0;
  }

  // Yakka o'yinda olingandan keyin: dori va o'q qaytadi, qurol yo'qoladi.
  consume(item) {
    if (item.kind === 'weapon') this.remove(item.i);
    else item.wait = AUTO_RESPAWN;
  }

  drop(data, position) {
    this.add({ ...data, i: this.next++, x: position.x, y: position.y + 0.09, z: position.z });
  }

  // Eng yaqin qurol (F bilan olinadi).
  nearestWeapon(position) {
    let best = null;
    let distance = REACH;
    for (const item of this.items.values()) {
      if (item.kind !== 'weapon' || item.wait > 0 || Math.abs(item.y - position.y) > 1.5) continue;
      const d = Math.hypot(item.x - position.x, item.z - position.z);
      if (d < distance) {
        best = item;
        distance = d;
      }
    }
    return best;
  }

  // Yaqindagilarni chizadi; ustidan yurilgan dori va o'q uchun onTouch chaqiriladi.
  update(dt, position, onTouch) {
    const view = quality.simpleProps ? 35 : 55;
    for (const item of this.items.values()) {
      if (item.wait > 0) item.wait -= dt;
      const available = !(item.wait > 0);
      const d = Math.hypot(item.x - position.x, item.z - position.z);
      const visible = available && d < view;
      if (visible && !item.mesh) {
        item.mesh = this.model(item);
        this.scene.add(item.mesh);
      }
      if (item.mesh) item.mesh.visible = visible;
      if (available && onTouch && item.kind !== 'weapon' && d < 1.2 && Math.abs(item.y - position.y) < 1.5) onTouch(item);
    }
  }
}
