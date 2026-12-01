import * as THREE from 'three';
import { CAMPS, heightAt } from './world.js';

const OUTPOST = { x: -60, z: -100 };
const DOCUMENTS = [1, 2, 3].map((i) => ({ x: CAMPS[i].x, z: CAMPS[i].z + 3 }));
const RACE = [
  { x: -45, z: 36 },
  { x: -66, z: -15 },
  { x: -90, z: 45 },
  { x: -45, z: 90 },
  { x: 0, z: 99 },
];
const RACE_TIME = 60;
const BOSS_CAMP = 4;
const BOSS_INDEX = 5; // qo'mondon missiyasining tartib raqami

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Missions {
  // game: { team(), vehicles, enemies, message(text), sound() }
  // team() — tirik o'yinchilar: { position, driving }
  constructor(scene, game) {
    this.scene = scene;
    this.game = game;
    const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.35, depthWrite: false, fog: false });
    // Nishon joylarini ko'rsatuvchi yorug' ustunlar.
    this.beams = Array.from({ length: 5 }, () => {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 60, 10, 1, true), beamMaterial);
      beam.visible = false;
      scene.add(beam);
      return beam;
    });
    this.list = this.build();
    this.reset();
  }

  build() {
    const { vehicles, enemies } = this.game;
    const team = () => this.game.team();
    const anyNear = (point, radius, filter = () => true) =>
      team().some((p) => filter(p) && distance(p.position, point) < radius);
    return [
      {
        title: 'Transport',
        text: 'Yoningizdagi jipga o\'tiring (F)',
        targets: () => vehicles.list.slice(0, 1).map((v) => v.group.position),
        update: () => team().some((p) => p.driving),
      },
      {
        title: 'Razvedka',
        text: 'Shimoli-g\'arbdagi kuzatuv nuqtasiga boring (xaritada sariq halqa)',
        targets: () => [OUTPOST],
        update: () => anyNear(OUTPOST, 8),
      },
      {
        title: 'Birinchi zarba',
        text: 'Shimol lagerini tozalang',
        targets: () => [CAMPS[0]],
        progress: () => `Dushmanlar: ${enemies.aliveInCamp(0)}`,
        update: () => enemies.aliveInCamp(0) === 0,
      },
      {
        title: 'Maxfiy hujjatlar',
        text: 'Uchta lagerdan hujjatlarni oling (piyoda)',
        start: () => {
          this.found = new Set();
        },
        targets: () => DOCUMENTS.filter((_, i) => !this.found.has(i)),
        progress: () => `Hujjatlar: ${this.found.size} / ${DOCUMENTS.length}`,
        update: () => {
          DOCUMENTS.forEach((d, i) => {
            if (this.found.has(i) || !anyNear(d, 2, (p) => !p.driving)) return;
            this.found.add(i);
            this.game.message('Hujjat olindi');
            this.game.sound();
          });
          return this.found.size === DOCUMENTS.length;
        },
      },
      {
        title: 'Tezkor yetkazish',
        text: `Jipda barcha nuqtalardan ${RACE_TIME} soniyada o'ting`,
        start: () => {
          this.checkpoint = 0;
          this.timeLeft = RACE_TIME;
        },
        targets: () => [RACE[this.checkpoint]],
        progress: () =>
          this.checkpoint === 0
            ? 'Birinchi nuqtaga jipda boring'
            : `Nuqta: ${this.checkpoint} / ${RACE.length}   Vaqt: ${Math.ceil(this.timeLeft)}`,
        update: (dt) => {
          // Vaqt birinchi nuqtadan keyin boshlanadi.
          if (this.checkpoint > 0) this.timeLeft -= dt;
          if (this.timeLeft <= 0) {
            this.checkpoint = 0;
            this.timeLeft = RACE_TIME;
            this.game.message('Vaqt tugadi! Birinchi nuqtadan qayta boshlang');
          }
          if (anyNear(RACE[this.checkpoint], 8, (p) => p.driving)) {
            this.checkpoint++;
            this.game.sound();
          }
          if (this.checkpoint < RACE.length) return false;
          this.checkpoint = RACE.length - 1;
          return true;
        },
      },
      {
        title: 'Qo\'mondon',
        text: 'Janubi-g\'arb lageridagi qo\'mondonni yo\'q qiling',
        start: () => {
          this.boss = enemies.spawnBoss(BOSS_CAMP);
        },
        targets: () => [this.boss.group.position],
        progress: () => `Qo'mondon joni: ${Math.max(0, Math.ceil(this.boss.health))}`,
        update: () => this.boss.health <= 0,
      },
      {
        title: 'Yakuniy tozalash',
        text: 'Qolgan barcha lagerlarni tozalang',
        targets: () => CAMPS.filter((_, i) => enemies.aliveInCamp(i) > 0),
        update: () => CAMPS.every((_, i) => enemies.aliveInCamp(i) === 0),
      },
    ];
  }

  reset() {
    this.index = 0;
    this.boss = null;
    this.list[0].start?.();
    this.updateBeams(0);
  }

  // Co-op: hostdan sheriklarga.
  snapshot() {
    return { i: this.index, f: [...(this.found ?? [])], c: this.checkpoint ?? 0, t: this.timeLeft ?? 0 };
  }

  apply({ i, f, c, t }) {
    // Qo'mondon dushmanlar ro'yxatida ham bo'lishi kerak.
    if (i >= BOSS_INDEX && !this.boss) this.boss = this.game.enemies.spawnBoss(BOSS_CAMP);
    this.index = i;
    this.found = new Set(f);
    this.checkpoint = c;
    this.timeLeft = t;
  }

  get done() {
    return this.index >= this.list.length;
  }

  get targets() {
    return this.done ? [] : this.list[this.index].targets();
  }

  get description() {
    if (this.done) return 'Barcha missiyalar bajarildi';
    const m = this.list[this.index];
    const progress = m.progress ? `\n${m.progress()}` : '';
    return `Missiya ${this.index + 1} / ${this.list.length}: ${m.title}\n${m.text}${progress}`;
  }

  update(dt) {
    if (this.done) return;
    if (this.list[this.index].update(dt)) {
      this.index++;
      this.game.sound();
      if (this.done) {
        this.updateBeams(dt);
        return;
      }
      this.list[this.index].start?.();
      this.game.message(`Missiya bajarildi! Keyingisi: ${this.list[this.index].title}`);
    }
    this.updateBeams(dt);
  }

  updateBeams() {
    const targets = this.targets;
    this.beams.forEach((beam, i) => {
      const t = targets[i];
      beam.visible = Boolean(t);
      if (t) beam.position.set(t.x, heightAt(t.x, t.z) + 32, t.z);
    });
  }
}
