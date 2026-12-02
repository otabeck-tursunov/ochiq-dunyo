// Ichiga kirsa bo'ladigan uylar: eshik, derazalar, tom va stol.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, VILLAGE_ZONES } from './terrain.js';
import { HOUSES, WALL, HEIGHT, FLAT_RADIUS } from './villages.js';

const DOOR = { width: 1.7, sill: 0, head: 2.4 };
const WINDOW = { width: 1.5, sill: 1, head: 2.2 };
const WALL_COLORS = [0xd8c9a8, 0xc9d1cc, 0xd9b99b, 0xbfc7d4];

export const insideVillage = (x, z) => VILLAGE_ZONES.some((v) => Math.hypot(v.x - x, v.z - z) < FLAT_RADIUS + 1);
export const insideHouse = (x, z) => HOUSES.some((h) => Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2);

// Qutining teksturasi o'lchamiga qarab takrorlanadi.
function boxGeometry(w, h, d, x, y, z) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = sizes[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * u) / 2, (uv.getY(i) * v) / 2);
  }
  return geometry.translate(x, y, z);
}

export function buildHouses(scene, textures, colliders) {
  const surface = (color, texture, strength = 0.25) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, normalMap: texture.normalMap, normalScale: new THREE.Vector2(strength, strength) });
  const materials = {
    floor: new THREE.MeshStandardMaterial({ color: 0xb59a76, roughness: 0.85, normalMap: textures.bark.normalMap }),
    roof: new THREE.MeshStandardMaterial({ color: 0xb0604a, map: textures.iron.map, roughness: 0.7, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 0.8 }),
  };
  WALL_COLORS.forEach((color, i) => (materials[`wall${i}`] = surface(color, textures.sand, 0.6)));

  const parts = new Map(); // "katak|material" -> geometriyalar
  const add = (house, material, geometry) => {
    const key = `${Math.round(house.x / 60)},${Math.round(house.z / 60)}|${material}`;
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(geometry);
  };

  HOUSES.forEach((house, number) => {
    const { x, z, w, d, door } = house;
    const ground = heightAt(x, z);
    const wallMaterial = `wall${number % WALL_COLORS.length}`;

    // Markazi (cx, cz), o'lchami (sx, sz), balandligi y0..y1 bo'lgan to'siqli quti.
    const block = (material, cx, cz, sx, sz, y0, y1, solid = true) => {
      add(house, material, boxGeometry(sx, y1 - y0, sz, cx, ground + (y0 + y1) / 2, cz));
      if (!solid) return;
      colliders.push({
        type: 'box', minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2,
        top: ground + y1, bottom: y0 > 0 ? ground + y0 : undefined,
      });
    };

    // Devor: ochiq joylar atrofidagi bo'laklar. side: 0 janub, 1 sharq, 2 shimol, 3 g'arb.
    const wall = (side) => {
      const alongX = side % 2 === 0;
      const length = alongX ? w : d - WALL * 2;
      const fixed = side === 0 ? z + d / 2 - WALL / 2 : side === 2 ? z - d / 2 + WALL / 2
        : side === 1 ? x + w / 2 - WALL / 2 : x - w / 2 + WALL / 2;
      const piece = (from, to, y0, y1, material = wallMaterial) => {
        if (to - from < 0.05) return;
        const middle = (from + to) / 2;
        if (alongX) block(material, x + middle, fixed, to - from, WALL, y0, y1);
        else block(material, fixed, z + middle, WALL, to - from, y0, y1);
      };
      const opening = side === door ? DOOR : WINDOW;
      const half = opening.width / 2;
      piece(-length / 2, -half, 0, HEIGHT);
      piece(half, length / 2, 0, HEIGHT);
      if (opening.sill > 0) piece(-half, half, 0, opening.sill);
      piece(-half, half, opening.head, HEIGHT);
      // Romlar
      const frame = (from, to, y0, y1) => {
        const middle = (from + to) / 2;
        const sx = alongX ? to - from : WALL + 0.08;
        const sz = alongX ? WALL + 0.08 : to - from;
        block('trim', alongX ? x + middle : fixed, alongX ? fixed : z + middle, sx, sz, y0, y1, false);
      };
      frame(-half - 0.08, -half, opening.sill, opening.head);
      frame(half, half + 0.08, opening.sill, opening.head);
      frame(-half - 0.08, half + 0.08, opening.head, opening.head + 0.08);
      if (opening.sill > 0) frame(-half - 0.08, half + 0.08, opening.sill - 0.06, opening.sill + 0.001);
    };
    for (let side = 0; side < 4; side++) wall(side);

    block('floor', x, z, w, d, -0.3, 0.05, false);
    block('trim', x, z, w + 0.1, d + 0.1, HEIGHT, HEIGHT + 0.2);

    // Qiya tom
    const rise = 1.5;
    const over = 0.45;
    const x0 = x - w / 2 - over;
    const x1 = x + w / 2 + over;
    const z0 = z - d / 2 - over;
    const z1 = z + d / 2 + over;
    const low = ground + HEIGHT + 0.2;
    const high = low + rise;
    const triangles = [
      [x0, low, z1], [x1, low, z1], [x1, high, z], [x0, low, z1], [x1, high, z], [x0, high, z],
      [x1, low, z0], [x0, low, z0], [x0, high, z], [x1, low, z0], [x0, high, z], [x1, high, z],
      [x0, low, z0], [x0, low, z1], [x0, high, z], [x1, low, z1], [x1, low, z0], [x1, high, z],
    ];
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(), 3));
    roof.setAttribute('uv', new THREE.Float32BufferAttribute(triangles.flatMap((p) => [p[0] / 2, (p[1] + p[2]) / 2]), 2));
    roof.computeVertexNormals();
    add(house, 'roof', roof.toNonIndexed());

    // Stol — pana joy
    const corner = { x: x + (w / 2 - 1.2) * (door === 1 ? -1 : 1), z: z + (d / 2 - 1) * (door === 0 ? -1 : 1) };
    block('trim', corner.x, corner.z, 1.5, 0.8, 0, 0.8);
  });

  for (const [key, geometries] of parts) {
    const material = materials[key.split('|')[1]];
    const merged = mergeGeometries(geometries.map((g) => (g.index ? g.toNonIndexed() : g)));
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
