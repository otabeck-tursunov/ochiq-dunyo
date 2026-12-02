import { CAMPS, HALF } from './world.js';
import { STANCES } from './stance.js';
import { ARENA } from './arenaData.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.map = $('minimap').getContext('2d');
    this.reset();
  }

  reset() {
    this.hitTime = 0;
    this.damageTime = 0;
    this.messageTime = 0;
    $('message').textContent = '';
  }

  hit(head) {
    this.hitTime = 0.15;
    $('hitmarker').style.color = head ? '#ff4040' : '#fff';
  }

  hurt() {
    this.damageTime = 0.5;
  }

  message(text, seconds = 2.5) {
    $('message').textContent = text;
    this.messageTime = seconds;
  }

  showGame() {
    $('hud').classList.remove('hidden');
  }

  update(dt, { player, weapons, enemies, pickups, kills, vehicles, missions, scoreboard, mates, pickup, arena }) {
    this.hitTime -= dt;
    this.damageTime -= dt;
    this.messageTime -= dt;
    $('hitmarker').style.opacity = this.hitTime > 0 ? 1 : 0;
    $('damage').style.opacity = Math.max(0, this.damageTime);
    if (this.messageTime <= 0) $('message').textContent = '';

    $('health-bar').style.width = `${player.health}%`;
    $('health-bar').style.background = player.health > 35 ? '#3fbf5a' : '#d64545';
    $('health-text').textContent = Math.ceil(player.health);

    const slot = weapons.current;
    $('stance').textContent = STANCES[player.stance].name;
    const car = vehicles.driving;
    const reloading = weapons.reloading > 0 ? `${slot.def.name} — to'ldirilmoqda...` : slot.def.name;
    $('weapon-name').textContent = car ? 'Jip' : reloading;
    $('ammo-count').textContent = car ? `${Math.round(Math.abs(car.speed) * 3.6)} km/soat` : `${slot.ammo} / ${slot.reserve}`;
    const scoped = !car && weapons.scoped;
    $('scope').style.display = scoped ? 'block' : 'none';
    $('crosshair').style.display = car || scoped ? 'none' : '';
    const vehicle = vehicles.nearest(player.position) ? "F — jipga o'tirish" : '';
    $('prompt').textContent = car ? 'F — tushish' : pickup ? `F — ${pickup} olish` : vehicle;
    $('slots').textContent = weapons.slots
      .map((s, i) => `${i === weapons.index ? '▶' : ' '}${i + 1}. ${s ? s.def.name : '—'}`)
      .join('\n');

    const left = CAMPS.map((_, i) => enemies.aliveInCamp(i));
    const cleared = left.filter((n) => n === 0).length;
    $('objective').textContent = scoreboard ??
      `${missions.description}\n\n` +
      `Lagerlar: ${cleared} / ${CAMPS.length}\n` +
      `Yo'q qilindi: ${kills}\n` +
      CAMPS.map((c, i) => `${left[i] === 0 ? '✔' : '•'} ${c.name}: ${left[i]}`).join('\n');

    this.drawMap(player, enemies, pickups, left, vehicles, missions.targets, mates, arena);
  }

  // O'yinchi markazda, qaragan tomoni tepada.
  drawMap(player, enemies, pickups, left, vehicles, targets, mates = [], arena = false) {
    const ctx = this.map;
    const size = 180;
    const half = size / 2;
    const scale = half / 110;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#10261acc';
    ctx.fillRect(0, 0, size, size);

    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);
    const project = (x, z) => {
      const dx = (x - player.position.x) * scale;
      const dz = (z - player.position.z) * scale;
      return [dx * cos - dz * sin, dx * sin + dz * cos];
    };
    const dot = (x, z, r, color, clamp = false) => {
      let [px, py] = project(x, z);
      const d = Math.hypot(px, py);
      if (d > half - 8) {
        if (!clamp) return;
        px *= (half - 8) / d;
        py *= (half - 8) / d;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(half + px, half + py, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const [ix, iy] = project(0, 0);
    ctx.strokeStyle = '#4aa3d8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half + ix, half + iy, HALF * 0.9 * scale, 0, Math.PI * 2);
    ctx.stroke();

    if (arena) {
      // Arena devorlari.
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => project(ARENA.x + x * ARENA.half, ARENA.z + z * ARENA.half));
      ctx.strokeStyle = '#e8c468';
      ctx.beginPath();
      corners.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](half + x, half + y));
      ctx.closePath();
      ctx.stroke();
    } else CAMPS.forEach((c, i) => dot(c.x, c.z, 6, left[i] ? '#ffb020' : '#3fbf5a', true));
    for (const p of pickups) {
      if (p.mesh.visible) dot(p.mesh.position.x, p.mesh.position.z, 2.5, p.kind === 'health' ? '#7dff9a' : '#7dc8ff');
    }
    for (const e of enemies.list) {
      if (e.health > 0) dot(e.group.position.x, e.group.position.z, 3, '#ff4040');
    }

    for (const v of vehicles.list) {
      if (v !== vehicles.driving) dot(v.group.position.x, v.group.position.z, 3.5, '#c9a0ff');
    }
    for (const m of mates) dot(m.x, m.z, 4, '#38d8ff', true);
    // Missiya nishoni: sariq halqa, uzoqda bo'lsa xarita chetida.
    for (const t of targets) {
      dot(t.x, t.z, 5, '#ffee00', true);
      dot(t.x, t.z, 2, '#000', true);
    }

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(half, half - 7);
    ctx.lineTo(half - 5, half + 6);
    ctx.lineTo(half + 5, half + 6);
    ctx.fill();
  }
}
