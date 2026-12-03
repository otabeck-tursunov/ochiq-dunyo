import * as THREE from 'three';
import { floorAt, heightAt, raycastWorld, resolveCollisions, WATER_LEVEL, HALF } from './world.js';
import { ARENA } from './arenaData.js';
import { STANCES, STAND, LEAN_OFFSET, aimPoint } from './stance.js';

const RADIUS = 0.45;

export class Player {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    this.position = new THREE.Vector3();
    this.keys = new Set();
    this.axis = { x: 0, y: 0 }; // sensorli joystik: x — o'ngga, y — oldinga
    this.reset();
  }

  reset() {
    this.position.set(0, floorAt(0, 0, 100, this.colliders), 0);
    this.velocityY = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.health = 100;
    this.onGround = true;
    this.moving = false;
    this.sinceHit = 0;
    this.keys.clear();
    this.stance = STAND;
    this.eye = STANCES[STAND].eye;
    this.lean = 0;
    this.syncCamera();
  }

  // Tugma qayta bosilsa o'rnidan turadi.
  setStance(stance) {
    this.stance = this.stance === stance ? STAND : stance;
  }

  // Dushman ko'radigan nuqta.
  get aim() {
    return aimPoint(this.stance, this.lean, this.yaw);
  }

  look(dx, dy, sensitivity) {
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sensitivity, -1.5, 1.5);
  }

  damage(amount) {
    this.health = Math.max(0, this.health - amount);
    this.sinceHit = 0;
  }

  update(dt, aiming) {
    const k = this.keys;
    let forward = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.axis.y;
    let side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.axis.x;
    const length = Math.hypot(forward, side);
    this.moving = length > 0;
    if (length > 1) {
      forward /= length;
      side /= length;
    }

    const sprint = k.has('ShiftLeft') && forward > 0 && !aiming;
    if (sprint) this.stance = STAND;
    let speed = (sprint ? 11 : aiming ? 3.5 : 6.5) * STANCES[this.stance].speed;
    if (this.position.y < WATER_LEVEL) speed *= 0.5;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.position.x += (-sin * forward + cos * side) * speed * dt;
    this.position.z += (-cos * forward - sin * side) * speed * dt;

    if (this.inArena) {
      const edge = ARENA.half - RADIUS;
      this.position.x = THREE.MathUtils.clamp(this.position.x, ARENA.x - edge, ARENA.x + edge);
      this.position.z = THREE.MathUtils.clamp(this.position.z, ARENA.z - edge, ARENA.z + edge);
    } else {
      const limit = HALF * 0.9;
      const dist = Math.hypot(this.position.x, this.position.z);
      if (dist > limit) {
        this.position.x *= limit / dist;
        this.position.z *= limit / dist;
      }
    }
    resolveCollisions(this.position, RADIUS, this.position.y, this.colliders);

    // O'tirgan yoki yotgan bo'lsa, Space avval o'rnidan turg'azadi.
    if (k.has('Space') && this.onGround) {
      if (this.stance === STAND) {
        this.velocityY = 7.5;
        this.onGround = false;
      } else {
        this.stance = STAND;
        k.delete('Space');
      }
    }
    this.velocityY -= 20 * dt;
    this.position.y += this.velocityY * dt;

    const floor = floorAt(this.position.x, this.position.z, this.position.y, this.colliders);
    // onGround bo'lsa pastlikka yopishib yuramiz, aks holda erkin tushamiz.
    if (this.position.y <= floor || (this.onGround && this.velocityY <= 0 && this.position.y - floor < 0.4)) {
      this.position.y = floor;
      this.velocityY = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Bir necha soniya o'q tegmasa, sog'liq sekin tiklanadi.
    this.sinceHit += dt;
    if (this.sinceHit > 6 && this.health > 0) this.health = Math.min(100, this.health + 6 * dt);

    this.eye = THREE.MathUtils.damp(this.eye, STANCES[this.stance].eye, 10, dt);
    const lean = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    this.lean = THREE.MathUtils.damp(this.lean, sprint ? 0 : lean, 12, dt);
    this.syncCamera();
  }

  syncCamera() {
    const eye = new THREE.Vector3(this.position.x, this.position.y + this.eye, this.position.z);
    const lean = this.lean ?? 0;
    if (Math.abs(lean) > 0.01) {
      const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(Math.sign(lean));
      // Mo'ralaganda kamera devor ichiga kirmaydi.
      const wanted = Math.abs(lean) * LEAN_OFFSET;
      const free = raycastWorld(eye, side, wanted + 0.2, this.colliders) - 0.2;
      eye.addScaledVector(side, Math.max(0, Math.min(wanted, free)));
    }
    eye.y = Math.max(eye.y, heightAt(eye.x, eye.z) + 0.2);
    this.camera.position.copy(eye);
    this.camera.rotation.set(this.pitch, this.yaw, -lean * 0.2, 'YXZ');
  }
}
