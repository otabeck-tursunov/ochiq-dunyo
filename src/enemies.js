import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { quality } from './quality.js';
import { VILLAGES } from './villages.js';
import { CAMPS, heightAt, resolveCollisions, raycastWorld } from './world.js';

const PER_CAMP = 6;
const GUARDS = [1, 2, 3]; // soqchilari bor qishloqlar (Markaz — bo'sh)
const PER_VILLAGE = 4;
const RESERVE = 8; // hujum to'lqinlari uchun zaxira askarlar
const SIGHT = 55;
const SHOOT_RANGE = 40;
const PACES = ['Idle', 'Walk', 'Run'];
const STANDING = { height: 1.4, dx: 0, dz: 0, hidden: 0 };
// O'tirish uchun suyaklar burilishi (radian, mahalliy X o'qi bo'yicha).
const CROUCH_BONES = { LeftUpLeg: -1.15, RightUpLeg: -0.35, LeftLeg: 1.7, RightLeg: 1.75, Spine: 0.3 };
const CROUCH_DROP = 0.45;

const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.4, metalness: 0.8 });

// Animatsiyali askar modeli va qo'lidagi qurol.
export function buildModel(assets, gunTemplate) {
  const group = new THREE.Group();
  const body = cloneSkinned(assets.soldier.scene);
  body.rotation.y = Math.PI;
  body.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = quality.shadows > 0;
      // Animatsiya paytida g'oyib bo'lmasligi uchun chegara sferasi kattaroq.
      o.computeBoundingSphere();
      o.boundingSphere.radius *= 1.6;
    }
  });
  const gun = gunTemplate.clone();
  gun.rotation.y = Math.PI;
  group.add(body, gun);

  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  for (const name of ['Idle', 'Walk', 'Run']) {
    const clip = THREE.AnimationClip.findByName(assets.soldier.animations, name);
    actions[name] = mixer.clipAction(clip);
  }
  actions.Idle.play();
  mixer.update(Math.random() * 2);
  const hand = body.getObjectByName('mixamorigRightHand') ?? body.getObjectByName('mixamorig:RightHand');
  return { group, body, gun, hand, mixer, actions, animation: 'Idle' };
}

export function animate(e, name, dt) {
  if (e.animation !== name) {
    e.actions[name].reset().fadeIn(0.25).play();
    e.actions[e.animation].fadeOut(0.25);
    e.animation = name;
  }
  // Past sifatda uzoqdagi askarlar kamroq yangilanadi (protsessor tejaladi).
  e.skipped = (e.skipped ?? 0) + dt;
  const interval = quality.simpleProps ? (e.far ? 0.15 : 0.05) : e.far ? 0.06 : 0;
  if (e.skipped < interval) return;
  // Oldingi kadrda qo'shilgan burilishni olib tashlaymiz — to'planib ketmasin.
  for (const [bone, original] of e.posed ?? []) bone.quaternion.copy(original);
  e.posed = null;
  e.mixer.update(e.skipped);
  e.skipped = 0;
  const crouching = e.stance === 1;
  e.body.position.y = crouching ? -CROUCH_DROP : 0;
  if (crouching) {
    e.posed = [];
    for (const [name, angle] of Object.entries(CROUCH_BONES)) {
      const bone = e.body.getObjectByName(`mixamorig${name}`) ?? e.body.getObjectByName(`mixamorig:${name}`);
      if (!bone) continue;
      e.posed.push([bone, bone.quaternion.clone()]);
      bone.rotateX(angle);
    }
  }
  // Qurol o'ng qo'lga ergashadi, stvoli doim oldinga qaraydi.
  e.group.updateMatrixWorld(true);
  e.hand.getWorldPosition(e.gun.position);
  e.group.worldToLocal(e.gun.position);
  e.gun.position.z += 0.12;
}

// Nur va shar kesishishi: masofa yoki null.
export function raySphere(origin, dir, center, radius) {
  const ox = center.x - origin.x;
  const oy = center.y - origin.y;
  const oz = center.z - origin.z;
  const t = ox * dir.x + oy * dir.y + oz * dir.z;
  if (t < 0) return null;
  const d2 = ox * ox + oy * oy + oz * oz - t * t;
  return d2 > radius * radius ? null : t - Math.sqrt(radius * radius - d2);
}

export class Enemies {
  constructor(scene, colliders, assets, gunTemplate) {
    this.scene = scene;
    this.assets = assets;
    this.gunTemplate = gunTemplate;
    this.colliders = colliders;
    this.list = [];
    this.reset();
  }

  reset() {
    for (const e of this.list) this.scene.remove(e.group);
    this.list = [];
    CAMPS.forEach((camp, campIndex) => {
      for (let i = 0; i < PER_CAMP; i++) {
        const angle = (i / PER_CAMP) * Math.PI * 2;
        const soldier = this.add(new THREE.Vector3(camp.x + Math.cos(angle) * 14, 0, camp.z + Math.sin(angle) * 14), { campIndex });
        // Sharq lagerdagi uchta ofitser: chidamliroq, qizg'ish kiyimda.
        if (campIndex === 1 && i % 2 === 0) {
          soldier.officer = true;
          soldier.health = 150;
          this.tint(soldier, 0xff9a85);
        }
      }
    });
    GUARDS.forEach((v) => {
      const village = VILLAGES[v];
      for (let i = 0; i < PER_VILLAGE; i++) {
        const angle = (i / PER_VILLAGE) * Math.PI * 2 + 0.7;
        this.add(new THREE.Vector3(village.x + Math.cos(angle) * 17, 0, village.z + Math.sin(angle) * 17), { campIndex: -1, village: v });
      }
    });
    // Zaxira askarlar: boshida yo'q, missiya to'lqinlarida paydo bo'ladi.
    for (let i = 0; i < RESERVE; i++) {
      const soldier = this.add(new THREE.Vector3(0, 0, 0), { campIndex: -1, reserve: true, health: 0, dying: 9 });
      soldier.group.visible = false;
    }
  }

  add(home, extra) {
    const model = buildModel(this.assets, this.gunTemplate);
    const { group } = model;
    group.position.copy(home).setY(heightAt(home.x, home.z));
    this.scene.add(group);
    const soldier = {
      ...model,
      home,
      goal: home.clone(),
      health: 100,
      cooldown: 1 + Math.random(),
      alert: 0,
      wait: Math.random() * 3,
      dying: 0,
      strafe: Math.random() < 0.5 ? -1 : 1,
      ...extra,
    };
    this.list.push(soldier);
    return soldier;
  }

  tint(soldier, color) {
    const factor = new THREE.Color(color);
    soldier.body.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.color.multiply(factor);
    });
  }

  aliveInVillage(index) {
    return this.list.filter((e) => e.village === index && e.health > 0).length;
  }

  officers() {
    return this.list.filter((e) => e.officer && e.health > 0);
  }

  // Zaxiradan n ta askar markaz atrofida paydo bo'lib, o'yinchilarga hujum qiladi.
  activateWave(n, center, radius = 34) {
    let count = 0;
    for (const e of this.list) {
      if (count >= n) break;
      if (!e.reserve || e.health > 0) continue;
      let placed = false;
      for (let k = 0; k < 14 && !placed; k++) {
        const angle = Math.random() * Math.PI * 2;
        const x = center.x + Math.cos(angle) * radius;
        const z = center.z + Math.sin(angle) * radius;
        if (heightAt(x, z) < -0.5) continue;
        e.group.position.set(x, heightAt(x, z), z);
        e.home.set(center.x, 0, center.z);
        e.goal.copy(e.home);
        placed = true;
      }
      if (!placed) continue;
      Object.assign(e, { health: 100, dying: 0, alert: 30, hunt: true, cooldown: 1.6 });
      e.group.rotation.set(0, 0, 0);
      e.group.visible = true;
      count++;
    }
    return count;
  }

  clearWave() {
    for (const e of this.list) {
      if (!e.reserve || e.health <= 0) continue;
      Object.assign(e, { health: 0, dying: 9, hunt: false });
      e.group.visible = false;
    }
  }

  aliveInCamp(campIndex) {
    return this.list.filter((e) => e.campIndex === campIndex && !e.boss && e.health > 0).length;
  }

  // Kattaroq va chidamliroq qo'mondon.
  spawnBoss(campIndex) {
    const camp = CAMPS[campIndex];
    const model = buildModel(this.assets, this.gunTemplate);
    const { group } = model;
    const home = new THREE.Vector3(camp.x, 0, camp.z + 12);
    group.position.copy(home).setY(heightAt(home.x, home.z));
    group.scale.setScalar(1.5);
    model.body.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.color.set(0xff5a4a);
    });
    this.scene.add(group);
    const boss = {
      ...model, home, campIndex, boss: true, goal: home.clone(),
      health: 700, cooldown: 1, alert: 0, wait: 2, dying: 0, strafe: 1,
    };
    this.list.push(boss);
    return boss;
  }

  // O'yinchi tirilganda tirik dushmanlar o'z joyiga qaytadi.
  calm() {
    for (const e of this.list) {
      if (e.health <= 0) continue;
      e.alert = 0;
      e.cooldown = 1.5;
      e.goal.copy(e.home);
      e.group.position.copy(e.home).setY(heightAt(e.home.x, e.home.z));
    }
  }

  // O'yinchi o'qi: eng yaqin dushmanni topadi.
  hitTest(origin, dir, maxDist) {
    let best = null;
    const center = new THREE.Vector3();
    for (const enemy of this.list) {
      if (enemy.health <= 0) continue;
      const p = enemy.group.position;
      const s = enemy.group.scale.x;
      for (const [y, radius, head] of [[1.66, 0.2, true], [1.18, 0.42, false], [0.5, 0.34, false]]) {
        const t = raySphere(origin, dir, center.set(p.x, p.y + y * s, p.z), radius * s);
        if (t !== null && t < maxDist && (!best || t < best.distance)) best = { enemy, distance: t, head };
      }
    }
    return best;
  }

  damage(enemy, amount) {
    if (enemy.health <= 0) return false;
    enemy.health -= amount;
    this.alertNear(enemy.group.position, 20);
    return enemy.health <= 0;
  }

  alertNear(position, radius) {
    for (const e of this.list) {
      if (e.health > 0 && e.group.position.distanceTo(position) < radius) e.alert = 8;
    }
  }

  // targets: o'yinchi yoki o'yinchilar ro'yxati { position, moving }.
  // onShot(from, to, hit, damage, target) — dushman otganda chaqiriladi.
  update(dt, targets, onShot, viewer) {
    const players = Array.isArray(targets) ? targets : [targets];
    const view = viewer ?? players[0]?.position;
    const eye = new THREE.Vector3();
    const target = new THREE.Vector3();
    const dir = new THREE.Vector3();

    const canSee = (p, player) => {
      eye.set(p.x, p.y + 1.65, p.z);
      const aim = player.aim ?? STANDING;
      target.set(player.position.x + aim.dx, player.position.y + aim.height, player.position.z + aim.dz);
      dir.subVectors(target, eye);
      const len = dir.length();
      dir.divideScalar(len);
      return raycastWorld(eye, dir, len, this.colliders) >= len - 0.1;
    };

    for (const e of this.list) {
      const p = e.group.position;
      if (e.health <= 0) {
        this.fall(e, dt);
        continue;
      }

      // Juda uzoqdagilar chizilmaydi.
      const away = p.distanceTo(view);
      e.group.visible = away < quality.soldierDistance;
      e.far = away > 45;

      // Ko'rinayotgan eng yaqin o'yinchi, bo'lmasa shunchaki eng yaqini.
      const flat = (t) => Math.hypot(t.position.x - p.x, t.position.z - p.z);
      const ordered = [...players].sort((a, b) => flat(a) - flat(b));
      // Ko'rish nurini har kadrda emas, sekundiga besh marta tekshiramiz.
      // Yakka o'yinda o'yinchining raqami yo'q — 0 deb olinadi.
      const idOf = (t) => t.id ?? 0;
      e.look = (e.look ?? Math.random() * 0.2) - dt;
      if (e.look <= 0) {
        e.look = 0.2;
        const found = ordered.find((t) => flat(t) < SIGHT && canSee(p, t));
        e.seen = found ? idOf(found) : null;
      }
      const seen = ordered.find((t) => idOf(t) === e.seen);
      const player = seen ?? ordered[0];
      const sees = Boolean(seen);
      const dx = player ? player.position.x - p.x : 0;
      const dz = player ? player.position.z - p.z : 0;
      const dist = player ? Math.hypot(dx, dz) : Infinity;

      if (sees) e.alert = 6;
      else e.alert -= dt;
      if (!player) e.alert = 0;
      // Hujum to'lqinidagi askarlar o'yinchini to'xtovsiz qidiradi.
      else if (e.hunt) e.alert = Math.max(e.alert, 5);

      let moveX = 0;
      let moveZ = 0;
      let speed = 0;

      if (e.alert > 0) {
        e.group.rotation.y = Math.atan2(dx, dz);
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        if (!sees || dist > 24) {
          moveX = nx;
          moveZ = nz;
          speed = 3.8;
        } else {
          // Yaqinda yon tomonga siljib turadi.
          moveX = -nz * e.strafe;
          moveZ = nx * e.strafe;
          speed = 1.8;
          if (Math.random() < dt * 0.5) e.strafe *= -1;
        }

        e.cooldown -= dt;
        if (sees && dist < SHOOT_RANGE && e.cooldown <= 0) {
          e.cooldown = 0.7 + Math.random() * 0.9;
          const aim = player.aim ?? STANDING;
          // O'tirgan yoki yotgan nishonga tegish qiyinroq.
          const chance = THREE.MathUtils.clamp(0.75 - dist / 70 - (player.moving ? 0.2 : 0) - aim.hidden, 0.07, 0.7);
          const hit = Math.random() < chance;
          const from = new THREE.Vector3(p.x, p.y + 1.35, p.z);
          const to = new THREE.Vector3(player.position.x + aim.dx, player.position.y + aim.height, player.position.z + aim.dz);
          if (!hit) {
            to.x += (Math.random() - 0.5) * 3;
            to.y += Math.random() * 1.5;
            to.z += (Math.random() - 0.5) * 3;
          }
          onShot(from, to, hit, (5 + Math.random() * 5) * (e.boss ? 1.8 : 1), player);
        }
      } else {
        // Patrul
        const gx = e.goal.x - p.x;
        const gz = e.goal.z - p.z;
        const gd = Math.hypot(gx, gz);
        if (gd > 0.8) {
          moveX = gx / gd;
          moveZ = gz / gd;
          speed = 1.6;
          e.group.rotation.y = Math.atan2(gx, gz);
        }
        e.wait -= dt;
        if (e.wait <= 0) {
          e.wait = 4 + Math.random() * 4;
          e.goal.set(e.home.x + (Math.random() - 0.5) * 12, 0, e.home.z + (Math.random() - 0.5) * 12);
        }
      }

      p.x += moveX * speed * dt;
      p.z += moveZ * speed * dt;
      resolveCollisions(p, 0.45, p.y, this.colliders);
      p.y = heightAt(p.x, p.z);

      e.pace = speed > 2.5 ? 2 : speed > 0 ? 1 : 0;
      if (e.group.visible) animate(e, PACES[e.pace], dt);
    }
  }

  fall(e, dt) {
    e.dying += dt;
    e.group.rotation.x = -Math.min(e.dying * 4, Math.PI / 2);
    if (e.dying > 8) e.group.visible = false;
  }

  // Co-op: hostdan sheriklarga yuboriladigan holat — [raqam, x, z, burilish, sog'liq, qadam].
  // full bo'lmasa faqat o'zgargan va o'yinchilarga yaqin dushmanlar yuboriladi.
  snapshot(full = true, viewers = []) {
    const round = (v) => Math.round(v * 10) / 10;
    const rows = [];
    this.sent ??= [];
    this.list.forEach((e, i) => {
      const p = e.group.position;
      const row = [i, round(p.x), round(p.z), round(e.group.rotation.y), Math.ceil(e.health), e.pace ?? 0];
      const key = row.join();
      const hurt = this.sent[i]?.health !== row[4];
      const near = viewers.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < 160);
      if (!full && (this.sent[i]?.key === key || (!near && !hurt))) return;
      this.sent[i] = { key, health: row[4] };
      rows.push(row);
    });
    return rows;
  }

  apply(rows) {
    for (const [i, ...values] of rows) {
      const e = this.list[i];
      if (!e) continue;
      e.remote = values;
      e.health = values[3];
    }
  }

  // Co-op: sherikda dushmanlar hostdan kelgan holatga silliq ergashadi.
  follow(dt, view) {
    const blend = 1 - Math.exp(-12 * dt);
    for (const e of this.list) {
      if (!e.remote) continue;
      const [x, z, ry, , pace] = e.remote;
      const p = e.group.position;
      if (e.health <= 0) {
        this.fall(e, dt);
        continue;
      }
      e.dying = 0;
      p.x += (x - p.x) * blend;
      p.z += (z - p.z) * blend;
      p.y = heightAt(p.x, p.z);
      e.group.rotation.set(0, ry, 0);
      const away = p.distanceTo(view);
      e.group.visible = away < quality.soldierDistance;
      e.far = away > 45;
      e.pace = pace;
      if (e.group.visible) animate(e, PACES[pace] ?? 'Idle', dt);
    }
  }
}
