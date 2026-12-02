// Multiplayer mijozi: server bilan aloqa va boshqa o'yinchilarni ko'rsatish.
import * as THREE from 'three';
import { buildModel, animate, raySphere } from './enemies.js';
import { floorAt, heightAt } from './world.js';
import { PRONE, LEAN_OFFSET } from './stance.js';
import { TEAMS } from './arenaData.js';

const SEND_EVERY = 1 / 15;

function nameTag(text, color = '#fff') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 32px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#000';
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.scale.set(1.8, 0.45, 1);
  sprite.position.y = 2.25;
  return sprite;
}

export class Net {
  // game: { scene, assets, gun, player, weapons, vehicles, colliders, events }
  constructor(game) {
    this.game = game;
    this.remotes = new Map();
    this.scores = [];
    this.limit = 0;
    this.id = null;
    this.alive = true;
    this.health = 100;
    this.sendTimer = 0;
  }

  connect(name, room, mode) {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    this.socket = new WebSocket(`${protocol}://${location.host}/ws`);
    return new Promise((resolve, reject) => {
      // Server javob bermasa tugma qotib qolmasligi uchun.
      const timeout = setTimeout(() => {
        this.socket.close();
        reject(new Error('Server javob bermayapti'));
      }, 8000);
      this.socket.onopen = () => this.send({ t: 'join', name, room, mode });
      this.socket.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.t === 'full') {
          clearTimeout(timeout);
          this.socket.close();
          reject(new Error('Xona to\'la'));
        }
        else this.receive(message);
        if (message.t === 'welcome') {
          clearTimeout(timeout);
          resolve();
        }
      };
      this.socket.onclose = () => {
        reject(new Error('Serverga ulanib bo\'lmadi'));
        if (this.id !== null) this.game.events.disconnected();
      };
    });
  }

  send(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  nameOf(id) {
    return this.scores.find((s) => s.id === id)?.name ?? 'O\'yinchi';
  }

  receive(m) {
    const { events, vehicles } = this.game;
    if (m.t === 'welcome') {
      this.id = m.id;
      this.coop = m.mode === 'coop';
      this.arena = m.mode === 'arena';
      this.team = m.team;
      this.game.player.inArena = this.arena;
      this.host = m.host;
      events.loot(m.loot);
      this.limit = m.limit;
      m.cars.forEach((car, i) => car && vehicles.place(i, car.x, car.z, car.heading));
      events.spawn(m.spawn);
    } else if (m.t === 'snap') {
      this.snapshot(m.players);
      events.tick();
    } else if (m.t === 'host') this.host = true;
    else if (m.t === 'world') events.world(m.w);
    else if (m.t === 'enemyShot') events.enemyShot(m);
    else if (m.t === 'enemyHit') events.enemyHit(m);
    else if (m.t === 'event') events.notice(m.text, m.reward);
    else if (m.t === 'reset') events.reset();
    else if (m.t === 'scores') {
      this.scores = m.list;
      this.teamScore = m.teams;
    }
    else if (m.t === 'spawn') {
      this.alive = true;
      this.health = 100;
      events.spawn(m.spawn);
    } else if (m.t === 'taken') events.taken(m.i, m.by === this.id);
    else if (m.t === 'returned') events.returned(m.i);
    else if (m.t === 'dropped') events.dropped(m.item);
    else if (m.t === 'lootReset') events.loot({ seed: m.seed, taken: [], drops: [] });
    else if (m.t === 'shot') events.shot(m);
    else if (m.t === 'hurt') events.hurt();
    else if (m.t === 'eject') events.eject();
    else if (m.t === 'kill') {
      if (m.victim === this.id) this.alive = false;
      events.kill(m.killer, m.victim);
    } else if (m.t === 'over') events.over(m.winner, m.team);
  }

  snapshot(rows) {
    const seen = new Set();
    for (const [id, x, y, z, yaw, pitch, weapon, car, heading, hp, alive, stance, lean] of rows) {
      const p = { id, x, y, z, yaw, pitch, weapon, car: car < 0 ? null : car, heading, hp, alive: alive === 1, stance, lean };
      if (p.id === this.id) {
        this.health = p.hp;
        continue;
      }
      seen.add(p.id);
      let remote = this.remotes.get(p.id);
      if (!remote) {
        remote = { ...buildModel(this.game.assets, this.game.guns[p.weapon]), shown: p.weapon, data: p, fall: 0, at: new THREE.Vector3(p.x, p.y, p.z) };
        remote.group.position.set(p.x, p.y, p.z);
        const team = this.arena ? TEAMS[this.teamOf(p.id)] : null;
        remote.tag = nameTag(this.nameOf(p.id), team?.css);
        // Jamoa a'zolari kiyim rangidan ham ajraladi.
        if (team) {
          const tint = new THREE.Color(0xffffff).lerp(new THREE.Color(team.color), 0.7);
          remote.body.traverse((o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            o.material.color.multiply(tint);
            // Teksturasi sarg'ish, shuning uchun jamoa rangi sal yoritib ham qo'shiladi.
            o.material.emissive?.set(team.color).multiplyScalar(0.22);
          });
        }
        remote.group.add(remote.tag);
        this.game.scene.add(remote.group);
        this.remotes.set(p.id, remote);
      }
      remote.data = p;
    }
    for (const [id, remote] of this.remotes) {
      if (seen.has(id)) continue;
      this.game.scene.remove(remote.group);
      this.remotes.delete(id);
    }
  }

  update(dt) {
    const { player, weapons, vehicles } = this.game;
    const driven = new Set();
    const blend = 1 - Math.exp(-14 * dt);

    for (const r of this.remotes.values()) {
      const d = r.data;
      // Boshqa o'yinchining qo'lida u tanlagan qurol ko'rinadi.
      if (r.shown !== d.weapon && this.game.guns[d.weapon]) {
        const gun = this.game.guns[d.weapon].clone();
        gun.rotation.y = Math.PI;
        gun.position.copy(r.gun.position);
        r.group.remove(r.gun);
        r.group.add(gun);
        r.gun = gun;
        r.shown = d.weapon;
      }
      // r.at — o'yinchining haqiqiy joyi; model yotganda undan orqaroqqa suriladi.
      const p = r.at;
      const dx = d.x - p.x;
      const dz = d.z - p.z;
      const distance = Math.hypot(dx, dz);
      // Tirilish kabi katta sakrashlar silliqlanmaydi.
      if (distance > 12) p.set(d.x, d.y, d.z);
      else p.lerp(new THREE.Vector3(d.x, d.y, d.z), blend);
      const speed = distance > 12 ? 0 : distance * 14;

      r.fall = d.alive ? 0 : Math.min(r.fall + dt * 4, Math.PI / 2);
      const prone = d.alive && d.stance === PRONE && d.car === null;
      r.stance = d.alive ? d.stance : 0;
      r.group.rotation.set(prone ? Math.PI / 2 : -r.fall, d.yaw + Math.PI, prone ? 0 : d.lean * 0.25, 'YXZ');
      r.group.position.copy(p);
      if (prone) {
        // Boshi o'yinchi turgan joydan sal oldinda, oyoqlari orqada.
        r.group.position.x += Math.sin(d.yaw) * 1.2;
        r.group.position.z += Math.cos(d.yaw) * 1.2;
        r.group.position.y += 0.2;
      }
      r.tag.position.set(0, prone ? 1 : d.stance === 1 ? 1.75 : 2.25, prone ? -0.8 : 0);
      r.group.visible = d.car === null;
      if (d.car !== null && vehicles.list[d.car] !== vehicles.driving) {
        driven.add(d.car);
        vehicles.drive(d.car, p.x, p.z, d.heading, dt);
      }
      const moving = prone || r.stance === 1 ? 'Idle' : speed > 8 ? 'Run' : speed > 0.8 ? 'Walk' : 'Idle';
      if (r.group.visible && d.alive) animate(r, moving, dt);
    }
    vehicles.list.forEach((v, i) => (v.remote = driven.has(i)));

    this.sendTimer -= dt;
    if (this.sendTimer > 0 || !this.alive) return;
    this.sendTimer = SEND_EVERY;
    const car = vehicles.driving;
    this.send({
      t: 'state',
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      yaw: player.yaw,
      pitch: player.pitch,
      weapon: weapons.current.id,
      car: car ? vehicles.list.indexOf(car) : null,
      heading: car ? car.heading : 0,
      stance: player.stance,
      lean: Math.round(player.lean * 100) / 100,
    });
  }

  teamOf(id) {
    return this.scores.find((s) => s.id === id)?.team ?? 0;
  }

  isMate(id) {
    return this.arena && this.teamOf(id) === this.team;
  }

  // O'qimiz tegayotgan eng yaqin raqib.
  hitTest(origin, dir, maxDistance) {
    let best = null;
    const center = new THREE.Vector3();
    for (const [id, r] of this.remotes) {
      if (!r.data.alive || this.isMate(id)) continue;
      const p = r.at;
      const { yaw, stance, lean, car } = r.data;
      // [balandlik, radius, bosh, oldinga, yonga]
      const side = lean * LEAN_OFFSET;
      const spheres = car !== null
        ? [[1.5, 0.9, false, 0, 0]]
        : [
          [[1.66, 0.2, true, 0, side], [1.18, 0.42, false, 0, side * 0.5], [0.5, 0.34, false, 0, 0]],
          [[1.2, 0.2, true, 0.1, side], [0.8, 0.4, false, 0, side * 0.5], [0.3, 0.34, false, 0, 0]],
          [[0.35, 0.2, true, 0.45, 0], [0.3, 0.34, false, -0.15, 0], [0.25, 0.3, false, -0.8, 0]],
        ][stance] ?? [];
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      for (const [y, radius, head, front, right] of spheres) {
        center.set(p.x - sin * front + cos * right, p.y + y, p.z - cos * front - sin * right);
        const t = raySphere(origin, dir, center, radius);
        if (t !== null && t < maxDistance && (!best || t < best.distance)) best = { id, distance: t, head };
      }
    }
    return best;
  }

  // Server tirilish nuqtasini beradi, balandlikni mijoz hisoblaydi.
  floorPosition([x, z]) {
    return new THREE.Vector3(x, floorAt(x, z, heightAt(x, z) + 1, this.game.colliders), z);
  }

  scoreboard() {
    if (this.arena) {
      const rows = TEAMS.map((team, i) => {
        const members = this.scores.filter((s) => s.team === i)
          .map((s) => `   ${s.id === this.id ? '▶' : ' '} ${s.name}: ${s.kills} / ${s.deaths}`);
        return [`${team.name} jamoa${i === this.team ? ' (siz)' : ''}: ${this.teamScore?.[i] ?? 0}`, ...members].join('\n');
      });
      return `Arena — ${this.limit} gacha\n${rows.join('\n')}`;
    }
    const rows = this.scores.map((s) => `${s.id === this.id ? '▶' : ' '} ${s.name}: ${s.kills} / ${s.deaths}`);
    return `Bir-biriga qarshi — ${this.limit} gacha\nO'ldirdi / o'ldi\n${rows.join('\n')}`;
  }
}
