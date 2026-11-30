// Bepul resurslarni public/assets papkasiga yuklaydi: node scripts/download-assets.mjs
// Manbalar: Poly Haven (CC0) va three.js misollari (Soldier.glb).
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');
const MODELS = ['bolt_action_rifle_7_62', 'service_pistol', 'rock_07', 'rock_09', 'Barrel_01', 'wooden_military_crate', 'concrete_road_barrier_02'];
const TEXTURES = ['aerial_grass_rock', 'forrest_ground_01', 'coast_sand_01', 'rock_face_03', 'pine_bark', 'rusty_metal_02', 'corrugated_iron_02'];
const SKY = 'kloofendal_48d_partly_cloudy_puresky';
const SOLDIER = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb';
const HOSTS = ['dl.polyhaven.org', 'raw.githubusercontent.com'];

const headers = { 'User-Agent': 'generic-client/1.0' };
const api = async (route) => (await fetch(`https://api.polyhaven.com/${route}`, { headers })).json();
let total = 0;

async function download(url, relative) {
  if (!HOSTS.includes(new URL(url).hostname)) throw new Error(`Kutilmagan manzil: ${url}`);
  const target = path.resolve(OUT, relative);
  if (!target.startsWith(path.resolve(OUT) + path.sep)) throw new Error(`Noto'g'ri yo'l: ${relative}`);
  const existing = await stat(target).catch(() => null);
  if (existing) {
    total += existing.size;
    return;
  }
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
  total += data.length;
}

// "soldier" argumenti: faqat repozitoriyga qo'shilmagan askar modelini yuklaydi.
const soldierOnly = process.argv[2] === 'soldier';

for (const id of soldierOnly ? [] : MODELS) {
  const { gltf } = (await api(`files/${id}`)).gltf['1k'];
  await download(gltf.url, `models/${id}/${id}.gltf`);
  for (const [name, file] of Object.entries(gltf.include)) await download(file.url, `models/${id}/${name}`);
  console.log('model', id);
}
for (const id of soldierOnly ? [] : TEXTURES) {
  const files = await api(`files/${id}`);
  for (const [key, name] of [['Diffuse', 'color'], ['nor_gl', 'normal'], ['Rough', 'rough']]) {
    await download(files[key]['1k'].jpg.url, `textures/${id}/${name}.jpg`);
  }
  console.log('texture', id);
}
if (!soldierOnly) await download((await api(`files/${SKY}`)).hdri['2k'].hdr.url, 'sky.hdr');
await download(SOLDIER, 'models/soldier/Soldier.glb');
console.log(`Tayyor: ${(total / 1048576).toFixed(1)} MB`);
