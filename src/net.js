// Multiplayer mijozi: server bilan aloqa va boshqa o'yinchilarni ko'rsatish.
import * as THREE from 'three';
import { buildModel, animate, raySphere } from './enemies.js';
import { floorAt, heightAt } from './world.js';

const SEND_EVERY = 1 / 15;

function nameTag(text) {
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
  ctx.fillStyle = '#fff';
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
        if (message.t === 'full') reject(new Error('Xona to\'la'));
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
      this.host = m.host;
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
    else if (m.t === 'event') events.notice(m.text);
    else if (m.t === 'reset') events.reset();
    else if (m.t === 'scores') this.scores = m.list;
    else if (m.t === 'spawn') {
      this.alive = true;
      this.health = 100;
      events.spawn(m.spawn);
    } else if (m.t === 'shot') events.shot(m);
    else if (m.t === 'hurt') events.hurt();
    else if (m.t === 'eject') events.eject();
    else if (m.t === 'kill') {
      if (m.victim === this.id) this.alive = false;
      events.kill(m.killer, m.victim);
    } else if (m.t === 'over') events.over(m.winner);
  }

  snapshot(rows) {
    const seen = new Set();
    for (const [id, x, y, z, yaw, pitch, weapon, car, heading, hp, alive] of rows) {
      const p = { id, x, y, z, yaw, pitch, weapon, car: car < 0 ? null : car, heading, hp, alive: alive === 1 };
      if (p.id === this.id) {
        this.health = p.hp;
        continue;
      }
      seen.add(p.id);
      let remote = this.remotes.get(p.id);
      if (!remote) {
        remote = { ...buildModel(this.game.assets, this.game.gun), data: p, fall: 0 };
        remote.group.position.set(p.x, p.y, p.z);
        remote.group.add(nameTag(this.nameOf(p.id)));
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
      const p = r.group.position;
      const dx = d.x - p.x;
      const dz = d.z - p.z;
      const distance = Math.hypot(dx, dz);
      // Tirilish kabi katta sakrashlar silliqlanmaydi.
      if (distance > 12) p.set(d.x, d.y, d.z);
      else p.lerp(new THREE.Vector3(d.x, d.y, d.z), blend);
      const speed = distance > 12 ? 0 : distance * 14;

      r.fall = d.alive ? 0 : Math.min(r.fall + dt * 4, Math.PI / 2);
      r.group.rotation.set(-r.fall, d.yaw + Math.PI, 0, 'YXZ');
      r.group.visible = d.car === null;
      if (d.car !== null && vehicles.list[d.car] !== vehicles.driving) {
        driven.add(d.car);
        vehicles.drive(d.car, p.x, p.z, d.heading, dt);
      }
      if (r.group.visible && d.alive) animate(r, speed > 8 ? 'Run' : speed > 0.8 ? 'Walk' : 'Idle', dt);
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
      weapon: weapons.index,
      car: car ? vehicles.list.indexOf(car) : null,
      heading: car ? car.heading : 0,
    });
  }

  // O'qimiz tegayotgan eng yaqin raqib.
  hitTest(origin, dir, maxDistance) {
    let best = null;
    const center = new THREE.Vector3();
    for (const [id, r] of this.remotes) {
      if (!r.data.alive) continue;
      const p = r.group.position;
      const spheres = r.data.car === null
        ? [[1.66, 0.2, true], [1.18, 0.42, false], [0.5, 0.34, false]]
        : [[1.5, 0.9, false]];
      for (const [y, radius, head] of spheres) {
        const t = raySphere(origin, dir, center.set(p.x, p.y + y, p.z), radius);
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
    const rows = this.scores.map((s) => `${s.id === this.id ? '▶' : ' '} ${s.name}: ${s.kills} / ${s.deaths}`);
    return `Bir-biriga qarshi — ${this.limit} gacha\nO'ldirdi / o'ldi\n${rows.join('\n')}`;
  }
}
