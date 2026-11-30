import * as THREE from 'three';
import { floorAt, resolveCollisions, WATER_LEVEL, HALF } from './world.js';

const EYE = 1.7;
const RADIUS = 0.45;

export class Player {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    this.position = new THREE.Vector3();
    this.keys = new Set();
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
    this.syncCamera();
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
    let forward = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    let side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const length = Math.hypot(forward, side);
    this.moving = length > 0;
    if (length > 1) {
      forward /= length;
      side /= length;
    }

    const sprint = k.has('ShiftLeft') && forward > 0 && !aiming;
    let speed = sprint ? 11 : aiming ? 3.5 : 6.5;
    if (this.position.y < WATER_LEVEL) speed *= 0.5;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.position.x += (-sin * forward + cos * side) * speed * dt;
    this.position.z += (-cos * forward - sin * side) * speed * dt;

    const limit = HALF * 0.9;
    const dist = Math.hypot(this.position.x, this.position.z);
    if (dist > limit) {
      this.position.x *= limit / dist;
      this.position.z *= limit / dist;
    }
    resolveCollisions(this.position, RADIUS, this.position.y, this.colliders);

    if (k.has('Space') && this.onGround) {
      this.velocityY = 7.5;
      this.onGround = false;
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

    this.syncCamera();
  }

  syncCamera() {
    this.camera.position.set(this.position.x, this.position.y + EYE, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
