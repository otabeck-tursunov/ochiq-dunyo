// Bir xonadagi o'yin qoidalari. Sog'liq, hisob va tirilishni server hal qiladi.
import { WEAPONS, START_WEAPON } from '../src/weaponData.js';
import { TEAM_SPAWNS, ARENA_SCORE_LIMIT } from '../src/arenaData.js';

export const SCORE_LIMIT = 15;
export const MAX_PLAYERS = 8;
const SPAWNS = [[0, 0], [20, -152], [175, -12], [-170, -32], [110, 168], [-125, 158]];
const CARS = 3;
const RESPAWN = 3;
const PROTECTION = 2;
const REMATCH = 8;
const COOP_RESPAWN = 5;
const COOP_REMATCH = 12;
const LOOT_RESPAWN = 90;
const ARENA_LOOT_RESPAWN = 20;
const MAX_LOOT = 400;
const MAX_DROPS = 150;
const DROP_BASE = 1000; // tashlangan narsalar raqami shundan boshlanadi

const round = (v) => Math.round(v * 100) / 100;
const number = (v, limit) => (Number.isFinite(v) ? Math.max(-limit, Math.min(limit, v)) : 0);
const index = (v, size) => Number.isInteger(v) && v >= 0 && v < size;
const point = (p) => (Array.isArray(p) ? [number(p[0], 400), number(p[1], 100), number(p[2], 400)].map(round) : [0, 0, 0]);

export function cleanName(name) {
  return String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'O\'yinchi';
}

export class Room {
  // mode: 'pvp' — bir-biriga qarshi, 'arena' — yopiq maydonda, 'coop' — birgalikda. Co-opda dushman va
  // missiyalarni "host" o'yinchi hisoblaydi, server uzatib turadi.
  constructor(mode) {
    this.mode = mode === 'coop' || mode === 'arena' ? mode : 'pvp';
    this.limit = this.mode === 'arena' ? ARENA_SCORE_LIMIT : SCORE_LIMIT;
    this.host = null;
    this.players = new Map();
    this.cars = Array.from({ length: CARS }, () => null);
    this.nextId = 1;
    this.resetLoot();
    this.time = 0;
    this.restartAt = 0;
    this.teamScore = [0, 0]; // faqat arenada
  }

  get empty() {
    return this.players.size === 0;
  }

  // send(message) — shu o'yinchiga xabar yuboradi.
  join(name, send) {
    if (this.players.size >= MAX_PLAYERS) return null;
    const player = {
      id: this.nextId++, name: cleanName(name), send, kills: 0, deaths: 0,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: START_WEAPON, car: null, heading: 0,
      stance: 0, lean: 0, hp: 100, alive: true, respawnAt: 0, safeUntil: this.time + PROTECTION,
      lastHurt: -100, lastHeal: -100, budget: {},
      // Arenada yangi o'yinchi kamroq a'zoli jamoaga qo'shiladi.
      team: this.mode === 'arena' ? this.smallerTeam() : null,
    };
    const spawn = this.spawnPoint(player);
    [player.x, player.z] = spawn;
    this.players.set(player.id, player);
    this.host ??= player.id;
    send({
      t: 'welcome', id: player.id, spawn, cars: this.cars, limit: this.limit,
      mode: this.mode, host: this.host === player.id, team: player.team,
      loot: { seed: this.seed, taken: [...this.taken.keys()], drops: [...this.drops.values()] },
    });
    this.sendScores();
    return player.id;
  }

  leave(id) {
    this.players.delete(id);
    if (this.host === id) {
      this.host = this.players.keys().next().value ?? null;
      this.players.get(this.host)?.send({ t: 'host' });
    }
    this.sendScores();
  }

  broadcast(message, except) {
    for (const p of this.players.values()) if (p.id !== except) p.send(message);
  }

  sendScores() {
    const list = [...this.players.values()]
      .map(({ id, name, kills, deaths, team }) => ({ id, name, kills, deaths, team }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    this.broadcast({ t: 'scores', list, teams: this.teamScore });
  }

  smallerTeam() {
    const count = [0, 0];
    for (const p of this.players.values()) count[p.team]++;
    return count[1] < count[0] ? 1 : 0;
  }

  // Raqiblardan eng uzoq nuqta.
  spawnPoint(player) {
    const others = [...this.players.values()].filter((p) => p !== player && p.alive);
    // Co-opda sherik yonida tirilamiz.
    if (this.mode === 'coop') return others.length ? [others[0].x + 2.5, others[0].z + 2.5] : SPAWNS[0];
    if (this.mode === 'arena') {
      // O'z tomonidagi, raqiblardan eng uzoq (va sherik ustiga tushmaydigan) nuqta.
      const own = TEAM_SPAWNS[player.team];
      const nearest = ([x, z], list) => Math.min(100, ...list.map((p) => Math.hypot(p.x - x, p.z - z)));
      const rivals = others.filter((p) => p.team !== player.team);
      const score = (s) => nearest(s, rivals) + Math.min(3, nearest(s, others)) * 10;
      return own.reduce((best, s) => (score(s) > score(best) ? s : best));
    }
    const spawns = SPAWNS;
    if (!others.length) return spawns[0];
    const score = ([x, z]) => Math.min(...others.map((p) => Math.hypot(p.x - x, p.z - z)));
    return spawns.reduce((best, s) => (score(s) > score(best) ? s : best));
  }

  message(id, data) {
    const player = this.players.get(id);
    if (!player || !data || typeof data !== 'object') return;
    if (data.t === 'state') this.state(player, data);
    else if (data.t === 'shot') this.shot(player, data);
    else if (data.t === 'hit' && this.mode !== 'coop') this.hit(player, data);
    else if (data.t === 'heal') this.heal(player);
    else if (data.t === 'take') this.take(player, data.i);
    else if (data.t === 'drop') this.drop(player, data.item);
    else if (this.mode === 'coop') this.coopMessage(player, data);
  }

  // O'lja: har kim qaysi narsani olganini server hal qiladi.
  resetLoot() {
    this.seed = Math.floor(Math.random() * 1e9);
    this.taken = new Map(); // raqam -> qaytadigan vaqt
    this.drops = new Map();
    this.nextDrop = DROP_BASE;
  }

  take(player, i) {
    if (!player.alive || !Number.isInteger(i) || i < 0 || this.taken.has(i)) return;
    if (i >= DROP_BASE) {
      if (!this.drops.delete(i)) return;
    } else {
      if (i >= MAX_LOOT) return;
      this.taken.set(i, this.time + (this.mode === 'arena' ? ARENA_LOOT_RESPAWN : LOOT_RESPAWN));
    }
    this.broadcast({ t: 'taken', i, by: player.id });
  }

  drop(player, item) {
    if (!player.alive || !item || !index(item.id, WEAPONS.length) || this.drops.size >= MAX_DROPS) return;
    if (!this.allow(player, 'drop', 0.5)) return;
    const [x, y, z] = point([item.x, item.y, item.z]);
    if (Math.hypot(x - player.x, z - player.z) > 5) return;
    const amount = Math.floor(Math.max(0, Math.min(WEAPONS[item.id].mag, number(item.amount, 200))));
    const dropped = { i: this.nextDrop++, kind: 'weapon', id: item.id, amount, x, y, z };
    this.drops.set(dropped.i, dropped);
    this.broadcast({ t: 'dropped', item: dropped });
  }

  coopMessage(player, data) {
    const host = this.players.get(this.host);
    if (data.t === 'enemyHit') {
      // Sherikning o'qi dushmanga tegdi — hostga uzatamiz.
      if (player !== host && player.alive && index(data.i, 64) && this.allow(player, `enemy${data.i}`, 0.08)) {
        host?.send({ t: 'enemyHit', i: data.i, damage: Math.max(0, number(data.damage, 800)) });
      }
      return;
    }
    // Qolgan xabarlarni faqat host yubora oladi.
    if (player !== host) return;
    if (data.t === 'world' && data.w && typeof data.w === 'object') {
      this.broadcast({ t: 'world', w: data.w }, player.id);
    } else if (data.t === 'event') {
      // Mukofot faqat ma'lum maydonlardan iborat bo'ladi.
      const r = data.reward;
      const reward = r && typeof r === 'object'
        ? { heal: Boolean(r.heal), ammo: Boolean(r.ammo), ...(index(r.weapon, WEAPONS.length) ? { weapon: r.weapon } : {}) }
        : undefined;
      this.broadcast({ t: 'event', text: String(data.text).slice(0, 140), reward }, player.id);
    } else if (data.t === 'enemyShot') {
      this.enemyShot(data);
    } else if (data.t === 'victory' && !this.restartAt) {
      this.restartAt = this.time + COOP_REMATCH;
      this.broadcast({ t: 'over', winner: 0 });
    }
  }

  enemyShot(data) {
    this.broadcast({ t: 'enemyShot', from: point(data.from), to: point(data.to) }, this.host);
    const target = this.players.get(data.target);
    const damage = Math.max(0, number(data.damage, 20));
    if (!damage || !target || !target.alive || this.restartAt || this.time < target.safeUntil) return;
    this.hurt(target, target.car !== null ? damage * 0.4 : damage, 0);
    if (target.hp > 0) return;
    this.kill(target, COOP_RESPAWN);
    this.broadcast({ t: 'kill', killer: 0, victim: target.id });
    this.sendScores();
  }

  hurt(target, damage, by) {
    target.hp = Math.max(0, target.hp - damage);
    target.lastHurt = this.time;
    target.send({ t: 'hurt', by });
  }

  kill(target, delay) {
    target.alive = false;
    target.car = null;
    target.deaths++;
    target.respawnAt = this.time + delay;
  }

  state(player, data) {
    if (!player.alive) return;
    player.x = number(data.x, 400);
    player.y = number(data.y, 100);
    player.z = number(data.z, 400);
    player.yaw = number(data.yaw, 1e6);
    player.pitch = number(data.pitch, 2);
    player.heading = number(data.heading, 1e6);
    if (index(data.weapon, WEAPONS.length)) player.weapon = data.weapon;
    player.stance = index(data.stance, 3) ? data.stance : 0;
    player.lean = number(data.lean, 1);

    let car = this.mode !== 'arena' && index(data.car, CARS) ? data.car : null;
    if (car !== null && [...this.players.values()].some((p) => p !== player && p.car === car)) {
      player.send({ t: 'eject' });
      car = null;
    }
    player.car = car;
    if (car !== null) this.cars[car] = { x: player.x, z: player.z, heading: player.heading };
  }

  shot(player, data) {
    if (!player.alive || !Array.isArray(data.to)) return;
    const to = data.to.slice(0, 9).map(point);
    this.broadcast({ t: 'shot', id: player.id, weapon: player.weapon, from: point(data.from), to }, player.id);
  }

  // Juda tez-tez kelayotgan zarbalarni rad etadi (tarmoq kechikishi uchun zaxira bilan).
  allow(player, key, delay) {
    const bucket = (player.budget[key] ??= { tokens: 3, time: this.time });
    bucket.tokens = Math.min(3, bucket.tokens + (this.time - bucket.time) / delay);
    bucket.time = this.time;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  hit(attacker, data) {
    const target = this.players.get(data.target);
    if (this.restartAt || !attacker.alive || !target || target === attacker || !target.alive) return;
    // Arenada sheriklarga o'q ta'sir qilmaydi.
    if (this.mode === 'arena' && target.team === attacker.team) return;
    if (this.time < target.safeUntil) return;
    const distance = Math.hypot(target.x - attacker.x, target.z - attacker.z);

    let damage;
    if (data.car) {
      if (attacker.car === null || distance > 6 || !this.allow(attacker, `car${target.id}`, 1)) return;
      damage = 200;
    } else {
      if (!index(data.weapon, WEAPONS.length) || distance > 470) return;
      const weapon = WEAPONS[data.weapon];
      if (!this.allow(attacker, `${data.weapon}-${target.id}`, weapon.delay)) return;
      const body = Number.isInteger(data.body) ? Math.max(0, data.body) : 0;
      const head = Number.isInteger(data.head) ? Math.max(0, data.head) : 0;
      if (body + head < 1 || body + head > weapon.pellets) return;
      damage = weapon.damage * (body + head * 2.5);
      if (target.car !== null) damage *= 0.4;
    }

    this.hurt(target, damage, attacker.id);
    if (target.hp > 0) return;

    this.kill(target, RESPAWN);
    attacker.kills++;
    const arena = this.mode === 'arena';
    if (arena) this.teamScore[attacker.team]++;
    this.broadcast({ t: 'kill', killer: attacker.id, victim: target.id });
    this.sendScores();
    if ((arena ? this.teamScore[attacker.team] : attacker.kills) >= this.limit) {
      this.restartAt = this.time + REMATCH;
      this.broadcast({ t: 'over', winner: attacker.id, team: arena ? attacker.team : null });
    }
  }

  heal(player) {
    if (!player.alive || player.hp >= 100 || this.time - player.lastHeal < 10) return;
    player.lastHeal = this.time;
    player.hp = Math.min(100, player.hp + 40);
  }

  respawn(player) {
    const spawn = this.spawnPoint(player);
    [player.x, player.z] = spawn;
    Object.assign(player, { hp: 100, alive: true, car: null, safeUntil: this.time + PROTECTION, budget: {} });
    player.send({ t: 'spawn', spawn });
  }

  tick(dt) {
    this.time += dt;
    if (this.restartAt && this.time >= this.restartAt) {
      this.restartAt = 0;
      this.teamScore = [0, 0];
      if (this.mode === 'coop') {
        this.cars.fill(null);
        this.broadcast({ t: 'reset' });
      }
      this.resetLoot();
      this.broadcast({ t: 'lootReset', seed: this.seed });
      for (const p of this.players.values()) {
        p.kills = 0;
        p.deaths = 0;
        this.respawn(p);
      }
      this.sendScores();
    }
    for (const [i, at] of this.taken) {
      if (this.time < at) continue;
      this.taken.delete(i);
      this.broadcast({ t: 'returned', i });
    }
    for (const p of this.players.values()) {
      if (!p.alive && (!this.restartAt || this.mode === 'coop') && this.time >= p.respawnAt) this.respawn(p);
      else if (p.alive && p.hp < 100 && this.time - p.lastHurt > 6) p.hp = Math.min(100, p.hp + 6 * dt);
    }
    // Ixcham ko'rinish; tartibi src/net.js dagi bilan bir xil. Ismlar 'scores' xabarida.
    const players = [...this.players.values()].map((p) => [
      p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), round(p.pitch),
      p.weapon, p.car ?? -1, round(p.heading), Math.ceil(p.hp), p.alive ? 1 : 0, p.stance, round(p.lean),
    ]);
    this.broadcast({ t: 'snap', players });
  }
}
