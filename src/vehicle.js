import * as THREE from 'three';
import { buildJeep } from './models.js';
import { heightAt, resolveCollisions, WATER_LEVEL, HALF } from './world.js';

const SPOTS = [
  { x: 9, z: 5 },
  { x: 175, z: -11 },
  { x: -125, z: 121 },
];
const RADIUS = 1.5;
const MAX_SPEED = 24;

export class Vehicles {
  constructor(scene, colliders) {
    this.colliders = colliders;
    this.list = SPOTS.map(() => {
      const { group, wheels } = buildJeep();
      scene.add(group);
      // Piyoda o'yinchi va o'qlar uchun to'siq.
      const collider = { type: 'circle', x: 0, z: 0, r: RADIUS, top: 0 };
      colliders.push(collider);
      return { group, wheels, collider };
    });
    this.reset();
  }

  reset() {
    this.driving = null;
    this.list.forEach((v, i) => {
      v.group.position.set(SPOTS[i].x, heightAt(SPOTS[i].x, SPOTS[i].z), SPOTS[i].z);
      v.heading = 0;
      v.speed = 0;
      this.settle(v, 0);
    });
  }

  // Multiplayer: mashinani berilgan joyga qo'yish.
  place(i, x, z, heading) {
    const v = this.list[i];
    v.group.position.set(x, heightAt(x, z), z);
    v.heading = heading;
    this.settle(v, 0);
  }

  // Multiplayer: boshqa o'yinchi haydayotgan mashina.
  drive(i, x, z, heading, dt) {
    const v = this.list[i];
    const moved = Math.hypot(x - v.group.position.x, z - v.group.position.z);
    v.group.position.set(x, v.group.position.y, z);
    v.heading = heading;
    this.settle(v, dt);
    for (const wheel of v.wheels) wheel.rotation.x -= moved / 0.55;
  }

  // O'yinchini tushirish va mashinani joyida qoldirish.
  release() {
    const v = this.driving;
    if (!v) return;
    this.driving = null;
    v.speed = 0;
    this.settle(v, 0);
  }

  // Yoniga kelgan mashina (yoki null).
  nearest(position) {
    return this.list.find((v) => !v.remote && Math.hypot(v.group.position.x - position.x, v.group.position.z - position.z) < 3.6) ?? null;
  }

  enter(player) {
    const v = this.nearest(player.position);
    if (!v) return false;
    this.driving = v;
    v.collider.top = -100;
    player.yaw = v.heading;
    player.pitch = 0;
    return true;
  }

  exit(player) {
    const v = this.driving;
    if (!v || Math.abs(v.speed) > 6) return false;
    this.driving = null;
    v.speed = 0;
    this.settle(v, 0);
    // Chap eshikdan tushamiz.
    player.position.set(
      v.group.position.x - Math.cos(v.heading) * 2.4,
      v.group.position.y,
      v.group.position.z + Math.sin(v.heading) * 2.4,
    );
    resolveCollisions(player.position, 0.45, player.position.y, this.colliders);
    player.position.y = heightAt(player.position.x, player.position.z);
    player.yaw = v.heading;
    player.pitch = 0;
    player.velocityY = 0;
    player.onGround = true;
    return true;
  }

  // Mashinani yer qiyaligiga moslaydi va to'sig'ini yangilaydi.
  settle(v, dt) {
    const p = v.group.position;
    const fx = -Math.sin(v.heading);
    const fz = -Math.cos(v.heading);
    const front = heightAt(p.x + fx * 1.4, p.z + fz * 1.4);
    const back = heightAt(p.x - fx * 1.4, p.z - fz * 1.4);
    const right = heightAt(p.x - fz * 1.1, p.z + fx * 1.1);
    const left = heightAt(p.x + fz * 1.1, p.z - fx * 1.1);
    p.y = Math.max(heightAt(p.x, p.z), (front + back) / 2);
    const pitch = Math.atan2(front - back, 2.8);
    const roll = Math.atan2(right - left, 2.2);
    const k = dt ? 1 - Math.exp(-10 * dt) : 1;
    v.group.rotation.y = v.heading;
    v.group.rotation.x += (pitch - v.group.rotation.x) * k;
    v.group.rotation.z += (roll - v.group.rotation.z) * k;
    v.collider.x = p.x;
    v.collider.z = p.z;
    if (this.driving !== v) v.collider.top = p.y + 2;
  }

  // Haydalayotgan mashinani yangilaydi; o'yinchi u bilan birga yuradi.
  update(dt, player) {
    const v = this.driving;
    if (!v) return;
    const k = player.keys;
    const clamp = (v) => THREE.MathUtils.clamp(v, -1, 1);
    const gas = clamp((k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + player.axis.y);
    const steer = clamp((k.has('KeyA') ? 1 : 0) - (k.has('KeyD') ? 1 : 0) - player.axis.x);

    v.speed += gas * (gas > 0 === v.speed >= 0 ? 12 : 28) * dt;
    v.speed *= Math.exp(-(gas ? 0.25 : 0.9) * dt);
    if (k.has('Space')) v.speed *= Math.exp(-4 * dt);
    v.speed = THREE.MathUtils.clamp(v.speed, -8, MAX_SPEED);

    // Burilish tezlikka bog'liq: joyida turib burilmaydi.
    v.heading += steer * 1.9 * dt * THREE.MathUtils.clamp(v.speed / 8, -1, 1);

    const p = v.group.position;
    const oldX = p.x;
    const oldZ = p.z;
    p.x += -Math.sin(v.heading) * v.speed * dt;
    p.z += -Math.cos(v.heading) * v.speed * dt;

    // Chuqur suv va orol chegarasidan o'tib bo'lmaydi.
    if (heightAt(p.x, p.z) < WATER_LEVEL - 0.3 || Math.hypot(p.x, p.z) > HALF * 0.9) {
      p.x = oldX;
      p.z = oldZ;
      v.speed *= -0.3;
    }

    const wantedX = p.x;
    const wantedZ = p.z;
    resolveCollisions(p, RADIUS, p.y + 0.3, this.colliders.filter((c) => c !== v.collider));
    const pushed = Math.hypot(p.x - wantedX, p.z - wantedZ);
    if (pushed > 0.01) v.speed *= Math.max(0, 1 - pushed * 2.5);

    this.settle(v, dt);
    for (const wheel of v.wheels) wheel.rotation.x -= (v.speed * dt) / 0.55;

    player.position.copy(p);
    player.moving = Math.abs(v.speed) > 1;
    player.sinceHit += dt;
  }

  // Mashina ortidan kuzatuvchi kamera.
  chaseCamera(camera, player) {
    const p = this.driving.group.position;
    const x = p.x + Math.sin(player.yaw) * 9;
    const z = p.z + Math.cos(player.yaw) * 9;
    const y = p.y + 4 - THREE.MathUtils.clamp(player.pitch, -0.6, 0.25) * 7;
    camera.position.set(x, Math.max(y, heightAt(x, z) + 1), z);
    camera.lookAt(p.x, p.y + 1.8, p.z);
  }
}
