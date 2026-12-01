import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createWorld, raycastWorld, heightAt, CAMPS } from './world.js';
import { Player } from './player.js';
import { Weapons, buildGuns } from './weapons.js';
import { loadAssets, withShadows } from './assets.js';
import { Enemies } from './enemies.js';
import { UI } from './ui.js';
import { initAudio, gunshot, beep } from './audio.js';
import { Vehicles } from './vehicle.js';
import { Missions } from './missions.js';
import { Net } from './net.js';
import { STANCES, STAND, CROUCH, PRONE, aimPoint } from './stance.js';
import { quality, choice, level, saveChoice, simplify, createAutoScaler } from './quality.js';

const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality.shadows > 0;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, quality.viewDistance);
scene.add(camera);

const playButton = document.getElementById('play');
const assets = await loadAssets((part) => {
  playButton.textContent = `YUKLANMOQDA ${Math.round(part * 100)}%`;
}).catch((error) => {
  playButton.textContent = 'YUKLAB BO\'LMADI';
  throw error;
});
// Model materiallari ulardan nusxa olinishidan oldin soddalashtiriladi.
for (const model of Object.values(assets.models)) simplify(model);
simplify(assets.soldier.scene);
const guns = buildGuns(assets);
guns.forEach(simplify);
const world = createWorld(scene, assets);
const player = new Player(camera, world.colliders);
const weapons = new Weapons(camera, guns);
const enemies = new Enemies(scene, world.colliders, assets, guns[0]);
const ui = new UI();
const vehicles = new Vehicles(scene, world.colliders);
const missions = new Missions(scene, {
  team: () => (net?.coop ? team() : [{ position: player.position, driving: vehicles.driving !== null }]),
  vehicles,
  enemies,
  message(text) {
    ui.message(text, 3);
    if (net?.coop && net.host) net.send({ t: 'event', text });
  },
  sound: () => beep(660, 0.1, 0.3),
});
simplify(scene);

const qualitySelect = document.getElementById('quality');
const names = { low: 'Past', medium: "O'rta", high: 'Yuqori' };
qualitySelect.options[0].textContent = choice === 'auto' ? `Avto (${names[level]})` : 'Avto';
qualitySelect.value = choice;
qualitySelect.addEventListener('change', () => saveChoice(qualitySelect.value));
const autoScale = createAutoScaler(renderer);

let state = 'menu'; // menu | playing | paused | dead | over
let kills = 0;
let tracers = [];
let pickups = [];
let clearedCamps = new Set();
let lookIdle = 0; // sichqoncha qimirlamagan vaqt
let net = null; // multiplayerda server bilan aloqa
let worldTimer = 0; // co-op: holatni yuborish vaqti
let worldCount = 0;
let victorySent = false;
let lastFrame = performance.now();

// Dori qutisi (qizil xochli) yoki o'q-dori sandig'i
function pickupModel(kind) {
  if (kind === 'ammo') {
    if (quality.simpleProps) {
      const box = new THREE.Group();
      box.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.4), new THREE.MeshLambertMaterial({ color: 0x4d5a2c })));
      return box;
    }
    const crate = withShadows(assets.models.crate.clone());
    crate.scale.setScalar(0.6);
    return crate;
  }
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc41c1c, roughness: 0.5, emissive: 0x3a0000 });
  group.add(new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.4, 0.42, 3, 0.06), white));
  for (const z of [-0.215, 0.215]) {
    for (const [w, h] of [[0.26, 0.08], [0.08, 0.26]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.01), red);
      bar.position.z = z;
      group.add(bar);
    }
  }
  return simplify(withShadows(group));
}

// Dori va o'q qutilari
function createPickups() {
  for (const p of pickups) scene.remove(p.mesh);
  pickups = [];
  const spots = CAMPS.flatMap((c) => [
    { kind: 'health', x: c.x - 3, z: c.z - 3 },
    { kind: 'ammo', x: c.x + 3, z: c.z + 3 },
  ]);
  spots.push({ kind: 'ammo', x: 6, z: -6 }, { kind: 'health', x: -6, z: -6 });
  for (const s of spots) {
    const mesh = pickupModel(s.kind);
    mesh.position.set(s.x, heightAt(s.x, s.z) + 0.55, s.z);
    scene.add(mesh);
    pickups.push({ kind: s.kind, mesh, respawn: 0 });
  }
}

function updatePickups(dt) {
  for (const p of pickups) {
    // Uzoqdagi qutilar chizilmaydi (yig'ilganlari ham).
    p.mesh.children.forEach((c) => (c.visible = p.mesh.position.distanceTo(player.position) < 70));
    if (!p.mesh.visible) {
      p.respawn -= dt;
      if (p.respawn <= 0) p.mesh.visible = true;
      continue;
    }
    p.mesh.rotation.y += dt * 2;
    const near = Math.hypot(p.mesh.position.x - player.position.x, p.mesh.position.z - player.position.z) < 1.4;
    if (!near || (p.kind === 'health' && player.health >= 100)) continue;
    if (p.kind === 'health') {
      net?.send({ t: 'heal' });
      player.health = Math.min(100, player.health + 40);
      ui.message('+40 sog\'liq', 1.2);
    } else {
      weapons.addAmmo();
      ui.message('O\'q-dori olindi', 1.2);
    }
    beep(880, 0.08, 0.12);
    p.mesh.visible = false;
    p.respawn = 30;
  }
}

function addTracer(from, to, color) {
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([from, to]),
    new THREE.LineBasicMaterial({ color }),
  );
  scene.add(line);
  tracers.push({ line, life: 0.06 });
}

function updateTracers(dt) {
  tracers = tracers.filter((t) => {
    t.life -= dt;
    if (t.life > 0) return true;
    scene.remove(t.line);
    t.line.geometry.dispose();
    t.line.material.dispose();
    return false;
  });
}

function playerShoot(def) {
  const origin = camera.position.clone();
  const forward = camera.getWorldDirection(new THREE.Vector3());
  const muzzle = weapons.flash.getWorldPosition(new THREE.Vector3());
  const spread = def.spread * (weapons.aiming ? 0.35 : 1) * STANCES[player.stance].spread;
  gunshot(0.28, def.pellets > 1 ? 0.35 : 0.16, def.pellets > 1 ? 1400 : 2600);
  const pvp = net && !net.coop;
  if (!net) enemies.alertNear(player.position, 45);
  else if (net.coop && net.host) enemies.alertNear(player.position, 45);
  const targets = new Map(); // raqib -> nechta o'q tegdi
  const wounds = new Map(); // co-op: dushman -> jami zarar
  const ends = [];

  for (let i = 0; i < def.pellets; i++) {
    const dir = forward.clone();
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    let distance = raycastWorld(origin, dir, def.range, world.colliders);
    const hit = pvp ? net.hitTest(origin, dir, distance) : enemies.hitTest(origin, dir, distance);
    if (hit && pvp) {
      distance = hit.distance;
      const count = targets.get(hit.id) ?? { body: 0, head: 0 };
      count[hit.head ? 'head' : 'body']++;
      targets.set(hit.id, count);
      ui.hit(hit.head);
      beep(hit.head ? 1500 : 1000, 0.05, 0.05);
    } else if (hit) {
      distance = hit.distance;
      const damage = def.damage * (hit.head ? 2.5 : 1);
      if (net) wounds.set(hit.enemy, (wounds.get(hit.enemy) ?? 0) + damage);
      else if (enemies.damage(hit.enemy, damage)) onKill(hit.enemy);
      ui.hit(hit.head);
      beep(hit.head ? 1500 : 1000, 0.05, 0.05);
    }
    const point = origin.clone().addScaledVector(dir, distance);
    ends.push(point.toArray());
    addTracer(muzzle, point, 0xffe9a0);
  }

  if (!net) return;
  const weapon = weapons.index;
  net.send({ t: 'shot', from: muzzle.toArray(), to: ends });
  for (const [target, count] of targets) net.send({ t: 'hit', target, weapon, ...count });
  for (const [enemy, damage] of wounds) woundEnemy(enemy, damage);
}

// Co-op: dushman sog'lig'ini faqat host o'zgartiradi.
function woundEnemy(enemy, damage) {
  if (net.host) enemies.damage(enemy, damage);
  else net.send({ t: 'enemyHit', i: enemies.list.indexOf(enemy), damage });
}

function onKill(enemy) {
  kills++;
  checkCamp(enemy.campIndex);
}

function checkCamp(index) {
  if (enemies.aliveInCamp(index) === 0 && !clearedCamps.has(index)) {
    clearedCamps.add(index);
    CAMPS[index].flag.material.color.set(0x2fbf5a);
    ui.message(`${CAMPS[index].name} lageri tozalandi!`, 3);
    beep(660, 0.1, 0.4);
    weapons.addAmmo();
  }
}

function enemyShot(from, to, hit, damage) {
  addTracer(from, to, 0xff7040);
  const distance = from.distanceTo(player.position);
  gunshot(Math.max(0.02, 0.18 - distance / 350), 0.14, 1200);
  if (hit) {
    // Mashina o'qlarning bir qismini to'sadi.
    player.damage(damage * (vehicles.driving ? 0.4 : 1));
    ui.hurt();
  }
}

function restart() {
  player.reset();
  weapons.reset();
  enemies.reset();
  vehicles.reset();
  missions.reset();
  ui.reset();
  createPickups();
  kills = 0;
  victorySent = false;
  clearedCamps = new Set();
  for (const c of CAMPS) c.flag.material.color.set(0xd62828);
}

// Halok bo'lgandan keyin: missiya va yo'q qilingan dushmanlar saqlanadi.
function respawn() {
  player.reset();
  weapons.reset();
  vehicles.reset();
  enemies.calm();
  ui.reset();
}

function toggleVehicle() {
  if (vehicles.driving) {
    if (!vehicles.exit(player)) ui.message('Avval sekinlang', 1.2);
    else weapons.holder.visible = true;
  } else if (vehicles.enter(player)) {
    player.stance = STAND;
    player.lean = 0;
    weapons.holder.visible = false;
    weapons.trigger = false;
    weapons.aiming = false;
    camera.fov = 75;
    camera.updateProjectionMatrix();
  }
}

// Tez ketayotgan jip dushmanlarni urib yiqitadi.
function runOver() {
  const car = vehicles.driving;
  if (!car || Math.abs(car.speed) < 6) return;
  if (net && !net.coop) {
    for (const [target, remote] of net.remotes) {
      if (!remote.data.alive || remote.data.car !== null || remote.at.distanceTo(car.group.position) > 2.4) continue;
      net.send({ t: 'hit', target, car: true });
    }
    return;
  }
  for (const enemy of enemies.list) {
    if (enemy.health <= 0 || enemy.group.position.distanceTo(car.group.position) > 2.4) continue;
    if (net) woundEnemy(enemy, enemy.boss ? 120 : 200);
    else if (enemies.damage(enemy, enemy.boss ? 120 : 200)) onKill(enemy);
    car.speed *= enemy.boss ? -0.4 : 0.85;
    beep(120, 0.15, 0.2);
  }
}

function releaseInput() {
  player.keys.clear();
  weapons.trigger = false;
  weapons.aiming = false;
}

function lockPointer() {
  // Brauzer ketma-ket so'rovni rad etishi mumkin; keyingi bosishda qayta uriniladi.
  renderer.domElement.requestPointerLock()?.catch(() => {});
}

function play() {
  initAudio();
  if (!net && (state === 'over' || state === 'dead')) {
    if (state === 'over') restart();
    else respawn();
    weapons.holder.visible = true;
  }
  if (state !== 'paused' && !net) ui.message('Sariq ustun va halqa — missiya nishoni', 4);
  document.getElementById('online').classList.add('hidden');
  state = 'playing';
  ui.showGame();
  lockPointer();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  releaseInput();
  ui.showMenu('Pauza', 'DAVOM ETISH');
}

function end(text) {
  state = 'over';
  releaseInput();
  document.exitPointerLock();
  ui.showMenu(`${text} Yo'q qilingan dushmanlar: ${kills}`, 'QAYTADAN');
}

function die() {
  state = 'dead';
  releaseInput();
  document.exitPointerLock();
  ui.showMenu("Siz halok bo'ldingiz. Missiya saqlanib qoldi.", 'DAVOM ETISH');
}

// Serverdan keladigan hodisalar.
const netEvents = {
  spawn(spawn) {
    vehicles.release();
    player.reset();
    player.position.copy(net.floorPosition(spawn));
    player.syncCamera();
    weapons.reset();
    weapons.holder.visible = true;
    ui.reset();
  },
  shot({ weapon, from, to }) {
    const start = new THREE.Vector3(...from);
    if (net.coop && net.host) enemies.alertNear(start, 45);
    for (const end of to) addTracer(start, new THREE.Vector3(...end), 0xff7040);
    gunshot(Math.max(0.02, 0.22 - start.distanceTo(player.position) / 400), weapon === 1 ? 0.3 : 0.15, 1300);
  },
  hurt: () => ui.hurt(),
  // Brauzer oynasi orqada qolsa animatsiya to'xtaydi — hostda dunyo server tiki bilan yuradi.
  tick() {
    const idle = performance.now() - lastFrame;
    if (net?.coop && net.host && idle > 300) coopStep(1 / 15);
  },
  world(w) {
    if (net.host) return;
    missions.apply(w.m);
    enemies.apply(w.e);
  },
  enemyShot: ({ from, to }) => drawEnemyShot(new THREE.Vector3(...from), new THREE.Vector3(...to)),
  enemyHit({ i, damage }) {
    const enemy = enemies.list[i];
    if (net.host && enemy) enemies.damage(enemy, damage);
  },
  notice(text) {
    ui.message(text, 3);
    beep(660, 0.1, 0.3);
  },
  reset() {
    releaseInput();
    restart();
  },
  eject() {
    vehicles.release();
    weapons.holder.visible = true;
    ui.message('Bu jip band', 1.5);
  },
  kill(killer, victim) {
    if (victim === net.id) {
      releaseInput();
      vehicles.release();
      weapons.holder.visible = false;
      const who = killer ? net.nameOf(killer) : 'Dushman';
      ui.message(`${who} sizni yo'q qildi. Tirilmoqdasiz...`, 4);
    } else if (killer === net.id) {
      ui.message(`Siz ${net.nameOf(victim)}ni yo'q qildingiz!`, 2);
      beep(660, 0.1, 0.3);
    }
  },
  over: (winner) => ui.message(!winner ? "G'ALABA! Barcha missiyalar bajarildi. Yangi o'yin boshlanmoqda..." : winner === net.id ? "G'ALABA! Yangi o'yin boshlanmoqda..." : `${net.nameOf(winner)} g'olib bo'ldi!`, 7),
  disconnected() {
    state = 'offline';
    releaseInput();
    document.exitPointerLock();
    ui.showMenu('Server bilan aloqa uzildi. Sahifani yangilang.', 'YANGILASH');
    playButton.onclick = () => location.reload();
  },
};

const joinButton = document.getElementById('join');
const nameInput = document.getElementById('name');
const roomInput = document.getElementById('room');
// Taklif havolasi: ?room=KOD
roomInput.value = new URLSearchParams(location.search).get('room') ?? '';

document.getElementById('online').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (net || joinButton.disabled) return;
  initAudio();
  joinButton.disabled = true;
  // Yakka o'yinda boshlangan holat tozalanadi.
  restart();
  const mode = document.getElementById('mode').value;
  net = new Net({ scene, assets, gun: guns[0], player, weapons, vehicles, colliders: world.colliders, events: netEvents });
  try {
    await net.connect(nameInput.value, roomInput.value, mode);
  } catch (error) {
    net = null;
    joinButton.disabled = false;
    document.getElementById('menu-text').textContent = error.message;
    return;
  }
  if (!net.coop) {
    for (const enemy of enemies.list) enemy.group.visible = false;
    for (const beam of missions.beams) beam.visible = false;
    for (const camp of CAMPS) camp.flag.material.color.set(0x2f6fd6);
  }
  state = 'paused';
  const modeName = net.coop ? 'Birgalikda' : 'Bir-biriga qarshi';
  ui.showMenu(`Ulandingiz! Xona rejimi: ${modeName}. Boshlash uchun bosing.`, 'KIRISH');
  document.getElementById('online').classList.add('hidden');
});

playButton.textContent = "O'YNASH";
joinButton.disabled = false;
playButton.disabled = false;
playButton.addEventListener('click', play);
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pause();
});
addEventListener('blur', pause);

addEventListener('keydown', (e) => {
  if (state !== 'playing') return;
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Escape') return pause();
  if (net && !net.alive) return;
  player.keys.add(e.code);
  if (e.code === 'KeyF' && !e.repeat) toggleVehicle();
  if (vehicles.driving) return;
  if (e.code === 'KeyC' && !e.repeat) player.setStance(CROUCH);
  if (e.code === 'KeyZ' && !e.repeat) player.setStance(PRONE);
  if (e.code === 'KeyR' && weapons.reload()) beep(300, 0.06, 0.15);
  if (e.code.startsWith('Digit')) weapons.switchTo(Number(e.code.slice(5)) - 1);
});
addEventListener('keyup', (e) => player.keys.delete(e.code));

addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  if (!document.pointerLockElement) lockPointer();
  if (vehicles.driving || (net && !net.alive)) return;
  if (e.button === 0) weapons.trigger = true;
  if (e.button === 2) weapons.aiming = true;
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) weapons.trigger = false;
  if (e.button === 2) weapons.aiming = false;
});
addEventListener('mousemove', (e) => {
  if (state === 'playing' && document.pointerLockElement) {
    lookIdle = 0;
    player.look(e.movementX, e.movementY, weapons.aiming ? 0.0009 : 0.0022);
  }
});
addEventListener('wheel', (e) => {
  if (state !== 'playing' || vehicles.driving) return;
  const n = weapons.slots.length;
  weapons.switchTo((weapons.index + Math.sign(e.deltaY) + n) % n);
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Bir-biriga qarshi rejimda dushman va missiyalar yo'q.
const NO_ENEMIES = { list: [], aliveInCamp: () => 0 };
const NO_MISSIONS = { targets: [] };

// Co-op jamoasi: tirik o'yinchilar (o'zimiz va sheriklar).
function team() {
  const list = [];
  if (net.alive) {
    list.push({ id: net.id, position: player.position, moving: player.moving, driving: vehicles.driving !== null, aim: player.aim });
  }
  for (const [id, r] of net.remotes) {
    const d = r.data;
    if (!d.alive) continue;
    const position = new THREE.Vector3(d.x, d.y, d.z);
    const moving = Math.hypot(d.x - r.at.x, d.z - r.at.z) > 0.06;
    list.push({ id, position, moving, driving: d.car !== null, aim: aimPoint(d.stance, d.lean, d.yaw) });
  }
  return list;
}

function drawEnemyShot(from, to) {
  addTracer(from, to, 0xff7040);
  gunshot(Math.max(0.02, 0.18 - from.distanceTo(player.position) / 350), 0.14, 1200);
}

// Co-op dunyosi: host hisoblaydi va tarqatadi, sheriklar ergashadi.
function coopStep(dt) {
  if (net.host) {
    enemies.update(dt, team(), (from, to, hit, damage, target) => {
      drawEnemyShot(from, to);
      net.send({ t: 'enemyShot', from: from.toArray(), to: to.toArray(), target: target.id, damage: hit ? damage : 0 });
    }, player.position);
    missions.update(dt);
    worldTimer -= dt;
    if (worldTimer <= 0) {
      worldTimer = 0.1;
      // Har 2 soniyada to'liq holat (yangi qo'shilganlar uchun), oraliqda faqat o'zgarishlar.
      const full = worldCount++ % 20 === 0;
      const viewers = team().map((p) => p.position);
      net.send({ t: 'world', w: { m: missions.snapshot(), e: enemies.snapshot(full, viewers) } });
    }
    if (missions.done && !victorySent) {
      victorySent = true;
      net.send({ t: 'victory' });
    }
  } else {
    enemies.follow(dt, player.position);
    missions.updateBeams();
  }
  CAMPS.forEach((_, i) => checkCamp(i));
}

function netStep(dt) {
  player.health = net.health;
  updatePickups(dt);
  updateTracers(dt);
  net.update(dt);
  const base = { player, weapons, pickups, vehicles };
  if (!net.coop) {
    ui.update(dt, { ...base, kills: 0, enemies: NO_ENEMIES, missions: NO_MISSIONS, scoreboard: net.scoreboard() });
    return;
  }
  coopStep(dt);
  const names = net.scores.map((s) => s.name).join(', ');
  ui.update(dt, {
    ...base,
    enemies,
    kills: enemies.list.filter((e) => e.health <= 0).length,
    missions: { description: `${missions.description}\nJamoa: ${names}`, targets: missions.targets },
    mates: [...net.remotes.values()].filter((r) => r.data.alive).map((r) => r.at),
  });
}

function step(dt) {
  if (net && !net.alive) {
    netStep(dt);
    return;
  }
  if (vehicles.driving) {
    vehicles.update(dt, player);
    runOver();
    // Sichqoncha tinch tursa kamera mashina ortiga qaytadi.
    lookIdle += dt;
    if (lookIdle > 1.2) {
      const diff = vehicles.driving.heading - player.yaw;
      player.yaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-4 * dt));
    }
    vehicles.chaseCamera(camera, player);
  } else {
    player.update(dt, weapons.aiming);
    const shot = weapons.update(dt, player);
    if (shot) {
      player.syncCamera();
      camera.updateMatrixWorld();
      playerShoot(shot);
      // Tepish o'q uchgandan keyin: o'q aynan nishonga boradi.
      player.pitch += shot.recoil * STANCES[player.stance].spread;
    }
  }
  if (net) {
    netStep(dt);
    return;
  }
  enemies.update(dt, player, enemyShot);
  updatePickups(dt);
  updateTracers(dt);
  missions.update(dt);
  ui.update(dt, { player, weapons, enemies, pickups, kills, vehicles, missions });
  if (player.health <= 0) die();
  else if (missions.done) end("G'ALABA! Barcha missiyalar bajarildi.");
}

createPickups();

const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop((time) => {
  timer.update(time);
  lastFrame = performance.now();
  const dt = Math.min(timer.getDelta(), 0.05);
  if (state === 'playing') step(dt);
  // Pauzada ham boshqalar harakatlanaveradi.
  else if (net && state === 'paused') netStep(dt);
  world.update(timer.getElapsed(), player.position);
  renderer.render(scene, camera);
  autoScale();
});

// Faqat ishlab chiqish rejimida: sinov uchun ichki holatga kirish.
if (import.meta.env.DEV) {
  window.__game = { get net() { return net; }, renderer, scene, world, player, weapons, enemies, vehicles, missions, camera, step, get state() { return state; }, get kills() { return kills; } };
}
