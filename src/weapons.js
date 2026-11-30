import * as THREE from 'three';
import { buildAssaultRifle, buildShotgun, buildArm } from './models.js';

const DEFS = [
  { name: 'Avtomat', damage: 22, delay: 0.1, mag: 30, reserve: 150, spread: 0.018, pellets: 1, auto: true, reload: 1.6, recoil: 0.008, range: 250, muzzle: 0.68, hands: [[0, -0.13, 0.13], [-0.02, -0.06, -0.28]] },
  { name: 'Miltiq (shotgun)', damage: 14, delay: 0.8, mag: 6, reserve: 36, spread: 0.07, pellets: 9, auto: false, reload: 2.2, recoil: 0.045, range: 70, muzzle: 0.63, hands: [[0, -0.09, 0.15], [-0.02, -0.07, -0.3]] },
  { name: 'Snayper', damage: 110, delay: 1.2, mag: 5, reserve: 25, spread: 0.002, pellets: 1, auto: false, reload: 2.5, recoil: 0.06, range: 450, muzzle: 0.7, hands: [[0, -0.1, 0.17], [-0.02, -0.08, -0.2]] },
  { name: "To'pponcha", damage: 30, delay: 0.22, mag: 12, reserve: 72, spread: 0.014, pellets: 1, auto: false, reload: 1.2, recoil: 0.022, range: 120, muzzle: 0.2, hands: [[0, -0.07, 0.05]] },
];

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

export function buildGuns(assets) {
  return [
    buildAssaultRifle(),
    buildShotgun(assets.textures),
    loadedGun(assets.models.rifle, null, -0.08),
    loadedGun(assets.models.pistol, /pistol_b|slide_b|hammer_b|trigger_b|magazine|bullet/, 0.04),
  ];
}

export class Weapons {
  constructor(camera, guns) {
    this.camera = camera;
    this.holder = new THREE.Group();
    camera.add(this.holder);

    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd060 }),
    );
    this.flash.visible = false;
    this.holder.add(this.flash);

    this.models = DEFS.map((def, i) => {
      const model = new THREE.Group();
      model.add(guns[i].clone());
      def.hands.forEach((hand, k) => model.add(buildArm(hand, k === 0 ? 1 : -1.6)));
      this.holder.add(model);
      return model;
    });
    this.holder.position.set(0.2, -0.2, -0.52);
    this.reset();
  }

  reset() {
    this.slots = DEFS.map((def) => ({ def, ammo: def.mag, reserve: def.reserve }));
    this.trigger = false;
    this.aiming = false;
    this.bob = 0;
    this.kick = 0;
    this.switchTo(0);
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
    this.models.forEach((m, i) => (m.visible = i === index));
  }

  reload() {
    const s = this.current;
    if (this.reloading > 0 || s.ammo === s.def.mag || s.reserve === 0) return false;
    this.reloading = s.def.reload;
    return true;
  }

  addAmmo() {
    for (const s of this.slots) s.reserve = Math.min(s.reserve + s.def.mag * 2, s.def.reserve * 2);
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
        s.reserve -= n;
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
        this.flash.position.set(0, 0.02, -s.def.muzzle);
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

    // Snayperda qurol o'rniga optik nishon ko'rinadi.
    this.scoped = this.aiming && this.reloading <= 0 && s.def.name === 'Snayper';
    this.holder.visible = !this.scoped;
    const sniperZoom = s.def.name === 'Snayper' ? 22 : 48;
    const fov = this.aiming ? sniperZoom : 75;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fov, 12, dt);
    this.camera.updateProjectionMatrix();
    return shot;
  }
}
