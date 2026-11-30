// O'yin serveri: yig'ilgan o'yinni (dist) tarqatadi va /ws orqali multiplayerni boshqaradi.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, gzip, constants } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TICK = 1 / 15;
const MAX_ROOMS = 50;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream',
};

const compressors = {
  br: (data) => promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: promisify(gzip),
};
const cache = new Map(); // fayl -> o'qilgan va siqilgan nusxalar

async function load(file) {
  const info = await stat(file);
  if (!info.isFile()) throw new Error('fayl emas');
  let entry = cache.get(file);
  if (!entry || entry.mtime !== info.mtimeMs) {
    const data = await readFile(file);
    const hash = createHash('sha1').update(data).digest('base64url');
    entry = { mtime: info.mtimeMs, data, hash, packed: {} };
    cache.set(file, entry);
  }
  return entry;
}

// Vite nomiga xesh qo'shgan fayllar hech qachon o'zgarmaydi; qolgan resurslar 30 kun saqlanadi.
function cacheControl(file) {
  if (file.endsWith('.html')) return 'no-cache';
  if (/[\\/]assets[\\/]index-[\w-]{8}\.(js|css)$/.test(file)) return 'public, max-age=31536000, immutable';
  return 'public, max-age=2592000';
}

async function serveFile(request, response) {
  try {
    const url = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const file = path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST + path.sep)) throw new Error('tashqarida');
    const entry = await load(file);

    const accepted = String(request.headers['accept-encoding'] ?? '');
    // JPG allaqachon siqilgan.
    const encoding = path.extname(file) === '.jpg' ? null : ['br', 'gzip'].find((e) => accepted.includes(e));
    const etag = `"${entry.hash}${encoding ? `-${encoding}` : ''}"`;
    const headers = {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': cacheControl(file),
      ETag: etag,
      Vary: 'Accept-Encoding',
    };
    if (request.headers['if-none-match'] === etag) {
      response.writeHead(304, headers).end();
      return;
    }
    let body = entry.data;
    if (encoding) {
      body = await (entry.packed[encoding] ??= compressors[encoding](entry.data));
      headers['Content-Encoding'] = encoding;
    }
    headers['Content-Length'] = body.length;
    response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end('Topilmadi');
  }
}

export function startServer(port) {
  const rooms = new Map();
  const http = createServer(serveFile);
  const sockets = new WebSocketServer({
    server: http,
    path: '/ws',
    maxPayload: 16384,
    perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3 }, concurrencyLimit: 4 },
  });

  sockets.on('connection', (socket) => {
    let room = null;
    let code = '';
    let id = null;
    let count = 0;
    let since = Date.now();
    const send = (message) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
    };

    socket.on('error', () => {});
    socket.on('message', (raw) => {
      // Sekundiga juda ko'p xabar yuborgan ulanish uziladi.
      if (Date.now() - since > 1000) {
        since = Date.now();
        count = 0;
      }
      if (++count > 120) return socket.close(1008, 'juda ko\'p xabar');

      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }
      if (room) return room.message(id, data);
      if (data?.t !== 'join') return;
      code = String(data.room ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ASOSIY';
      if (!rooms.has(code) && rooms.size >= MAX_ROOMS) return send({ t: 'full' });
      const target = rooms.get(code) ?? new Room(data.mode);
      id = target.join(data.name, send);
      if (id === null) return send({ t: 'full' });
      rooms.set(code, target);
      room = target;
    });
    socket.on('close', () => {
      if (!room) return;
      room.leave(id);
      if (room.empty) rooms.delete(code);
    });
  });

  const timer = setInterval(() => {
    for (const room of rooms.values()) room.tick(TICK);
  }, TICK * 1000);

  http.listen(port);
  return {
    http,
    close: () => {
      clearInterval(timer);
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      http.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  startServer(port);
  console.log(`Server tayyor: http://localhost:${port}`);
}
