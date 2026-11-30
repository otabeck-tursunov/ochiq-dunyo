import * as THREE from 'three';
import { withShadows } from './assets.js';
import { quality } from './quality.js';
import { terrainMaterial, createWater, createGrass, treeKinds, chunkedInstances } from './scenery.js';
import { buildContainer } from './models.js';

export const WORLD_SIZE = 600;
export const HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = -2;

export const CAMPS = [
  { name: 'Shimol', x: 20, z: -170 },
  { name: 'Sharq', x: 175, z: -30 },
  { name: 'G\'arb', x: -170, z: -50 },
  { name: 'Janubi-sharq', x: 110, z: 150 },
  { name: 'Janubi-g\'arb', x: -125, z: 140 },
];

// Takrorlanadigan tasodifiy sonlar — dunyo har safar bir xil chiqadi.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(xi, zi), hash(xi + 1, zi), u),
    THREE.MathUtils.lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u),
    v,
  );
}

function rawHeight(x, z) {
  let h = (noise(x / 90, z / 90) - 0.45) * 26;
  h += (noise(x / 35, z / 35) - 0.5) * 7;
  h += (noise(x / 12, z / 12) - 0.5) * 1.2;
  // Orol chetlari suvga tushadi.
  const edge = THREE.MathUtils.smoothstep(Math.hypot(x, z), HALF * 0.78, HALF * 0.98);
  return THREE.MathUtils.lerp(h, -12, edge);
}

const FLAT_ZONES = [{ x: 0, z: 0 }, ...CAMPS].map((c) => ({
  x: c.x,
  z: c.z,
  y: Math.max(rawHeight(c.x, c.z), 1),
}));

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const f of FLAT_ZONES) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < 40) h = THREE.MathUtils.lerp(f.y, h, THREE.MathUtils.smoothstep(d, 18, 40));
  }
  return h;
}

// HDR osmondagi eng yorug' nuqta — quyosh yo'nalishi.
function findSun(sky) {
  const { data, width, height } = sky.image;
  let best = 0;
  let index = 0;
  for (let i = 0; i < width * height; i++) {
    const value = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
    if (value > best) {
      best = value;
      index = i;
    }
  }
  // Half-float qiymatlar ham o'sish tartibida, shuning uchun taqqoslash to'g'ri.
  const elevation = (0.5 - Math.floor(index / width) / height) * Math.PI;
  const azimuth = ((index % width) / width - 0.5) * Math.PI * 2;
  return new THREE.Vector3(
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  );
}

// Bo'rtiq-botiq tosh shakli.
function boulderGeometry(random) {
  const geometry = new THREE.IcosahedronGeometry(1, quality.simpleProps ? 2 : 4);
  const p = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const v = new THREE.Vector3();
  const offset = random() * 20;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const bump = noise(v.x * 1.7 + v.y + offset, v.z * 1.7 - v.y) * 0.5 + noise(v.x * 4 + v.y * 3, v.z * 4 + offset) * 0.18;
    v.multiplyScalar(0.7 + bump);
    p.setXYZ(i, v.x, v.y * 0.75, v.z);
    uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Yuklangan modelni bitta geometriyali instansiya qismiga aylantiradi, kengligi 2 m.
function modelPart(model) {
  model.updateMatrixWorld(true);
  let mesh;
  model.traverse((o) => {
    if (o.isMesh && !mesh) mesh = o;
  });
  const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  geometry.scale(2 / Math.max(size.x, size.z), 2 / Math.max(size.x, size.z), 2 / Math.max(size.x, size.z));
  return { geometry, material: mesh.material };
}

export function createWorld(scene, assets) {
  const rand = mulberry32(1337);
  const shape = mulberry32(99);
  // To'siqlar: doira (daraxt, tosh) yoki quti (devor, konteyner).
  const colliders = [];
  const { textures, models } = assets;

  scene.background = assets.sky;
  if (quality.simpleMaterials) {
    // Atrof aksi o'rniga arzon umumiy yorug'lik.
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x6a5a42, 1.5));
  } else {
    scene.environment = assets.sky;
    scene.environmentIntensity = 0.75;
  }
  scene.fog = new THREE.Fog(0xb4c8da, quality.fogStart, Math.min(480, quality.viewDistance));

  const sunDirection = findSun(assets.sky);
  const sun = new THREE.DirectionalLight(0xffedd0, 2.6);
  sun.castShadow = quality.shadows > 0;
  sun.shadow.mapSize.setScalar(quality.shadows || 512);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 240 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // Yer
  const ground = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, quality.terrainSegments, quality.terrainSegments);
  ground.rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  const blend = [];
  const smooth = THREE.MathUtils.smoothstep;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    const slope = Math.hypot(heightAt(x + 1, z) - y, heightAt(x, z + 1) - y);
    const camp = Math.min(...FLAT_ZONES.map((f) => Math.hypot(x - f.x, z - f.z)));
    const dirt = Math.max(smooth(noise(x / 22, z / 22), 0.5, 0.72), 1 - smooth(camp, 10, 22));
    const sand = 1 - smooth(y, WATER_LEVEL + 0.5, WATER_LEVEL + 1.8);
    const stone = Math.max(smooth(y, 6.5, 10), smooth(slope, 0.45, 0.8));
    blend.push(dirt, sand, stone);
  }
  ground.setAttribute('blend', new THREE.Float32BufferAttribute(blend, 3));
  ground.computeVertexNormals();
  const groundMesh = new THREE.Mesh(ground, terrainMaterial(textures, quality.simpleMaterials));
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  const water = createWater(WATER_LEVEL, quality.simpleMaterials);
  scene.add(water);

  const freeSpot = () => {
    for (let tries = 0; tries < 50; tries++) {
      const x = (rand() - 0.5) * WORLD_SIZE * 0.85;
      const z = (rand() - 0.5) * WORLD_SIZE * 0.85;
      if (heightAt(x, z) < WATER_LEVEL + 1) continue;
      if (FLAT_ZONES.some((f) => Math.hypot(x - f.x, z - f.z) < 24)) continue;
      return { x, z, y: heightAt(x, z) };
    }
    return null;
  };

  const dummy = new THREE.Object3D();
  const matrix = (x, y, z, s, ry) => {
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(s);
    dummy.rotation.set(0, ry, 0);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };

  // Daraxtlar
  const kinds = treeKinds(textures, shape, quality.simpleProps);
  const trees = kinds.map(() => []);
  for (let i = 0; i < 900; i++) {
    const p = freeSpot();
    if (!p) continue;
    const s = 0.8 + rand() * 0.8;
    trees[i % kinds.length].push(matrix(p.x, p.y - 0.2, p.z, s, i * 2.4));
    colliders.push({ type: 'circle', x: p.x, z: p.z, r: 0.4 * s, top: p.y + 7 * s });
  }
  kinds.forEach((parts, i) => chunkedInstances(scene, parts, trees[i]));

  // Toshlar: bir qismi fotogrammetriya modeli, qolgani yengilroq shakl.
  const stone = new THREE.MeshStandardMaterial({ ...textures.rock, roughness: 1 });
  const rockKinds = [
    modelPart(models.rockA),
    modelPart(models.rockB),
    { geometry: boulderGeometry(shape), material: stone },
    { geometry: boulderGeometry(shape), material: stone },
  ];
  const rocks = rockKinds.map(() => []);
  for (let i = 0; i < 220; i++) {
    const p = freeSpot();
    if (!p) continue;
    const s = 0.6 + rand() * 1.8;
    const kind = i < 24 && !quality.simpleProps ? i % 2 : 2 + (i % 2);
    rocks[kind].push(matrix(p.x, p.y + (kind < 2 ? -0.08 * s : s * 0.25), p.z, s, rand() * 6));
    colliders.push({ type: 'circle', x: p.x, z: p.z, r: s * 0.85, top: p.y + s * 1.1 });
  }
  rockKinds.forEach((part, i) => chunkedInstances(scene, [part], rocks[i]));

  // Lagerlar: konteyner, beton to'siq, qutilar va bochkalar.
  const boxCollider = (x, z, w, h, d) => {
    const y = heightAt(x, z);
    colliders.push({ type: 'box', minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: y + h - 0.1 });
    return y - 0.1;
  };
  // Og'ir modellar lager guruhiga qo'shiladi va uzoqdan chizilmaydi.
  const details = [];
  let detail;
  const prop = (model, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) => {
    const copy = withShadows(model.clone());
    copy.position.set(x, y, z);
    copy.rotation.y = ry;
    copy.scale.set(sx, sy, sz);
    detail.add(copy);
  };
  const container = (x, z, w, h, d, color) => {
    const y = boxCollider(x, z, w, h, d);
    const mesh = buildContainer(w, h, d, color, textures);
    mesh.position.set(x, y + h / 2, z);
    scene.add(mesh);
  };
  const concrete = new THREE.MeshLambertMaterial({ color: 0xa8a49a });
  const wood = new THREE.MeshLambertMaterial({ color: 0x6b5232 });
  const drum = new THREE.MeshLambertMaterial({ color: 0x9a3328 });
  const solid = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    detail.add(mesh);
  };
  const barriers = (x, z, w, d) => {
    const y = boxCollider(x, z, w, 1.3, d);
    if (quality.simpleProps) return solid(new THREE.BoxGeometry(w, 1.25, d * 0.7), concrete, x, y + 0.65, z);
    const long = Math.max(w, d);
    const count = Math.round(long / 1.57);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count - 0.5;
      prop(models.barrier, x + (w > d ? t * long : 0), y, z + (w > d ? 0 : t * long), w > d ? 0 : Math.PI / 2, long / count / 1.57, 1.1, 1.3);
    }
  };
  const crates = (x, z, size) => {
    const y = boxCollider(x, z, size, size, size);
    if (quality.simpleProps) return solid(new THREE.BoxGeometry(size, size, size), wood, x, y + size / 2, z);
    const s = size / 1.24;
    for (let level = 0; level < 2; level++) {
      for (const side of [-1, 1]) {
        prop(models.crate, x, y + (level * size) / 2, z + side * size * 0.25, level * 0.02 * side, s, size / 2 / 0.48, s * 0.95);
      }
    }
  };
  const barrel = (x, z) => {
    const y = heightAt(x, z);
    if (quality.simpleProps) solid(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 10), drum, x, y + 0.55, z);
    else prop(models.barrel, x, y, z, x + z, 1.25);
    colliders.push({ type: 'circle', x, z, r: 0.38, top: y + 1.1 });
  };

  for (const c of CAMPS) {
    detail = new THREE.Group();
    scene.add(detail);
    details.push({ group: detail, camp: c });
    container(c.x - 9, c.z - 6, 7, 3.2, 3, 0xa8624f);
    container(c.x + 8, c.z + 7, 3, 3.2, 7, 0x6f93b8);
    barriers(c.x + 7, c.z - 9, 6, 0.8);
    barriers(c.x - 7, c.z + 9, 6, 0.8);
    barriers(c.x - 11, c.z + 2, 0.8, 5);
    crates(c.x + 2, c.z - 1, 1.6);
    crates(c.x + 4, c.z, 1.2);
    barrel(c.x - 5, c.z - 6.8);
    barrel(c.x - 4.8, c.z - 6);
    barrel(c.x + 8.5, c.z + 2.8);

    // Bayroq — uzoqdan lager ko'rinib turadi.
    const y = heightAt(c.x - 3, c.z + 3);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.8, roughness: 0.35 }));
    pole.position.set(c.x - 3, y + 7, c.z + 3);
    pole.castShadow = true;
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.8, 16, 4).translate(1.7, 0, 0),
      new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.9, side: THREE.DoubleSide }),
    );
    flag.position.set(c.x - 2.9, y + 13, c.z + 3);
    scene.add(pole, flag);
    c.flag = flag;
  }

  const updateGrass = createGrass(scene, heightAt, (x, z, y) =>
    y > WATER_LEVEL + 1.3 && y < 8 && !FLAT_ZONES.slice(1).some((f) => Math.hypot(x - f.x, z - f.z) < 14), quality.grass);

  const update = (time, center) => {
    water.userData.update(time);
    for (const { group, camp } of details) group.visible = Math.hypot(camp.x - center.x, camp.z - center.z) < 150;
    updateGrass(time, center);
    for (const { flag } of CAMPS) {
      const p = flag.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.2 - time * 6) * 0.09 * p.getX(i));
      p.needsUpdate = true;
    }
    // Soya yoritgichi o'yinchi bilan birga yuradi.
    sun.position.copy(center).addScaledVector(sunDirection, 100);
    sun.target.position.copy(center);
  };

  return { colliders, update };
}

// Aylana shaklidagi jismni to'siqlardan tashqariga suradi.
export function resolveCollisions(position, radius, feetY, colliders) {
  for (const c of colliders) {
    if (feetY >= c.top - 0.05) continue;
    let nx;
    let nz;
    if (c.type === 'circle') {
      nx = position.x - c.x;
      nz = position.z - c.z;
      const min = c.r + radius;
      const d2 = nx * nx + nz * nz;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      position.x = c.x + (nx / d) * min;
      position.z = c.z + (nz / d) * min;
    } else {
      const px = THREE.MathUtils.clamp(position.x, c.minX, c.maxX);
      const pz = THREE.MathUtils.clamp(position.z, c.minZ, c.maxZ);
      nx = position.x - px;
      nz = position.z - pz;
      const d2 = nx * nx + nz * nz;
      if (d2 >= radius * radius) continue;
      if (d2 > 0) {
        const d = Math.sqrt(d2);
        position.x = px + (nx / d) * radius;
        position.z = pz + (nz / d) * radius;
      } else {
        // Markaz quti ichida: eng yaqin tomonga chiqaramiz.
        const exits = [
          [position.x - c.minX, 'x', c.minX - radius],
          [c.maxX - position.x, 'x', c.maxX + radius],
          [position.z - c.minZ, 'z', c.minZ - radius],
          [c.maxZ - position.z, 'z', c.maxZ + radius],
        ].sort((a, b) => a[0] - b[0]);
        position[exits[0][1]] = exits[0][2];
      }
    }
  }
}

// Jism ostidagi eng baland tayanch (yer yoki quti tepasi).
export function floorAt(x, z, feetY, colliders) {
  let floor = heightAt(x, z);
  for (const c of colliders) {
    if (c.type !== 'box') continue;
    if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
    if (feetY >= c.top - 0.4 && c.top > floor) floor = c.top;
  }
  return floor;
}

// Nur birinchi to'siq yoki yerga qayerda tegadi (masofa).
export function raycastWorld(origin, dir, maxDist, colliders) {
  let best = maxDist;

  for (const c of colliders) {
    if (c.type === 'circle') {
      const ox = origin.x - c.x;
      const oz = origin.z - c.z;
      const a = dir.x * dir.x + dir.z * dir.z;
      if (a < 1e-8) continue;
      const b = 2 * (ox * dir.x + oz * dir.z);
      const disc = b * b - 4 * a * (ox * ox + oz * oz - c.r * c.r);
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t > 0 && t < best && origin.y + dir.y * t < c.top) best = t;
    } else {
      let near = 0;
      let far = best;
      const slabs = [
        [origin.x, dir.x, c.minX, c.maxX],
        [origin.y, dir.y, -50, c.top],
        [origin.z, dir.z, c.minZ, c.maxZ],
      ];
      let hit = true;
      for (const [o, d, min, max] of slabs) {
        if (Math.abs(d) < 1e-8) {
          if (o < min || o > max) hit = false;
          continue;
        }
        let t1 = (min - o) / d;
        let t2 = (max - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        near = Math.max(near, t1);
        far = Math.min(far, t2);
      }
      if (hit && near <= far && near < best) best = near;
    }
  }

  const step = 1.5;
  for (let t = step; t < best; t += step) {
    if (origin.y + dir.y * t < heightAt(origin.x + dir.x * t, origin.z + dir.z * t)) {
      return t - step / 2;
    }
  }
  return best;
}
