import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, SCORE_LIMIT, MAX_PLAYERS } from '../server/room.js';
import { startServer } from '../server/server.js';

function setup() {
  const room = new Room();
  const inbox = [[], []];
  const ids = inbox.map((box, i) => room.join(`p${i}`, (m) => box.push(m)));
  const [a, b] = ids.map((id) => room.players.get(id));
  Object.assign(a, { x: 0, z: 0 });
  Object.assign(b, { x: 10, z: 0 });
  room.tick(3); // tirilish himoyasi tugaydi
  const hit = (extra) => room.message(a.id, { t: 'hit', target: b.id, weapon: 2, body: 1, head: 0, ...extra });
  return { room, a, b, inbox, hit };
}

test('snayper o\'ldiradi, hisob yoziladi va raqib tiriladi', () => {
  const { room, a, b, inbox, hit } = setup();
  hit();
  assert.equal(b.alive, false);
  assert.equal(a.kills, 1);
  assert.equal(b.deaths, 1);
  room.tick(3.1);
  assert.equal(b.alive, true);
  assert.equal(b.hp, 100);
  assert.ok(inbox[1].some((m) => m.t === 'spawn'));
});

test('juda tez otish va noto\'g\'ri qiymatlar rad etiladi', () => {
  const { b, hit } = setup();
  for (let i = 0; i < 20; i++) hit({ weapon: 0 });
  assert.equal(b.hp, 100 - 22 * 3);
  hit({ weapon: 3, body: 50 });
  hit({ weapon: 99 });
  hit({ car: true }); // mashinada emas
  assert.equal(b.hp, 100 - 22 * 3);
});

test('hisob chegarasida o\'yin tugaydi va qayta boshlanadi', () => {
  const { room, a, inbox, hit } = setup();
  a.kills = SCORE_LIMIT - 1;
  hit();
  assert.ok(inbox[0].some((m) => m.t === 'over' && m.winner === a.id));
  room.tick(9);
  assert.equal(a.kills, 0);
});

test('band jipga ikkinchi o\'yinchi o\'tira olmaydi', () => {
  const { room, a, b, inbox } = setup();
  room.message(a.id, { t: 'state', car: 0 });
  room.message(b.id, { t: 'state', car: 0 });
  assert.equal(a.car, 0);
  assert.equal(b.car, null);
  assert.ok(inbox[1].some((m) => m.t === 'eject'));
});

test('o\'tirish, yotish va mo\'ralash holati boshqalarga yetadi', () => {
  const { room, a, inbox } = setup();
  room.message(a.id, { t: 'state', stance: 2, lean: -5 });
  room.tick(0.1);
  const row = inbox[1].filter((m) => m.t === 'snap').pop().players.find((p) => p[0] === a.id);
  assert.deepEqual(row.slice(11), [2, -1]);
  room.message(a.id, { t: 'state', stance: 9 });
  assert.equal(a.stance, 0);
});

test('o\'ljani faqat bitta o\'yinchi oladi va u keyin qaytadi', () => {
  const { room, a, b, inbox } = setup();
  room.message(a.id, { t: 'take', i: 7 });
  room.message(b.id, { t: 'take', i: 7 });
  assert.deepEqual(inbox[1].filter((m) => m.t === 'taken'), [{ t: 'taken', i: 7, by: a.id }]);
  room.tick(91);
  assert.ok(inbox[0].some((m) => m.t === 'returned' && m.i === 7));
});

test('tashlangan qurolni boshqa o\'yinchi oladi; uzoqqa tashlab bo\'lmaydi', () => {
  const { room, a, b, inbox } = setup();
  room.message(a.id, { t: 'drop', item: { id: 4, amount: 999, x: 1, y: 1, z: 0 } });
  room.message(a.id, { t: 'drop', item: { id: 4, amount: 5, x: 300, y: 1, z: 0 } });
  const drops = inbox[1].filter((m) => m.t === 'dropped');
  assert.equal(drops.length, 1);
  assert.equal(drops[0].item.amount, 30);
  room.message(b.id, { t: 'take', i: drops[0].item.i });
  room.message(a.id, { t: 'take', i: drops[0].item.i });
  assert.equal(inbox[0].filter((m) => m.t === 'taken').length, 1);
});

test('arena: maydon ichida tiriladi, o\'q ta\'sir qiladi, jip yo\'q, o\'lja tez qaytadi', () => {
  const room = new Room('arena');
  const inbox = [];
  const a = room.players.get(room.join('a', (m) => inbox.push(m)));
  const b = room.players.get(room.join('b', () => {}));
  assert.ok(a.z > 330 && b.z > 330);
  assert.equal(inbox.find((m) => m.t === 'welcome').limit, 20);
  room.tick(3);
  room.message(a.id, { t: 'state', x: a.x, z: a.z, car: 0 });
  assert.equal(a.car, null);
  room.message(a.id, { t: 'hit', target: b.id, weapon: 2, body: 1, head: 0 });
  assert.equal(a.kills, 1);
  room.message(a.id, { t: 'take', i: 3 });
  room.tick(21);
  assert.ok(inbox.some((m) => m.t === 'returned' && m.i === 3));
  assert.ok(b.z > 330);
});

test('arena: ikki jamoa teng bo\'linadi, sherikka o\'q o\'tmaydi, jamoa hisobi g\'olibni belgilaydi', () => {
  const room = new Room('arena');
  const inbox = [];
  const players = [0, 1, 2, 3].map((i) => room.players.get(room.join(`p${i}`, i === 0 ? (m) => inbox.push(m) : () => {})));
  assert.deepEqual(players.map((p) => p.team), [0, 1, 0, 1]);
  // Har jamoa o'z tomonida paydo bo'ladi.
  assert.ok(players[0].z < 362 && players[1].z > 362);
  room.tick(3);
  const [a, b, mate] = players;
  const shoot = (target) => room.message(a.id, { t: 'hit', target: target.id, weapon: 2, body: 1, head: 0 });
  Object.assign(mate, { x: a.x + 1, z: a.z });
  shoot(mate);
  assert.equal(mate.hp, 100);
  room.teamScore[0] = 19;
  shoot(b);
  assert.ok(inbox.some((m) => m.t === 'over' && m.team === 0));
  room.tick(9);
  assert.deepEqual(room.teamScore, [0, 0]);
});

test('xona to\'lganda yangi o\'yinchi qo\'shilmaydi', () => {
  const room = new Room();
  for (let i = 0; i < MAX_PLAYERS; i++) room.join('x', () => {});
  assert.equal(room.join('y', () => {}), null);
});

test('haqiqiy WebSocket: ikki o\'yinchi bir-birini ko\'radi', async () => {
  const server = startServer(0);
  await new Promise((resolve) => server.http.once('listening', resolve));
  const url = `ws://localhost:${server.http.address().port}/ws`;
  const connect = (name) =>
    new Promise((resolve) => {
      const socket = new WebSocket(url);
      socket.onopen = () => socket.send(JSON.stringify({ t: 'join', name, room: 'test' }));
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.t === 'scores') socket.names = message.list.map((p) => p.name);
        if (message.t === 'snap' && message.players.length === 2) resolve({ socket, message });
      };
    });
  try {
    const [first, second] = await Promise.all([connect('Bir'), connect('Ikki')]);
    assert.deepEqual([...first.socket.names].sort(), ['Bir', 'Ikki']);
    assert.equal(first.message.players[0].length, 13);
    first.socket.close();
    second.socket.close();
    const response = await fetch(`http://localhost:${server.http.address().port}/..%2fpackage.json`);
    assert.equal(response.status, 404);

    const base = `http://localhost:${server.http.address().port}`;
    const page = await fetch(`${base}/`, { headers: { 'accept-encoding': 'gzip' } });
    if (page.status === 200) {
      // dist yig'ilgan bo'lsa: siqish va 304 javobi.
      assert.equal(page.headers.get('content-encoding'), 'gzip');
      const again = await fetch(`${base}/`, { headers: { 'accept-encoding': 'gzip', 'if-none-match': page.headers.get('etag') } });
      assert.equal(again.status, 304);
    }
  } finally {
    server.close();
  }
});

function coop() {
  const room = new Room('coop');
  const inbox = [[], []];
  const ids = inbox.map((box, i) => room.join(`p${i}`, (m) => box.push(m)));
  const [host, mate] = ids.map((id) => room.players.get(id));
  room.tick(3);
  const got = (i, type) => inbox[i].filter((m) => m.t === type);
  return { room, host, mate, got };
}

test('co-op: dunyoni faqat host tarqatadi, sherik zarbasi hostga boradi', () => {
  const { room, host, mate, got } = coop();
  room.message(mate.id, { t: 'world', w: {} });
  assert.equal(got(0, 'world').length, 0);
  room.message(host.id, { t: 'world', w: {} });
  assert.equal(got(1, 'world').length, 1);
  room.message(mate.id, { t: 'enemyHit', i: 3, damage: 110 });
  assert.deepEqual(got(0, 'enemyHit'), [{ t: 'enemyHit', i: 3, damage: 110 }]);
});

test('co-op: o\'yinchilar bir-birini yarador qila olmaydi, dushman o\'qi qiladi', () => {
  const { room, host, mate } = coop();
  room.message(mate.id, { t: 'hit', target: host.id, weapon: 2, body: 1, head: 0 });
  assert.equal(host.hp, 100);
  room.message(mate.id, { t: 'enemyShot', target: host.id, damage: 10 });
  assert.equal(host.hp, 100);
  for (let i = 0; i < 10; i++) room.message(host.id, { t: 'enemyShot', target: mate.id, damage: 15 });
  assert.equal(mate.alive, false);
  room.tick(5.1);
  assert.equal(mate.alive, true);
});

test('co-op: host chiqsa sherik host bo\'ladi, g\'alabadan keyin qayta boshlanadi', () => {
  const { room, host, mate, got } = coop();
  room.leave(host.id);
  assert.equal(room.host, mate.id);
  assert.equal(got(1, 'host').length, 1);
  room.message(mate.id, { t: 'victory' });
  assert.equal(got(1, 'over').length, 1);
  room.tick(12.1);
  assert.equal(got(1, 'reset').length, 1);
});
