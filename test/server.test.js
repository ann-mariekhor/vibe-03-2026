// Plays a whole tournament over real sockets against a real server, only faster.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { networkInterfaces } from 'node:os';
import { WebSocket } from 'ws';

const PORT = 3917;
const KEY = 'test-key';
const base = `localhost:${PORT}`;
let server;

before(async () => {
  server = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT, HOST_KEY: KEY, SECONDS_PER_ROUND: '0.15', SECONDS_PER_QUEUE: '0.15', SHAKE_MS: '30', REVEAL_MS: '30' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(server.stdout, 'data');
});
after(() => server.kill());

async function client(path, onState) {
  const socket = new WebSocket(`ws://${base}/ws${path}`);
  const self = { socket, state: null, token: null, messages: [], send: (type, data) => socket.send(JSON.stringify({ type, ...data })) };
  socket.on('message', (raw) => {
    const message = JSON.parse(raw);
    self.messages.push(message.type);
    if (message.type === 'welcome') self.token = message.token;
    if (message.type === 'state') { self.state = message.state; onState?.(self); }
  });
  await once(socket, 'open');
  return self;
}

async function until(check, what) {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  assert.fail(`Timed out waiting for ${what}`);
}

async function phone(token) {
  const self = await client('', ({ state, send }) => {
    if (state.phase === 'picking' && state.status === 'playing' && !state.picks.length) {
      const any = () => ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)];
      send('pick', { picks: Array.from({ length: state.queueLength }, any) });
    }
  });
  self.send('hello', { token });
  await until(() => self.state, 'first state');
  return self;
}

test('a full game over sockets', async () => {
  const host = await client('?role=host');
  const phones = [];
  for (let i = 0; i < 7; i++) phones.push(await phone());
  phones.forEach((p, i) => p.send('join', { name: `P${i}` }));
  await until(() => host.state.players.length === 7, 'seven players');

  host.send('start');
  await until(() => host.messages.includes('error'), 'the odd number to be refused');
  assert.equal(host.state.phase, 'lobby');

  // The same device opening a second tab replaces the first one.
  const again = await phone(phones[0].token);
  assert.equal(again.state.me.name, 'P0');
  await until(() => phones[0].messages.includes('superseded'), 'the old tab to close');
  phones[0] = again;
  assert.equal(host.state.players.length, 7);

  // A dropped phone shows as away and gets its place back.
  phones[1].socket.close();
  await until(() => host.state.players.some((p) => !p.online), 'the phone to show as away');
  phones[1] = await phone(phones[1].token);
  assert.equal(phones[1].state.me.name, 'P1');

  host.send('remove', { id: phones[6].state.me.id });
  await until(() => phones[6].state.blocker === 'removed', 'the removal');
  host.send('start');
  await until(() => host.state.phase === 'pairing', 'the pairing');

  // Players cannot run the game.
  phones[2].send('startRound');
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.equal(host.state.phase, 'pairing');

  // Set one is queued, and every later set goes round by round.
  host.send('configure', { mode: 'queue', roundsPerSet: 5 });
  await until(() => phones[2].state.config.mode === 'queue', 'the new settings');

  for (let step = 0; host.state.phase !== 'champion'; step++) {
    assert.ok(step < 200, 'the game should finish');
    const { phase, order, allDecided, setNo, round } = host.state;
    if (setNo === 2 && host.state.config.mode === 'queue') {
      host.send('configure', { mode: 'live', roundsPerSet: 3 });
      await until(() => host.state.config.mode === 'live', 'the switch back');
    } else if (phase === 'pairing' && order.length % 2) {
      host.send('sitOutRandom');
      await until(() => host.state.order.length % 2 === 0, 'the sit-out');
    } else if (phase === 'reveal' && allDecided) {
      host.send('nextSet');
      await until(() => host.state.phase !== 'reveal', 'the next set');
    } else {
      host.send('startRound');
      await until(() => host.state.phase === 'reveal' && !host.state.autoplay && (host.state.round !== round || host.state.setNo !== setNo), 'the reveal');
    }
  }
  assert.equal(phones.filter((p) => p.state.status === 'champion').length, 1);

  host.send('endGame');
  await until(() => host.state.phase === 'lobby', 'the lobby');
  assert.equal(host.state.players.length, 6);
  [host, ...phones].forEach((c) => c.socket.close());
});

test('only this computer, or someone with the key, can host', async () => {
  assert.equal((await fetch(`http://${base}/host`)).status, 200);
  const lan = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (!lan) return;
  const page = `http://${lan.address}:${PORT}`;
  assert.equal((await fetch(`${page}/`)).status, 200);
  assert.equal((await fetch(`${page}/host`)).status, 403);
  assert.equal((await fetch(`${page}/host?key=${KEY}`)).status, 200);
  const sneaky = new WebSocket(`ws://${lan.address}:${PORT}/ws?role=host`);
  const [code] = await once(sneaky, 'close');
  assert.equal(code, 4003);
});

test('other files are not served', async () => {
  for (const path of ['/package.json', '/../package.json', '/src/server.js', '/constructor']) {
    assert.equal((await fetch(`http://${base}${path}`)).status, 404, path);
  }
});

test('a full room joining at once does not swamp the server', async () => {
  const host = await client('?role=host');
  await until(() => host.state, 'the lobby');
  // Start from an empty lobby with room for everyone.
  for (const p of host.state.players) host.send('remove', { id: p.id });
  host.send('setMaxPlayers', { value: 64 });
  await until(() => host.state.players.length === 0 && host.state.config.maxPlayers === 64, 'an empty lobby');

  // Impatient phones: they ask again on every update until they are in.
  const phones = await Promise.all(Array.from({ length: 64 }, (_, i) => (
    client('', ({ state, send }) => { if (!state.me) send('join', { name: `Crowd ${i}` }); }))));
  const started = Date.now();
  for (const p of phones) p.send('hello');
  await until(() => phones.every((p) => p.state?.me), 'all 64 to get in');
  const updates = phones[0].messages.length;
  assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`);
  assert.ok(updates < 100, `one phone got ${updates} updates`);
  [host, ...phones].forEach((c) => c.socket.terminate());
});
