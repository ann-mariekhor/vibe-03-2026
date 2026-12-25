// Checks database.rules.json against the Firebase emulator. Skipped when it is not running:
//   npx firebase-tools emulators:start --project demo-rps
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const running = await fetch('http://127.0.0.1:9000/.json?ns=demo-rps-default-rtdb').then(() => true, () => false);
const options = { skip: running ? false : 'the emulator is not running' };

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function tokenFor(uid) {
  const time = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'https://securetoken.google.com/demo-rps', aud: 'demo-rps', sub: uid, user_id: uid,
    auth_time: time, iat: time, exp: time + 3600, firebase: { sign_in_provider: 'anonymous', identities: {} },
  };
  return `${encode({ alg: 'none', type: 'JWT' })}.${encode(claims)}.`;
}
async function request(method, uid, path, body) {
  const auth = uid ? `&auth=${tokenFor(uid)}` : '';
  const url = `http://127.0.0.1:9000/${path}.json?ns=demo-rps-default-rtdb${auth}`;
  const response = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return response.ok;
}
const allowed = async (...args) => assert.equal(await request(...args), true, `should be allowed: ${args.slice(0, 3).join(' ')}`);
const denied = async (...args) => assert.equal(await request(...args), false, `should be denied: ${args.slice(0, 3).join(' ')}`);

const letters = Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
const room = `rooms/${letters}`;

before(async () => {
  if (!running) return;
  await allowed('PUT', 'host', room, { host: 'host', version: 1, online: true });
  await allowed('PUT', 'ann', `${room}/phones/ann`, { online: true, name: 'Ann', ask: 1 });
  await allowed('PUT', 'bob', `${room}/phones/bob`, { online: true });
});

test('rooms belong to whoever opened them', options, async () => {
  await denied('PUT', 'eve', `${room}/host`, 'eve');
  await denied('PUT', 'eve', room, { host: 'eve', version: 1 });
  await denied('DELETE', 'ann', room);
  await denied('PUT', 'eve', 'rooms/ZZZZ', { host: 'someone-else', version: 1 });
  await denied('PUT', 'eve', 'rooms/toolong', { host: 'eve', version: 1 });
  await denied('PUT', 'host', `${room}/junk`, 'x');
});

test('nobody can list rooms or read a whole one, except its host', options, async () => {
  await denied('GET', 'eve', 'rooms');
  await denied('GET', 'host', 'rooms');
  await denied('GET', 'ann', room);
  await denied('GET', null, `${room}/host`);
  await allowed('GET', 'host', room);
  await allowed('GET', 'ann', `${room}/host`);
});

test('picks are secret and only yours to make', options, async () => {
  await allowed('PUT', 'ann', `${room}/picks/ann`, { turn: 1, list: 'rp-' });
  await allowed('GET', 'host', `${room}/picks`);
  await allowed('GET', 'ann', `${room}/picks/ann`);
  await denied('GET', 'bob', `${room}/picks/ann`);
  await denied('GET', 'bob', `${room}/picks`);
  await denied('PUT', 'bob', `${room}/picks/ann`, { turn: 1, list: 'sss' });
  await denied('PUT', 'eve', `${room}/picks/eve`, { turn: 1, list: 'r' }); // never joined the room
  await denied('PUT', 'ann', `${room}/picks/ann`, { turn: 1, list: 'rock' });
  await denied('PUT', 'ann', `${room}/picks/ann`, { turn: 1, list: 'rrrrrrrrrr' });
  await denied('PUT', 'ann', `${room}/picks/ann`, { turn: 1, list: 'r', extra: true });
});

test('views are written by the host and read by one phone', options, async () => {
  await allowed('PATCH', 'host', `${room}/views`, { ann: '{}', bob: '{}' });
  await allowed('GET', 'ann', `${room}/views/ann`);
  await denied('GET', 'bob', `${room}/views/ann`);
  await denied('PUT', 'ann', `${room}/views/ann`, '{"status":"champion"}');
});

test('a phone can only describe itself, briefly', options, async () => {
  await denied('PUT', 'bob', `${room}/phones/ann`, { online: false });
  await denied('GET', 'bob', `${room}/phones/ann`);
  await denied('PUT', 'ann', `${room}/phones/ann`, { online: true, name: 'x'.repeat(41) });
  await denied('PUT', 'ann', `${room}/phones/ann`, { online: true, admin: true });
  await denied('PUT', 'ann', 'rooms/QQQQ/phones/ann', { online: true }); // no such room
});

test('closing a room deletes everything in it', options, async () => {
  await allowed('DELETE', 'host', room);
  await denied('PUT', 'ann', `${room}/phones/ann`, { online: true });
});
