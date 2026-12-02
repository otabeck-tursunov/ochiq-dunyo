// Yakka o'yin va co-op missiyalari: 13 ta ketma-ket vazifa.
import * as THREE from 'three';
import { CAMPS, heightAt } from './world.js';
import { VILLAGES, HOUSES } from './villages.js';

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
const FIRST_WEAPONS = [{ x: 5, z: -4 }, { x: -5, z: -4 }]; // boshlanish joyidagi qurollar (loot.js bilan bir xil)
const CLEAR_VILLAGE = 2; // G'arb qishloq
const MEDICAL = HOUSES.slice(CLEAR_VILLAGE * 4, CLEAR_VILLAGE * 4 + 3);
const RADIO = VILLAGES[0]; // Markaz qishlog'i
const HELIPAD = { x: 0, z: -12 };
const BOSS_CAMP = 4;

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Missions {
  // game: { team(), vehicles, enemies, announce(text, reward), sound(), hasPrimary() }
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
    this.s = {}; // joriy missiya holati (oddiy JSON — co-opda sheriklarga yuboriladi)
    this.list = this.build();
    this.bossIndex = this.list.findIndex((m) => m.boss);
    this.reset();
  }

  // To'lqinli himoya: zonada turish vaqti hisoblanadi, dushman to'lqinlari hujum qiladi.
  defend({ title, text, brief, center, radius, time, waves, perWave, reward }) {
    const { enemies } = this.game;
    return {
      title, text, brief, reward,
      start: () => {
        this.s = { t: time, w: 0, c: 0 };
      },
      reset: () => {
        enemies.clearWave();
        this.s = { t: time, w: 0, c: 0 };
      },
      targets: () => [center],
      progress: () => {
        const inside = this.game.team().some((p) => distance(p.position, center) < radius);
        return inside
          ? `Himoya: ${Math.ceil(this.s.t)} soniya · hujum ${this.s.w} / ${waves}`
          : `Zonaga qayting! Qolgan vaqt: ${Math.ceil(this.s.t)} soniya`;
      },
      update: (dt) => {
        const team = this.game.team();
        // Hamma halok bo'lsa, boshidan.
        if (!team.length) {
          this.list[this.index].reset();
          return false;
        }
        if (team.some((p) => distance(p.position, center) < radius)) {
          this.s.t -= dt;
          this.s.c += dt;
        }
        if (this.s.w < waves && this.s.c >= (this.s.w * time) / waves) {
          enemies.activateWave(perWave, center, 34);
          this.s.w++;
          if (this.s.w > 1) this.game.announce("Yangi hujum to'lqini!");
        }
        if (this.s.t > 0) return false;
        enemies.clearWave();
        return true;
      },
    };
  }

  // Berilgan nuqtalarga piyoda borib narsa yig'ish.
  collect({ title, text, brief, points, label, reward }) {
    const found = () => this.s.f;
    return {
      title, text, brief, reward,
      start: () => {
        this.s = { f: [] };
      },
      targets: () => points.filter((_, i) => !found().includes(i)),
      progress: () => `${label}: ${found().length} / ${points.length}`,
      update: () => {
        const team = this.game.team();
        points.forEach((point, i) => {
          if (found().includes(i) || !team.some((p) => !p.driving && distance(p.position, point) < 2.6)) return;
          this.s.f.push(i);
          this.game.announce(`${label} topildi`);
          this.game.sound();
        });
        return found().length === points.length;
      },
    };
  }

  build() {
    const { vehicles, enemies } = this.game;
    const team = () => this.game.team();
    const anyNear = (point, radius, filter = () => true) => team().some((p) => filter(p) && distance(p.position, point) < radius);
    return [
      {
        title: 'Qurollanish',
        text: 'Boshlanish joyi yonidagi qurollardan birini oling (F)',
        brief: "Markaz: sizda faqat to'pponcha bor.\nYaqin atrofda qurol yotibdi, uni oling.",
        targets: () => FIRST_WEAPONS,
        update: () => this.game.hasPrimary(),
      },
      {
        title: 'Transport',
        text: "Yoningizdagi jipga o'tiring (F)",
        brief: 'Orol katta. Avval transport kerak.',
        targets: () => vehicles.list.slice(0, 1).map((v) => v.group.position),
        update: () => team().some((p) => p.driving),
      },
      {
        title: 'Razvedka',
        text: "Shimoli-g'arbdagi kuzatuv nuqtasiga boring (xaritada sariq halqa)",
        brief: "Kuzatuv nuqtasidan dushman lagerlari ko'rinadi.",
        targets: () => [OUTPOST],
        update: () => anyNear(OUTPOST, 8),
      },
      {
        title: 'Birinchi zarba',
        text: 'Shimol lagerini tozalang',
        brief: "Shimol lageri eng yaqini. Pana joydan foydalaning: o'tirib, yotib yoki mo'ralab oting.",
        reward: { heal: true, ammo: true },
        targets: () => [CAMPS[0]],
        progress: () => `Dushmanlar: ${enemies.aliveInCamp(0)}`,
        update: () => enemies.aliveInCamp(0) === 0,
      },
      {
        title: 'Qishloq soqchilari',
        text: "G'arb qishloqdagi soqchilarni yo'q qiling",
        brief: "Dushman qishloqlarni nazorat qilmoqda.\nUylar ichida qimmatli o'lja bor, lekin avval soqchilar.",
        reward: { ammo: true },
        targets: () => [VILLAGES[CLEAR_VILLAGE]],
        progress: () => `Soqchilar: ${enemies.aliveInVillage(CLEAR_VILLAGE)}`,
        update: () => enemies.aliveInVillage(CLEAR_VILLAGE) === 0,
      },
      this.collect({
        title: 'Tibbiy yordam',
        text: "G'arb qishloqning uylariga kirib, 3 ta dori qutisini toping",
        brief: 'Yaradorlar uchun dori kerak.\nQishloqdagi uylarga eshikdan kiring.',
        points: MEDICAL,
        label: 'Dori qutisi',
        reward: { heal: true, weapon: 6 },
      }),
      this.collect({
        title: 'Maxfiy hujjatlar',
        text: 'Uchta lagerdan hujjatlarni oling (piyoda)',
        brief: 'Dushman rejalari lagerlardagi hujjatlarda.\nHar bir lagerdan bittadan oling.',
        points: DOCUMENTS,
        label: 'Hujjat',
        reward: { ammo: true },
      }),
      this.defend({
        title: 'Radio uzatgich',
        text: 'Markaz qishloqda uzatgichni 45 soniya himoya qiling (zonada turing)',
        brief: 'Biz yordam chaqiryapmiz!\nUzatgich ishlayotganda dushman hujum qiladi, qishloqda turing.',
        center: RADIO,
        radius: 17,
        time: 45,
        waves: 3,
        perWave: 3,
        reward: { heal: true, ammo: true, weapon: 4 },
      }),
      {
        title: 'Tezkor yetkazish',
        text: "Jipda barcha nuqtalardan 60 soniyada o'ting",
        brief: 'Hisobotni tezda yetkazish kerak. Vaqt ketyapti!',
        reward: { heal: true },
        start: () => {
          this.s = { cp: 0, t: RACE_TIME };
        },
        reset: () => {
          this.s = { cp: 0, t: RACE_TIME };
        },
        targets: () => [RACE[this.s.cp]],
        progress: () =>
          this.s.cp === 0
            ? 'Birinchi nuqtaga jipda boring'
            : `Nuqta: ${this.s.cp} / ${RACE.length}   Vaqt: ${Math.ceil(this.s.t)}`,
        update: (dt) => {
          // Vaqt birinchi nuqtadan keyin boshlanadi.
          if (this.s.cp > 0) this.s.t -= dt;
          if (this.s.t <= 0) {
            this.s = { cp: 0, t: RACE_TIME };
            this.game.announce('Vaqt tugadi! Birinchi nuqtadan qayta boshlang');
          }
          if (anyNear(RACE[this.s.cp], 8, (p) => p.driving)) {
            this.s.cp++;
            this.game.sound();
          }
          if (this.s.cp < RACE.length) return false;
          this.s.cp = RACE.length - 1;
          return true;
        },
      },
      {
        title: 'Ofitserlar',
        text: "Sharq lagerdagi 3 ta ofitserni (qizg'ish kiyimda) yo'q qiling",
        brief: "Ularni yo'q qilsak, dushman buyruqsiz qoladi.\nUzoqdan snayper bilan ish ko'rish xavfsizroq.",
        reward: { weapon: 2, ammo: true },
        targets: () => enemies.officers().map((e) => e.group.position),
        progress: () => `Ofitserlar: ${enemies.officers().length}`,
        update: () => enemies.officers().length === 0,
      },
      {
        title: "Qo'mondon",
        text: "Janubi-g'arb lageridagi qo'mondonni yo'q qiling",
        brief: "Qo'mondon o'z lagerida. U kuchli va juda chidamli.\nMashinadan ham foydalaning.",
        boss: true,
        reward: { heal: true, weapon: 11, ammo: true },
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
        brief: 'Dushman sarosimada. Hozir hammasini tugatamiz!',
        reward: { heal: true, ammo: true },
        targets: () => CAMPS.filter((_, i) => enemies.aliveInCamp(i) > 0),
        progress: () => `Qolgan dushmanlar: ${CAMPS.reduce((n, _, i) => n + enemies.aliveInCamp(i), 0)}`,
        update: () => CAMPS.every((_, i) => enemies.aliveInCamp(i) === 0),
      },
      this.defend({
        title: 'Evakuatsiya',
        text: 'Vertolyot maydonida 30 soniya turing — evakuatsiya kelmoqda',
        brief: "Vertolyot yo'lda! Boshlanish nuqtasidagi maydonga boring.\nOxirgi hujumni ushlab turing.",
        center: HELIPAD,
        radius: 15,
        time: 30,
        waves: 2,
        perWave: 4,
      }),
    ];
  }

  reset() {
    this.index = 0;
    this.boss = null;
    this.s = {};
    this.list[0].start?.();
    this.updateBeams(0);
  }

  // O'yinchi halok bo'lib qayta tirilganda vaqtli missiya boshidan boshlanadi.
  restartTransient() {
    if (!this.done) this.list[this.index].reset?.();
  }

  get done() {
    return this.index >= this.list.length;
  }

  get targets() {
    return this.done ? [] : this.list[this.index].targets();
  }

  // Co-op: hostdan sheriklarga.
  snapshot() {
    return { i: this.index, s: this.s };
  }

  apply({ i, s }) {
    // Qo'mondon dushmanlar ro'yxatida ham bo'lishi kerak.
    if (i >= this.bossIndex && !this.boss) this.boss = this.game.enemies.spawnBoss(BOSS_CAMP);
    this.index = i;
    this.s = s ?? {};
  }

  briefing() {
    const m = this.list[this.index];
    return m ? `${m.title.toUpperCase()}\n${m.brief}` : '';
  }

  get description() {
    if (this.done) return 'Barcha missiyalar bajarildi';
    const m = this.list[this.index];
    const progress = m.progress ? `\n${m.progress()}` : '';
    return `Missiya ${this.index + 1} / ${this.list.length}: ${m.title}\n${m.text}${progress}`;
  }

  update(dt) {
    if (this.done) return;
    const mission = this.list[this.index];
    if (mission.update(dt)) {
      this.index++;
      this.game.sound();
      if (!this.done) {
        this.list[this.index].start?.();
        this.game.announce(`Missiya bajarildi!\n${this.briefing()}`, mission.reward);
      } else if (mission.reward) {
        this.game.announce('Missiya bajarildi!', mission.reward);
      }
    }
    this.updateBeams();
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
