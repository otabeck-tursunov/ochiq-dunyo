import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = `${import.meta.env.BASE_URL}assets/`;
const MODELS = {
  rifle: 'bolt_action_rifle_7_62',
  pistol: 'service_pistol',
  rockA: 'rock_07',
  rockB: 'rock_09',
  barrel: 'Barrel_01',
  crate: 'wooden_military_crate',
  barrier: 'concrete_road_barrier_02',
};
const TEXTURES = {
  grass: 'aerial_grass_rock',
  forest: 'forrest_ground_01',
  sand: 'coast_sand_01',
  rock: 'rock_face_03',
  bark: 'pine_bark',
  rust: 'rusty_metal_02',
  iron: 'corrugated_iron_02',
};

export async function loadAssets(onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_, loaded, total) => onProgress(loaded / total);
  const gltf = new GLTFLoader(manager);
  const images = new THREE.TextureLoader(manager);
  const assets = { models: {}, textures: {} };

  const image = async (url, color) => {
    const texture = await images.loadAsync(url);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };

  await Promise.all([
    ...Object.entries(MODELS).map(async ([key, id]) => {
      assets.models[key] = (await gltf.loadAsync(`${BASE}models/${id}/${id}.gltf`)).scene;
    }),
    ...Object.entries(TEXTURES).map(async ([key, id]) => {
      const dir = `${BASE}textures/${id}/`;
      const [map, normalMap, roughnessMap] = await Promise.all([
        image(`${dir}color.jpg`, true),
        image(`${dir}normal.jpg`),
        image(`${dir}rough.jpg`),
      ]);
      assets.textures[key] = { map, normalMap, roughnessMap };
    }),
    gltf.loadAsync(`${BASE}models/soldier/Soldier.glb`).then((result) => {
      assets.soldier = result;
    }),
    new HDRLoader(manager).loadAsync(`${BASE}sky.hdr`).then((texture) => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      assets.sky = texture;
    }),
  ]);
  return assets;
}

// Modeldagi hamma qismlarga soya yoqadi.
export function withShadows(object) {
  object.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return object;
}
