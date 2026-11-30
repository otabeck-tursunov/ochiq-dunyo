import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bir nechta teksturani vaznlar bo'yicha aralashtiradigan yer materiali.
export function terrainMaterial(textures, simple = false) {
  const { grass, forest, sand, rock } = textures;
  const normalMap = forest.normalMap.clone();
  normalMap.repeat.set(150, 150);
  const material = simple
    ? new THREE.MeshLambertMaterial({ map: grass.map })
    : new THREE.MeshStandardMaterial({ map: grass.map, normalMap, roughness: 0.95, envMapIntensity: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.forestMap = { value: forest.map };
    shader.uniforms.sandMap = { value: sand.map };
    shader.uniforms.rockMap = { value: rock.map };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 blend;\nvarying vec3 vBlend;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = blend;\nvGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D forestMap;\nuniform sampler2D sandMap;\nuniform sampler2D rockMap;\nvarying vec3 vBlend;\nvarying vec2 vGround;',
      )
      .replace(
        '#include <map_fragment>',
        `
        vec3 ground = texture2D(map, vGround / 9.0).rgb * vec3(0.85, 1.05, 0.7);
        ground = mix(ground, texture2D(forestMap, vGround / 4.0).rgb, vBlend.x);
        ground = mix(ground, texture2D(rockMap, vGround / 8.0).rgb, vBlend.z);
        ground = mix(ground, texture2D(sandMap, vGround / 4.0).rgb, vBlend.y);
        // Katta dog'lar takrorlanish sezilmasligi uchun.
        float tone = texture2D(map, vGround / 97.0).g;
        diffuseColor.rgb *= ground * (0.75 + tone * 1.2);
        `,
      );
  };
  return material;
}

// Suv uchun to'lqinli normal xaritasi (kod bilan yaratiladi).
function waveNormals(size = 256) {
  const waves = [[3, 1, 1], [-2, 4, 0.7], [7, -5, 0.35], [11, 9, 0.2], [-17, 6, 0.12]];
  const data = new Uint8Array(size * size * 4);
  const n = new THREE.Vector3();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const [a, b, amp] of waves) {
        const c = Math.cos(((a * x + b * y) / size) * Math.PI * 2) * amp;
        dx += c * a;
        dy += c * b;
      }
      n.set(-dx * 0.05, -dy * 0.05, 1).normalize();
      data.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createWater(level, simple = false) {
  if (simple) {
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ color: 0x2a6478 }));
    flat.rotation.x = -Math.PI / 2;
    flat.position.y = level;
    flat.userData.update = () => {};
    return flat;
  }
  const normalMap = waveNormals();
  normalMap.repeat.set(180, 180);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 3000),
    new THREE.MeshStandardMaterial({
      color: 0x16414d, normalMap, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.88,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = level;
  water.userData.update = (time) => normalMap.offset.set(time * 0.11, time * 0.07);
  return water;
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Ignabargli shox rasmi: o'rtada novda, ikki tomonda ignalar.
function branchTexture() {
  return canvasTexture(256, 256, (ctx) => {
    ctx.lineCap = 'round';
    const needles = (x, y, length, angle) => {
      for (let i = 0; i < length; i += 3) {
        const px = x + Math.cos(angle) * i;
        const py = y + Math.sin(angle) * i;
        for (const side of [-1, 1]) {
          const a = angle + side * (0.7 + Math.random() * 0.5);
          const l = 10 + Math.random() * 12;
          ctx.strokeStyle = `hsl(${95 + Math.random() * 30}, ${35 + Math.random() * 20}%, ${18 + Math.random() * 20}%)`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#4a3520';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    };
    needles(0, 128, 236, 0);
    for (let x = 18; x < 200; x += 28) {
      const length = (230 - x) * 0.5;
      needles(x, 128, length, -0.65);
      needles(x + 10, 128, length, 0.65);
    }
  });
}

// Qarag'ay: tana va qavat-qavat shoxlar.
function pineGeometry(random, light) {
  const trunk = new THREE.CylinderGeometry(0.05, 0.34, 9, light ? 5 : 8, light ? 1 : 4).translate(0, 4.5, 0);
  const uv = trunk.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 5);

  const branches = [];
  const tiers = light ? 8 : 13;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1);
    const y = 1.9 + k * 7;
    const length = 2.7 * (1 - k) + 0.55;
    const count = light ? 5 : 7;
    for (let i = 0; i < count; i++) {
      // Yengil variantda shoxlar kattaroq, lekin kamroq.
      const branch = new THREE.PlaneGeometry(length, length * (light ? 1.15 : 0.8), light ? 1 : 2, 1);
      branch.translate(length / 2, 0, 0);
      // Uchi pastga egilgan.
      const p = branch.attributes.position;
      for (let v = 0; v < p.count; v++) p.setZ(v, -((p.getX(v) / length) ** 2) * length * 0.22);
      branch.rotateX(-Math.PI / 2 + (random() - 0.5) * 0.5);
      branch.rotateZ(-0.12 + random() * 0.2);
      branch.rotateY((i / count) * Math.PI * 2 + t * 0.9 + random() * 0.4);
      branch.translate(0, y + (random() - 0.5) * 0.35, 0);
      branches.push(branch);
    }
  }
  for (const turn of [0, Math.PI / 2]) {
    branches.push(new THREE.PlaneGeometry(1.8, 1).rotateZ(Math.PI / 2).rotateY(turn).translate(0, 9.2, 0));
  }
  const crown = mergeGeometries(branches);
  // Normallar tashqariga qaraydi — yoritish yumshoq chiqadi.
  const p = crown.attributes.position;
  const normal = crown.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.set(p.getX(i), 1.1, p.getZ(i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return { trunk, crown };
}

export function treeKinds(textures, random, light = false) {
  const bark = new THREE.MeshStandardMaterial({ ...textures.bark, roughness: 1 });
  const leaves = new THREE.MeshLambertMaterial({ map: branchTexture(), alphaTest: 0.4, side: THREE.DoubleSide });
  // Ikki tomonli kartada orqa yuzning normalini ag'darmaymiz.
  leaves.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
  };
  return [0, 1, 2].map(() => {
    const { trunk, crown } = pineGeometry(random, light);
    return [
      { geometry: trunk, material: bark },
      { geometry: crown, material: leaves },
    ];
  });
}

// Obyektlarni kataklarga bo'lib instansiyalaydi: ko'rinmayotgan katak chizilmaydi.
export function chunkedInstances(scene, parts, matrices, cell = 100) {
  const cells = new Map();
  for (const m of matrices) {
    const key = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(m);
  }
  for (const list of cells.values()) {
    for (const { geometry, material } of parts) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }
}

function tuftGeometry() {
  const positions = [];
  const colors = [];
  const normals = [];
  for (let i = 0; i < 7; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.28;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const h = 0.22 + Math.random() * 0.3;
    const w = 0.022;
    const lean = (Math.random() - 0.5) * 0.25;
    const sx = -Math.sin(angle) * w;
    const sz = Math.cos(angle) * w;
    positions.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + lean, h, z + lean);
    colors.push(0.07, 0.11, 0.025, 0.07, 0.11, 0.025, 0.32, 0.4, 0.1);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

// O'yinchi atrofidagi o't-o'lan. Joylashuv katakka bog'liq, shuning uchun sakramaydi.
export function createGrass(scene, heightAt, allowed, radius = 42) {
  if (!radius) return () => {};
  const SPACING = 0.75;
  const RADIUS = radius;
  const time = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
        transformed.x += sin(windTime * 1.8 + phase) * position.y * position.y * 0.45;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
  };
  const side = Math.ceil((RADIUS * 2) / SPACING);
  const mesh = new THREE.InstancedMesh(tuftGeometry(), material, side * side);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const dummy = new THREE.Object3D();
  const hash = (a, b) => {
    const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  let lastX = Infinity;
  let lastZ = Infinity;
  return (elapsed, center) => {
    time.value = elapsed;
    if (Math.hypot(center.x - lastX, center.z - lastZ) < 5) return;
    lastX = center.x;
    lastZ = center.z;
    const x0 = Math.floor((center.x - RADIUS) / SPACING);
    const z0 = Math.floor((center.z - RADIUS) / SPACING);
    let count = 0;
    for (let i = 0; i < side; i++) {
      for (let j = 0; j < side; j++) {
        const gx = x0 + i;
        const gz = z0 + j;
        const x = (gx + hash(gx, gz)) * SPACING;
        const z = (gz + hash(gz, gx)) * SPACING;
        const d = Math.hypot(x - center.x, z - center.z);
        if (d > RADIUS) continue;
        const y = heightAt(x, z);
        if (!allowed(x, z, y)) continue;
        // Chetlarda sekin kichrayadi.
        const fade = Math.min(1, (RADIUS - d) / 12);
        dummy.position.set(x, y - 0.03, z);
        dummy.rotation.y = hash(gx + 3, gz) * 6.28;
        dummy.scale.setScalar((0.7 + hash(gx, gz + 7) * 0.7) * fade);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  };
}
