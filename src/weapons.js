import * as THREE from 'three';
import { buildArm } from './models.js';
import { holdPoints } from './gunModels.js';
import { WEAPONS, AMMO, START_WEAPON, isPistol } from './weaponData.js';

const PISTOL_SLOT = 2; // 0 va 1 — asosiy qurollar

export class Weapons {
  constructor(camera, guns) {
    this.camera = camera;
    this.guns = guns;
    this.holder = new THREE.Group();
    camera.add(this.holder);

    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd060 }),
    );
    this.flash.visible = false;
    this.holder.add(this.flash);

    this.models = new Map();
    this.holder.position.set(0.2, -0.2, -0.52);
    this.reset();
  }

  // Qo'ldagi model birinchi kerak bo'lganda yaratiladi.
  model(id) {
    if (!this.models.has(id)) {
      const model = new THREE.Group();
      model.add(this.guns[id].clone());
      holdPoints(id).hands.forEach((hand, k) => model.add(buildArm(hand, k === 0 ? 1 : -1.6)));
      this.holder.add(model);
      this.models.set(id, model);
    }
    return this.models.get(id);
  }

  makeSlot(id, ammo = WEAPONS[id].mag) {
    const def = WEAPONS[id];
    const pool = this.pool;
    return {
      id,
      def,
      ammo,
      get reserve() {
        return pool[def.ammo];
      },
    };
  }

  // O'yin boshida faqat to'pponcha bor.
  reset() {
    this.pool = Object.fromEntries(Object.keys(AMMO).map((type) => [type, 0]));
    this.pool[WEAPONS[START_WEAPON].ammo] = 45;
    this.slots = [null, null, this.makeSlot(START_WEAPON)];
    this.trigger = false;
    this.aiming = false;
    this.bob = 0;
    this.kick = 0;
    this.switchTo(PISTOL_SLOT);
  }

  get current() {
    return this.slots[this.index];
  }

  switchTo(index) {
    if (!this.slots[index]) return;
    this.index = index;
    this.cooldown = 0.25;
    this.reloading = 0;
    this.fired = false;
    for (const m of this.models.values()) m.visible = false;
    this.model(this.current.id).visible = true;
  }

  // G'ildirakcha: keyingi bo'sh bo'lmagan o'rin.
  cycle(step) {
    for (let i = 1; i <= 3; i++) {
      const next = (this.index + step * i + 9) % 3;
      if (this.slots[next]) return this.switchTo(next);
    }
  }

  // Qurolni oladi. O'rin band bo'lsa, almashtirilgan qurol qaytariladi.
  give(id, ammo) {
    let index = PISTOL_SLOT;
    if (!isPistol(id)) {
      const empty = this.slots.findIndex((s, i) => i < PISTOL_SLOT && !s);
      index = empty >= 0 ? empty : this.index < PISTOL_SLOT ? this.index : 0;
    }
    const old = this.slots[index];
    this.slots[index] = this.makeSlot(id, ammo);
    this.switchTo(index);
    return old ? { id: old.id, ammo: old.ammo } : null;
  }

  // Qo'ldagi qurolni tashlaydi; oxirgi qurol qo'lda qoladi.
  drop() {
    if (this.slots.filter(Boolean).length < 2) return null;
    const { id, ammo } = this.current;
    this.slots[this.index] = null;
    this.index = this.slots.findIndex(Boolean);
    this.switchTo(this.index);
    return { id, ammo };
  }

  reload() {
    const s = this.current;
    if (this.reloading > 0 || s.ammo === s.def.mag || s.reserve === 0) return false;
    this.reloading = s.def.reload;
    return true;
  }

  // Tur berilmasa, qo'ldagi barcha qurollarga o'q qo'shiladi.
  addAmmo(type, amount) {
    const add = (t, n) => (this.pool[t] = Math.min(this.pool[t] + n, AMMO[t].box * 8));
    if (type) add(type, amount);
    else for (const s of this.slots) if (s) add(s.def.ammo, s.def.mag * 2);
  }

  // Otilgan bo'lsa qurol ta'rifini qaytaradi.
  update(dt, player) {
    const s = this.current;
    this.cooldown -= dt;
    this.flash.visible = false;

    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        const n = Math.min(s.def.mag - s.ammo, s.reserve);
        s.ammo += n;
        this.pool[s.def.ammo] -= n;
      }
    }

    if (!this.trigger) this.fired = false;
    let shot = null;
    if (this.trigger && this.cooldown <= 0 && this.reloading <= 0 && (s.def.auto || !this.fired)) {
      if (s.ammo > 0) {
        s.ammo--;
        this.cooldown = s.def.delay;
        this.fired = true;
        this.kick = 1;
        shot = s.def;
        this.flash.visible = true;
        this.flash.position.set(0, 0.02, -holdPoints(s.id).muzzle);
      } else {
        this.reload();
      }
    }

    // Qurol holati: nishonga olish, qadam tebranishi, orqaga zarba.
    this.kick = Math.max(0, this.kick - dt * 8);
    if (player.moving && player.onGround) this.bob += dt * 9;
    const sway = this.aiming ? 0.002 : 0.012;
    const target = this.aiming ? [0, -0.1, -0.42] : [0.2, -0.2, -0.52];
    const lowered = this.reloading > 0 ? 0.18 : 0;
    this.holder.position.set(
      THREE.MathUtils.damp(this.holder.position.x, target[0], 14, dt),
      target[1] + Math.abs(Math.sin(this.bob)) * sway - lowered,
      target[2] + this.kick * 0.08,
    );
    this.holder.rotation.x = this.kick * 0.08 - lowered * 2;

    // Optikali qurolda model o'rniga nishon oynasi ko'rinadi.
    this.scoped = this.aiming && this.reloading <= 0 && s.def.zoom <= 30;
    this.holder.visible = !this.scoped;
    const fov = this.aiming ? s.def.zoom : 75;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fov, 12, dt);
    this.camera.updateProjectionMatrix();
    return shot;
  }
}
