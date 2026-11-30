// Kod bilan yasalgan batafsil modellar: jip, avtomat, miltiq, konteyner.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const std = (color, roughness = 0.7, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function builder(group) {
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  return {
    add,
    box: (w, h, d, x, y, z, material, radius = 0.02) =>
      add(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.1, h / 2.1, d / 2.1)), material, x, y, z),
    // Ikki nuqta orasidagi quvur.
    tube: (from, to, radius, material) => {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const mesh = add(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 10), material);
      mesh.position.addVectors(a, b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
      return mesh;
    },
  };
}

// Yon tomondan chizilgan profilni kenglik bo'yicha cho'zadi. Nuqtalar: [z, y].
function profile(points, width, bevel = 0.035) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

// Old tomon -Z yo'nalishida.
export function buildJeep() {
  const group = new THREE.Group();
  const { add, box, tube } = builder(group);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x4b5436, roughness: 0.45, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const black = std(0x121314, 0.6, 0.3);
  const rubber = std(0x151515, 0.95);
  const chrome = std(0xb8bcc0, 0.25, 0.95);
  const seat = std(0x2a2118, 0.9);
  const glass = std(0xaacfe0, 0.05, 0.2, { transparent: true, opacity: 0.28, side: THREE.DoubleSide });

  // Kuzov: pol, kapot, yon devorlar va orqa bort.
  box(1.7, 0.18, 3.7, 0, 0.72, 0, black);
  add(profile([[-1.9, 0.75], [-0.55, 0.75], [-0.55, 1.42], [-1.0, 1.38], [-1.82, 1.25], [-1.9, 1.15]], 1.36), paint);
  for (const side of [-1, 1]) {
    add(profile([[-0.55, 0.75], [1.9, 0.75], [1.9, 1.32], [0.75, 1.32], [0.55, 1.08], [-0.2, 1.08], [-0.35, 1.38], [-0.55, 1.4]], 0.14), paint, side * 0.83);
    // Qanotlar
    for (const z of [-1.28, 1.28]) {
      const points = [[z - 0.72, 0.62], [z - 0.52, 1.12], [z - 0.3, 1.24], [z + 0.3, 1.24], [z + 0.52, 1.12], [z + 0.72, 0.62],
        [z + 0.6, 0.62], [z + 0.44, 1.04], [z + 0.26, 1.13], [z - 0.26, 1.13], [z - 0.44, 1.04], [z - 0.6, 0.62]];
      add(profile(points, 0.46, 0.02), black, side * 1.1);
    }
    box(0.34, 0.08, 1.2, side * 1.02, 0.62, 0, black);
    box(0.07, 0.1, 0.16, side * 1.0, 1.55, -0.62, black);
  }
  box(1.8, 0.58, 0.14, 0, 1.03, 1.84, paint);
  box(1.6, 0.14, 0.18, 0, 1.38, -0.55, black);

  // Panjara va faralar
  box(0.94, 0.45, 0.06, 0, 1.02, -1.9, black);
  for (let i = -3; i <= 3; i++) box(0.055, 0.38, 0.05, i * 0.12, 1.02, -1.93, paint, 0.01);
  const lens = std(0xfff6cf, 0.1, 0.2, { emissive: 0x8a7a40 });
  for (const x of [-0.56, 0.56]) {
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.07, 18).rotateX(Math.PI / 2), chrome, x, 1.08, -1.92);
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 18).rotateX(Math.PI / 2), lens, x, 1.08, -1.93);
    box(0.14, 0.2, 0.05, x * 1.45, 1.08, 1.92, std(0xb01010, 0.3, 0.1, { emissive: 0x400000 }));
  }
  box(2.0, 0.17, 0.18, 0, 0.72, -2.03, black, 0.05);
  box(2.0, 0.17, 0.16, 0, 0.72, 2.0, black, 0.05);

  // Old oyna va xavfsizlik karkasi
  for (const x of [-0.8, 0.8]) tube([x, 1.4, -0.55], [x, 2.08, -0.38], 0.035, black);
  tube([-0.8, 2.08, -0.38], [0.8, 2.08, -0.38], 0.035, black);
  const windscreen = add(new THREE.PlaneGeometry(1.54, 0.62), glass, 0, 1.75, -0.46);
  windscreen.rotation.x = 0.24;
  windscreen.castShadow = false;
  for (const x of [-0.8, 0.8]) {
    tube([x, 1.3, 0.85], [x, 2.14, 0.85], 0.045, black);
    tube([x, 2.14, 0.85], [x, 2.08, -0.38], 0.04, black);
    tube([x, 2.14, 0.85], [x, 1.3, 1.78], 0.04, black);
  }
  tube([-0.8, 2.14, 0.85], [0.8, 2.14, 0.85], 0.045, black);

  // Salon
  for (const x of [-0.42, 0.42]) {
    box(0.6, 0.16, 0.55, x, 0.98, 0.35, seat, 0.07);
    box(0.6, 0.68, 0.14, x, 1.36, 0.66, seat, 0.06).rotation.x = 0.12;
  }
  const wheelRim = add(new THREE.TorusGeometry(0.2, 0.028, 8, 22), black, -0.42, 1.4, -0.3);
  wheelRim.rotation.x = -0.45;
  tube([-0.42, 1.4, -0.3], [-0.42, 1.2, -0.55], 0.025, black);

  // Zaxira g'ildirak
  const tire = new THREE.TorusGeometry(0.36, 0.16, 12, 26);
  add(tire, rubber, 0, 1.2, 2.08);
  add(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 18).rotateX(Math.PI / 2), paint, 0, 1.2, 2.08);

  const wheels = [[-1.1, -1.28], [1.1, -1.28], [-1.1, 1.28], [1.1, 1.28]].map(([x, z]) => {
    const wheel = new THREE.Group();
    wheel.position.set(x, 0.52, z);
    const w = builder(wheel);
    w.add(tire.clone().rotateY(Math.PI / 2), rubber).scale.x = 1.3;
    w.add(new THREE.CylinderGeometry(0.25, 0.25, 0.3, 20).rotateZ(Math.PI / 2), chrome);
    w.add(new THREE.CylinderGeometry(0.09, 0.09, 0.36, 12).rotateZ(Math.PI / 2), black);
    // Protektor
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      w.box(0.38, 0.07, 0.1, 0, Math.cos(a) * 0.5, Math.sin(a) * 0.5, rubber).rotation.x = a;
    }
    group.add(wheel);
    return wheel;
  });
  group.rotation.order = 'YXZ';
  return { group, wheels };
}

// Qurol modellari: stvol -Z tomonga qaraydi.
export function buildAssaultRifle() {
  const group = new THREE.Group();
  const { add, box, tube } = builder(group);
  const metal = std(0x2a2c2e, 0.4, 0.8);
  const polymer = std(0x1b1c1d, 0.65, 0.1);
  const tan = std(0x6d5f45, 0.7, 0.1);

  box(0.062, 0.085, 0.34, 0, 0, 0, metal, 0.012);
  box(0.058, 0.04, 0.3, 0, -0.055, 0.02, polymer, 0.012);
  box(0.066, 0.07, 0.25, 0, -0.002, -0.29, tan, 0.02);
  for (let i = 0; i < 5; i++) box(0.07, 0.02, 0.022, 0, 0, -0.21 - i * 0.043, polymer, 0.004);
  for (let i = 0; i < 16; i++) box(0.03, 0.012, 0.016, 0, 0.05, 0.14 - i * 0.032, metal, 0.002);
  tube([0, 0.008, -0.4], [0, 0.008, -0.6], 0.012, metal);
  tube([0, 0.008, -0.59], [0, 0.008, -0.66], 0.019, polymer);
  // Egik magazin
  add(profile([[-0.1, -0.06], [-0.02, -0.06], [-0.035, -0.17], [-0.085, -0.255], [-0.16, -0.23], [-0.115, -0.16]], 0.036, 0.006), polymer);
  // Dasta va tepki
  add(profile([[0.07, -0.06], [0.13, -0.06], [0.175, -0.19], [0.115, -0.2]], 0.038, 0.008), polymer);
  add(new THREE.TorusGeometry(0.033, 0.005, 6, 14, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI), metal, 0, -0.074, 0.035);
  // Qo'ndoq
  tube([0, 0, 0.16], [0, -0.005, 0.28], 0.018, metal);
  add(profile([[0.22, 0.025], [0.42, 0.03], [0.43, -0.12], [0.37, -0.115], [0.24, -0.035]], 0.045, 0.01), polymer);
  // Nishon
  box(0.044, 0.02, 0.09, 0, 0.065, 0.02, polymer, 0.005);
  for (const x of [-0.022, 0.022]) box(0.008, 0.05, 0.05, x, 0.095, 0.02, polymer, 0.002);
  box(0.052, 0.008, 0.05, 0, 0.12, 0.02, polymer, 0.002);
  add(new THREE.SphereGeometry(0.003, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0, 0.092, 0.02);
  box(0.008, 0.05, 0.012, 0, 0.07, -0.39, metal, 0.002);
  return group;
}

export function buildShotgun(textures) {
  const group = new THREE.Group();
  const { add, box, tube } = builder(group);
  const metal = std(0x25272a, 0.32, 0.85);
  const wood = std(0x7a4a24, 0.55, 0, { roughnessMap: textures.bark.roughnessMap, normalMap: textures.bark.normalMap, normalScale: new THREE.Vector2(0.25, 0.25) });

  box(0.06, 0.088, 0.24, 0, 0, 0.02, metal, 0.016);
  tube([0, 0.022, -0.1], [0, 0.022, -0.6], 0.016, metal);
  tube([0, -0.018, -0.1], [0, -0.018, -0.52], 0.015, metal);
  box(0.062, 0.055, 0.17, 0, -0.022, -0.3, wood, 0.025);
  for (let i = 0; i < 6; i++) box(0.065, 0.058, 0.008, 0, -0.022, -0.24 - i * 0.025, wood, 0.003);
  add(profile([[0.13, 0.035], [0.22, 0.02], [0.45, 0.005], [0.46, -0.14], [0.38, -0.13], [0.2, -0.06], [0.13, -0.045]], 0.05, 0.015), wood);
  add(new THREE.TorusGeometry(0.035, 0.006, 6, 14, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI), metal, 0, -0.045, 0.08);
  add(new THREE.SphereGeometry(0.007, 8, 8), std(0xc9a13b, 0.3, 0.9), 0, 0.045, -0.585);
  return group;
}

// Yelka tomondan kelayotgan qo'l: bilak, yeng uchi, kaft va barmoqlar.
export function buildArm(handPosition, side) {
  const group = new THREE.Group();
  const { add, box } = builder(group);
  const sleeve = std(0x3b4030, 0.95);
  const glove = std(0x1f1d1a, 0.8);
  const hand = new THREE.Vector3(...handPosition);
  const wrist = hand.clone().add(new THREE.Vector3(side * 0.025, -0.028, 0.065));
  const elbow = wrist.clone().add(new THREE.Vector3(side * 0.11, -0.13, 0.27));
  const limb = (from, to, startRadius, endRadius, material) => {
    const mesh = add(new THREE.CylinderGeometry(endRadius, startRadius, from.distanceTo(to), 14), material);
    mesh.position.addVectors(from, to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  };
  limb(elbow, wrist, 0.045, 0.027, sleeve);
  limb(wrist, hand, 0.024, 0.027, glove);
  box(0.055, 0.045, 0.07, hand.x + side * 0.012, hand.y, hand.z, glove, 0.02);
  for (let i = 0; i < 4; i++) box(0.062, 0.012, 0.015, hand.x - side * 0.008, hand.y + 0.018 - i * 0.013, hand.z - 0.028, glove, 0.006);
  return group;
}

export function buildContainer(w, h, d, color, textures) {
  const group = new THREE.Group();
  const { box, tube } = builder(group);
  const clone = (t) => {
    const copy = t.clone();
    copy.repeat.set(Math.max(w, d) / 2.5, h / 2.5);
    return copy;
  };
  const wall = new THREE.MeshStandardMaterial({
    color, map: clone(textures.iron.map), normalMap: clone(textures.iron.normalMap), roughness: 0.6, metalness: 0.3,
  });
  const frame = std(new THREE.Color(color).multiplyScalar(0.55), 0.6, 0.5);
  box(w - 0.12, h - 0.12, d - 0.12, 0, 0, 0, wall, 0.01);
  for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) {
    for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) box(0.14, h, 0.14, x, 0, z, frame);
  }
  for (const y of [-h / 2 + 0.07, h / 2 - 0.07]) {
    for (const z of [-d / 2 + 0.07, d / 2 - 0.07]) box(w, 0.14, 0.14, 0, y, z, frame);
    for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) box(0.14, 0.14, d, x, y, 0, frame);
  }
  // Eshik tayoqlari — qisqa tomonda.
  const long = w > d;
  for (const offset of [-0.7, -0.25, 0.25, 0.7]) {
    const at = (y) => (long ? [w / 2, y, offset * d * 0.5] : [offset * w * 0.5, y, d / 2]);
    tube(at(-h / 2 + 0.15), at(h / 2 - 0.15), 0.025, frame);
  }
  return group;
}
