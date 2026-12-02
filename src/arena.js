// Arena maydoni: devorlar, markaziy minora, konteynerlar va pana joylar.
import * as THREE from 'three';
import { buildContainer } from './models.js';
import { ARENA, TEAMS } from './arenaData.js';

export function buildArena(scene, textures, colliders) {
  const group = new THREE.Group();
  scene.add(group);
  const repeat = (texture, n) => {
    const copy = texture.clone();
    copy.repeat.set(n, n);
    return copy;
  };
  const concrete = new THREE.MeshStandardMaterial({ color: 0xaaa599, emissive: 0x1c1b19, roughness: 0.92, normalMap: textures.sand.normalMap });
  const floor = new THREE.MeshStandardMaterial({ color: 0x8d8a80, map: repeat(textures.rock.map, 12), roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a4c, roughness: 0.85, normalMap: textures.bark.normalMap });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xd8a022, roughness: 0.6 });

  // dx, dz — arena markaziga nisbatan; balandlik y0..y1.
  const block = (material, dx, dz, w, d, y0, y1, solid = true) => {
    // material berilmasa faqat ko'rinmas to'siq qo'yiladi.
    const x = ARENA.x + dx;
    const z = ARENA.z + dz;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, d), material ?? undefined);
    mesh.position.set(x, ARENA.y + (y0 + y1) / 2, z);
    mesh.visible = material !== null;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (solid) {
      colliders.push({
        type: 'box', minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2,
        top: ARENA.y + y1, bottom: y0 > 0 ? ARENA.y + y0 : undefined,
      });
    }
  };

  const size = ARENA.half * 2;
  // Jamoalar tomoni o'z rangida: devordagi bayroq chizig'i va yerdagi chiziq.
  TEAMS.forEach((team, i) => {
    const side = i === 0 ? -1 : 1;
    const paint = new THREE.MeshStandardMaterial({ color: team.color, emissive: team.color, emissiveIntensity: 0.35, roughness: 0.7 });
    block(paint, 0, side * (ARENA.half - 0.06), size, 0.06, 2.2, 3.6, false);
    block(paint, 0, side * 23, size, 0.35, 0, 0.02, false);
  });
  block(floor, 0, 0, size + 2, size + 2, -6, 0, false);
  for (const side of [-1, 1]) {
    block(concrete, side * (ARENA.half + 0.5), 0, 1, size + 2, 0, 5);
    block(concrete, 0, side * (ARENA.half + 0.5), size, 1, 0, 5);
    block(stripe, side * (ARENA.half - 0.02), 0, 0.06, size, 4.4, 4.8, false);
    block(stripe, 0, side * (ARENA.half - 0.02), size, 0.06, 4.4, 4.8, false);
  }

  // Markaziy supa: ikki tomondagi qutilardan sakrab chiqiladi.
  block(concrete, 0, 0, 7, 7, 0, 2.2);
  for (const side of [-1, 1]) {
    block(wood, side * 4.3, 0, 1.6, 1.8, 0, 1.1);
    block(concrete, 0, side * 3.3, 7, 0.4, 2.2, 3.2);
  }

  // Simmetrik pana joylar — hamma burchak teng sharoitda.
  for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    block(concrete, sx * 12, sz * 12, 5, 0.5, 0, 1.25);
    block(concrete, sx * 14.5, sz * 10, 0.5, 4, 0, 1.25);
    block(wood, sx * 20, sz * 20, 1.6, 1.6, 0, 1.6);
    block(wood, sx * 8, sz * 22, 1.4, 1.4, 0, 1.1);
    // Derazali devor: o'rtasidagi tirqishdan otiladi.
    block(concrete, sx * 20, sz * 5.5, 0.4, 2, 0, 2.6);
    block(concrete, sx * 20, sz * 9.5, 0.4, 2, 0, 2.6);
    block(concrete, sx * 20, sz * 7.5, 0.4, 2, 0, 1);
    block(concrete, sx * 20, sz * 7.5, 0.4, 2, 1.9, 2.6);
  }

  const container = (dx, dz, w, d, color) => {
    block(null, dx, dz, w - 0.1, d - 0.1, 0, 2.7);
    const mesh = buildContainer(w, 2.8, d, color, textures);
    mesh.position.set(ARENA.x + dx, ARENA.y + 1.4, ARENA.z + dz);
    // Soyadagi tomoni qop-qora bo'lib qolmasligi uchun o'z rangida sal yoritiladi.
    mesh.traverse((o) => o.material?.emissive?.set(color).multiplyScalar(0.16));
    group.add(mesh);
  };
  container(0, -17, 8, 2.8, 0xa8624f);
  container(0, 17, 8, 2.8, 0x6f93b8);
  container(-14, 0, 2.8, 7, 0x7d9a5a);
  container(14, 0, 2.8, 7, 0xc09a4a);

  return group;
}
