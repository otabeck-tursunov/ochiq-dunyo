import * as THREE from 'three';
import { createWorld, raycastWorld, heightAt, CAMPS } from './world.js';
import { Player } from './player.js';
import { Weapons } from './weapons.js';
import { buildGuns, bakeGun } from './gunModels.js';
import { Loot, itemName } from './loot.js';
import { WEAPONS, AMMO } from './weaponData.js';
import { TEAMS } from './arenaData.js';
import { loadAssets } from './assets.js';
import { Enemies } from './enemies.js';
import { UI } from './ui.js';
import { initAudio, gunshot, beep } from './audio.js';
import { Vehicles } from './vehicle.js';
import { Missions } from './missions.js';
import { Net } from './net.js';
import { createMenu } from './menu.js';
import { settings } from './settings.js';
import { isTouch } from './device.js';
import { createTouchControls } from './touch.js';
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

// Menyu darhol ko'rinadi; resurslar yuklanguncha tugmalar yopiq turadi.
const menu = createMenu({
  solo: () => play(),
  join: (options) => joinOnline(options),
  invite: () => inviteLink(),
});
const assets = await loadAssets((part) => menu.progress(part)).catch((error) => {
  menu.failed();
  throw error;
});
// Model materiallari ulardan nusxa olinishidan oldin soddalashtiriladi.
for (const model of Object.values(assets.models)) simplify(model);
simplify(assets.soldier.scene);
const guns = buildGuns(assets);
guns.forEach(simplify);
// Boshqalar va dushmanlar qo'lidagi yengil (birlashtirilgan) nusxalar.
const heldGuns = guns.map(bakeGun);
const world = createWorld(scene, assets);
const player = new Player(camera, world.colliders);
const weapons = new Weapons(camera, guns);
const enemies = new Enemies(scene, world.colliders, assets, heldGuns[0]);
const ui = new UI();
const vehicles = new Vehicles(scene, world.colliders);
const missions = new Missions(scene, {
  team: () => (net?.coop ? team() : [{ position: player.position, driving: vehicles.driving !== null }]),
  vehicles,
  enemies,
  // Missiya xabari va mukofoti: hamma o'yinchida bir vaqtda.
  announce(text, reward) {
    ui.message(text, 5.5);
    if (reward) applyReward(reward);
    if (net?.coop && net.host) net.send({ t: 'event', text, reward });
  },
  sound: () => beep(660, 0.1, 0.3),
  hasPrimary: () => Boolean(weapons.slots[0] || weapons.slots[1]),
});
simplify(scene);

const autoScale = createAutoScaler(renderer);

let state = 'menu'; // menu | playing | paused | dead | over
let started = false; // o'yinga kamida bir marta kirilganmi
let roomCode = '';
weapons.holder.visible = false; // menyuda qurol ko'rinmaydi
let kills = 0;
let tracers = [];
const loot = new Loot(scene, guns);
let clearedCamps = new Set();
let lookIdle = 0; // sichqoncha qimirlamagan vaqt
let net = null; // multiplayerda server bilan aloqa
let worldTimer = 0; // co-op: holatni yuborish vaqti
let worldCount = 0;
let victorySent = false;
let lastFrame = performance.now();

// Missiya mukofoti: sog'liq, o'q-dori va/yoki yangi qurol.
function applyReward({ heal, ammo, weapon }) {
  if (heal) {
    if (net) net.send({ t: 'heal' });
    player.health = 100;
  }
  if (ammo) weapons.addAmmo();
  if (weapon !== undefined) {
    const old = weapons.give(weapon, WEAPONS[weapon].mag);
    if (old) dropWeapon(old);
  }
  beep(880, 0.08, 0.2);
}

// Ustidan yurilganda dori va o'q-dori o'zi olinadi.
function touchLoot(item) {
  if (item.kind === 'medkit' && player.health >= 100) return;
  if (net) {
    if (item.asked > performance.now()) return;
    item.asked = performance.now() + 1000;
    net.send({ t: 'take', i: item.i });
    return;
  }
  grant(item);
  loot.consume(item);
}

function grant(item) {
  if (item.kind === 'weapon') {
    const old = weapons.give(item.id, item.amount);
    if (old) dropWeapon(old);
    ui.message(`${itemName(item)} olindi`, 1.2);
  } else if (item.kind === 'ammo') {
    weapons.addAmmo(item.id, item.amount);
    ui.message(`${AMMO[item.id].name} +${item.amount}`, 1.2);
  } else {
    net?.send({ t: 'heal' });
    player.health = Math.min(100, player.health + 40);
    ui.message('+40 sog\'liq', 1.2);
  }
  beep(880, 0.08, 0.12);
}

// Tashlangan qurol oyoq ostiga tushadi.
function dropWeapon({ id, ammo }) {
  const position = player.position;
  if (net) net.send({ t: 'drop', item: { id, amount: ammo, x: position.x, y: position.y, z: position.z } });
  else loot.drop({ kind: 'weapon', id, amount: ammo }, position);
}

function takeWeapon() {
  const item = loot.nearestWeapon(player.position);
  if (!item || vehicles.driving) return false;
  if (net) net.send({ t: 'take', i: item.i });
  else {
    loot.remove(item.i);
    grant(item);
  }
  return true;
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
  gunshot(def.type === 'smg' || def.type === 'pistol' ? 0.2 : 0.3, def.pellets > 1 ? 0.35 : def.type === 'sniper' ? 0.3 : 0.15, def.pellets > 1 ? 1400 : 2600);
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
  const weapon = weapons.current.id;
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
  if (!CAMPS[index]) return;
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
  player.inArena = false;
  player.reset();
  weapons.reset();
  enemies.reset();
  vehicles.reset();
  missions.reset();
  ui.reset();
  loot.reset(Math.floor(Math.random() * 1e9));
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
  missions.restartTransient();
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
  if (isTouch) return;
  // Brauzer ketma-ket so'rovni rad etishi mumkin; keyingi bosishda qayta uriniladi.
  renderer.domElement.requestPointerLock()?.catch(() => {});
}

function play() {
  initAudio();
  if (!net && (state === 'over' || state === 'dead')) {
    if (state === 'over') restart();
    else respawn();
  }
  if (!started && !net) restart();
  if (state !== 'paused' && !net) ui.message(missions.briefing(), 7);
  started = true;
  weapons.holder.visible = !vehicles.driving;
  state = 'playing';
  menu.hide();
  ui.showGame();
  player.syncCamera();
  lockPointer();
  // Telefonda to'liq ekran va yotiq holat (qo'llab-quvvatlansa).
  if (isTouch && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.()
      .then(() => screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  }
}

const modeLabel = () => (net.coop ? 'Birgalikda' : net.arena ? 'Arena' : 'Hamma hammaga');
const roomLines = () => [`Rejim: ${modeLabel()}`, `Xona kodi: ${roomCode}`, ...(net.arena ? [`Jamoangiz: ${TEAMS[net.team].name}`] : [])];

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  releaseInput();
  menu.showPause({ title: 'PAUZA', lines: net ? roomLines() : [], label: 'DAVOM ETISH', run: play, invite: Boolean(net) });
}

function end(text) {
  state = 'over';
  releaseInput();
  document.exitPointerLock();
  menu.showPause({
    title: "G'ALABA",
    lines: [text.replace(/^G'ALABA!\s*/, ''), `Yo'q qilingan dushmanlar: ${kills}`],
    label: "QAYTADAN O'YNASH",
    run: play,
  });
}

function die() {
  state = 'dead';
  releaseInput();
  document.exitPointerLock();
  menu.showPause({ title: "HALOK BO'LDINGIZ", lines: ['Missiya saqlanib qoldi.'], label: 'TIRILISH', run: play });
}

// Do'stlarga yuboriladigan havola: kirganda xona va rejim oldindan tanlangan bo'ladi.
function inviteLink() {
  if (!net) return location.href;
  const mode = net.coop ? 'coop' : net.arena ? 'arena' : 'pvp';
  return `${location.origin}${location.pathname}?room=${encodeURIComponent(roomCode)}&mode=${mode}`;
}

// Serverdan keladigan hodisalar.
const netEvents = {
  loot({ seed, taken, drops }) {
    loot.reset(seed, net.arena);
    for (const i of taken) loot.setTaken(i, true);
    for (const item of drops) loot.add(item);
  },
  taken(i, mine) {
    const item = loot.items.get(i);
    if (!item) return;
    if (mine) grant(item);
    // Tashlangan narsa butunlay yo'qoladi, joyidagi keyin qaytadi.
    if (i >= 1000) loot.remove(i);
    else loot.setTaken(i, true);
  },
  returned: (i) => loot.setTaken(i, false),
  dropped: (item) => loot.add(item),
  spawn(spawn) {
    vehicles.release();
    player.reset();
    player.position.copy(net.floorPosition(spawn));
    // Arenada maydon markaziga qarab tiriladi.
    if (net.arena) player.yaw = net.team === 0 ? Math.PI : 0;
    player.syncCamera();
    weapons.reset();
    weapons.holder.visible = true;
    ui.reset();
  },
  shot({ weapon, from, to }) {
    const start = new THREE.Vector3(...from);
    if (net.coop && net.host) enemies.alertNear(start, 45);
    for (const end of to) addTracer(start, new THREE.Vector3(...end), 0xff7040);
    gunshot(Math.max(0.02, 0.22 - start.distanceTo(player.position) / 400), WEAPONS[weapon]?.pellets > 1 ? 0.3 : 0.15, 1300);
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
  notice(text, reward) {
    ui.message(text, 5.5);
    beep(660, 0.1, 0.3);
    if (reward) applyReward(reward);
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
  over: (winner, team) => ui.message(team != null ? `${TEAMS[team].name} jamoa g'alaba qozondi!${team === net.team ? ' Bu sizning jamoangiz!' : ''}` : !winner ? "G'ALABA! Barcha missiyalar bajarildi. Yangi o'yin boshlanmoqda..." : winner === net.id ? "G'ALABA! Yangi o'yin boshlanmoqda..." : `${net.nameOf(winner)} g'olib bo'ldi!`, 7),
  disconnected() {
    state = 'offline';
    releaseInput();
    document.exitPointerLock();
    menu.showPause({
      title: 'ALOQA UZILDI',
      lines: ['Server bilan aloqa uzildi.', "O'yinga qaytish uchun sahifani yangilang."],
      label: 'SAHIFANI YANGILASH',
      run: () => location.reload(),
    });
  },
};

// Havola orqali kelinsa: ?room=KOD&mode=arena
const params = new URLSearchParams(location.search);

// Ochiq xonalar: kod yozilmasa rejim nomli umumiy xonaga qo'shiladi (to'lsa keyingisiga).
const PUBLIC_ROOMS = { coop: 'COOP', pvp: 'JANG', arena: 'ARENA' };

async function joinOnline({ name, room, mode }) {
  if (net) return null;
  initAudio();
  // Yakka o'yinda boshlangan holat tozalanadi.
  restart();
  net = new Net({ scene, assets, guns: heldGuns, player, weapons, vehicles, colliders: world.colliders, events: netEvents });
  const base = PUBLIC_ROOMS[mode];
  const codes = room ? [room] : [base, `${base}2`, `${base}3`, `${base}4`];
  let failure = null;
  for (const code of codes) {
    try {
      await net.connect(name, code, mode);
      roomCode = code;
      failure = null;
      break;
    } catch (error) {
      failure = error.message;
      if (error.message !== "Xona to'la") break;
    }
  }
  if (failure) {
    net = null;
    return failure;
  }
  if (!net.coop) {
    for (const enemy of enemies.list) enemy.group.visible = false;
    for (const beam of missions.beams) beam.visible = false;
    for (const camp of CAMPS) camp.flag.material.color.set(0x2f6fd6);
  }
  state = 'paused';
  menu.showPause({
    title: 'ULANDINGIZ',
    lines: [...roomLines(), "Do'stlaringizni taklif havolasi bilan chaqiring."],
    label: "O'YINGA KIRISH",
    run: play,
    invite: true,
  });
  return null;
}

menu.ready();
if (params.get('room')) menu.openOnline({ room: params.get('room'), mode: params.get('mode') });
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
  if (e.code === 'KeyF' && !e.repeat && !takeWeapon()) toggleVehicle();
  if (vehicles.driving) return;
  if (e.code === 'KeyC' && !e.repeat) player.setStance(CROUCH);
  if (e.code === 'KeyZ' && !e.repeat) player.setStance(PRONE);
  if (e.code === 'KeyR' && weapons.reload()) beep(300, 0.06, 0.15);
  if (e.code === 'KeyG' && !e.repeat) {
    const dropped = weapons.drop();
    if (dropped) dropWeapon(dropped);
  }
  if (e.code.startsWith('Digit')) weapons.switchTo(Number(e.code.slice(5)) - 1);
});
addEventListener('keyup', (e) => player.keys.delete(e.code));

addEventListener('mousedown', (e) => {
  // Telefon brauzeri tegishdan sun'iy sichqoncha hodisasi yaratadi.
  if (isTouch || state !== 'playing') return;
  if (!document.pointerLockElement) lockPointer();
  if (vehicles.driving || (net && !net.alive)) return;
  if (e.button === 0) weapons.trigger = true;
  if (e.button === 2) weapons.aiming = true;
});
addEventListener('mouseup', (e) => {
  if (isTouch) return;
  if (e.button === 0) weapons.trigger = false;
  if (e.button === 2) weapons.aiming = false;
});
addEventListener('mousemove', (e) => {
  if (state === 'playing' && document.pointerLockElement) {
    lookIdle = 0;
    player.look(e.movementX, e.movementY, (weapons.aiming ? 0.0009 : 0.0022) * settings.sens);
  }
});
addEventListener('wheel', (e) => {
  if (state !== 'playing' || vehicles.driving) return;
  weapons.cycle(Math.sign(e.deltaY) || 1);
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

function pickupName() {
  const item = vehicles.driving ? null : loot.nearestWeapon(player.position);
  return item ? itemName(item) : '';
}

function netStep(dt) {
  player.health = net.health;
  loot.update(dt, player.position, net.alive ? touchLoot : null);
  updateTracers(dt);
  net.update(dt);
  const base = { player, weapons, pickups: [], vehicles, pickup: pickupName() };
  if (!net.coop) {
    ui.update(dt, { ...base, kills: 0, enemies: NO_ENEMIES, missions: NO_MISSIONS, scoreboard: net.scoreboard(), arena: net.arena,
      // Xaritada faqat sheriklar ko'rinadi.
      mates: [...net.remotes].filter(([id, r]) => r.data.alive && net.isMate(id)).map(([, r]) => r.at),
    });
    return;
  }
  coopStep(dt);
  const names = net.scores.map((s) => s.name).join(', ');
  ui.update(dt, {
    ...base,
    enemies,
    kills: enemies.list.filter((e) => !e.reserve && e.health <= 0).length,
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
  loot.update(dt, player.position, touchLoot);
  updateTracers(dt);
  missions.update(dt);
  ui.update(dt, { player, weapons, enemies, pickups: [], kills, vehicles, missions, pickup: pickupName() });
  if (player.health <= 0) die();
  else if (missions.done) end("G'ALABA! Barcha missiyalar bajarildi.");
}

loot.reset(Math.floor(Math.random() * 1e9));

// ---- Telefon boshqaruvi ----
const canAct = () => state === 'playing' && (!net || net.alive);
const onFoot = () => canAct() && !vehicles.driving;
const touch = isTouch && createTouchControls({
  player,
  state: () => ({
    active: state === 'playing',
    driving: vehicles.driving !== null,
    aiming: weapons.aiming,
    context: !canAct() ? '' : vehicles.driving ? 'TUSHISH'
      : pickupName() ? `OLISH: ${pickupName()}` : vehicles.nearest(player.position) ? 'JIPGA' : '',
    slots: weapons.slots.map((s) => s?.def.name ?? '—'),
    index: weapons.index,
  }),
  look(dx, dy) {
    if (state !== 'playing') return;
    lookIdle = 0;
    player.look(dx, dy, (weapons.aiming ? 0.0022 : 0.0052) * settings.sens);
  },
  fire: (on) => (weapons.trigger = on && onFoot()),
  aim: () => (weapons.aiming = onFoot() && !weapons.aiming),
  jump(on) {
    if (on && canAct()) player.keys.add('Space');
    else player.keys.delete('Space');
  },
  lean(code, on) {
    if (on && onFoot()) player.keys.add(code);
    else player.keys.delete(code);
  },
  crouch: () => onFoot() && player.setStance(CROUCH),
  prone: () => onFoot() && player.setStance(PRONE),
  reload: () => onFoot() && weapons.reload() && beep(300, 0.06, 0.15),
  interact: () => canAct() && (takeWeapon() || toggleVehicle()),
  drop() {
    const dropped = onFoot() && weapons.drop();
    if (dropped) dropWeapon(dropped);
  },
  slot: (i) => onFoot() && weapons.switchTo(i),
  pause: () => pause(),
});

// Menyu orqasidagi jonli manzara: kamera qishloq (yoki o'yinchi) atrofida sekin aylanadi.
const orbitCenter = new THREE.Vector3();
function orbit(time) {
  const lobbyAt = net ? player.position : { x: 40, z: 20, y: heightAt(40, 20) };
  orbitCenter.set(lobbyAt.x, lobbyAt.y ?? 0, lobbyAt.z);
  const radius = net ? 14 : 38;
  const angle = time * 0.045 + 0.6;
  camera.position.set(orbitCenter.x + Math.cos(angle) * radius, orbitCenter.y + (net ? 5 : 13) + Math.sin(time * 0.2), orbitCenter.z + Math.sin(angle) * radius);
  camera.lookAt(orbitCenter.x, orbitCenter.y + 2.5, orbitCenter.z);
  camera.fov = 58;
  camera.updateProjectionMatrix();
  return orbitCenter;
}

const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop((time) => {
  timer.update(time);
  lastFrame = performance.now();
  const dt = Math.min(timer.getDelta(), 0.05);
  if (state === 'playing') step(dt);
  // Pauzada ham boshqalar harakatlanaveradi.
  else if (net && state === 'paused') netStep(dt);
  const lobby = !started && (state === 'menu' || state === 'paused');
  const view = lobby ? orbit(timer.getElapsed()) : player.position;
  world.update(timer.getElapsed(), view);
  if (lobby) loot.update(0, view);
  renderer.render(scene, camera);
  autoScale();
  if (touch) touch.update();
});

// Faqat ishlab chiqish rejimida: sinov uchun ichki holatga kirish.
if (import.meta.env.DEV) {
  window.__game = { touch, loot, get net() { return net; }, renderer, scene, world, player, weapons, enemies, vehicles, missions, camera, step, get state() { return state; }, get kills() { return kills; } };
}
