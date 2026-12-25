import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Referee } from '../js/referee.js';
import { packPicks, unpackPicks } from '../js/rules.js';

const tick = (ms = 40) => new Promise((resolve) => { setTimeout(resolve, ms); });

function setup(saved = null) {
  const out = { views: {}, writes: 0, saved: null, state: null };
  const referee = new Referee({
    saved,
    now: Date.now,
    publish(changes) {
      out.writes += Object.keys(changes).length;
      for (const [uid, view] of Object.entries(changes)) out.views[uid] = JSON.parse(view);
    },
    onState: (state) => { out.state = state; },
    save: (data) => { out.saved = JSON.stringify(data); },
  });
  return { referee, out };
}
const join = (referee, uid, name = uid, ask = 1) => referee.phone(uid, { online: true, name, ask });

test('picks survive the trip as letters', () => {
  const picks = ['rock', null, 'scissors', 'paper'];
  assert.equal(packPicks(picks), 'r-sp');
  assert.deepEqual(unpackPicks('r-sp'), picks);
});

test('a phone sees the lobby, joins once and only hears about changes', async () => {
  const { referee, out } = setup();
  referee.phone('ann', { online: true });
  await tick();
  assert.equal(out.views.ann.me, null);
  join(referee, 'ann', 'Greta');
  await tick();
  assert.equal(out.views.ann.me.name, 'Greta');
  const { writes } = out;
  join(referee, 'ann', 'Greta');
  await tick();
  assert.equal(out.writes, writes);
});

test('a removed phone cannot get back in by replaying its request', async () => {
  const { referee, out } = setup();
  join(referee, 'ann');
  await tick();
  referee.act('remove', { id: out.state.players[0].id });
  referee.act('unblock', { id: out.state.players[0].id });
  join(referee, 'ann'); // the same request again, as after a host reload
  await tick();
  assert.equal(out.state.players.length, 0);
  join(referee, 'ann', 'ann', 2);
  await tick();
  assert.equal(out.state.players.length, 1);
});

test('the rules come back as a message, not a crash', () => {
  const { referee } = setup();
  assert.match(referee.act('start'), /at least two/);
  referee.stop();
});

test('late and foreign picks are ignored, and views never leak a pick', async () => {
  const { referee, out } = setup();
  ['a', 'b'].forEach((uid) => join(referee, uid));
  referee.act('start');
  referee.act('startRound');
  const { turn } = referee.game;
  referee.pick('a', { turn, list: 's' });
  referee.pick('b', { turn: turn - 1, list: 'r' });
  referee.pick('stranger', { turn, list: 'r' });
  await tick();
  assert.deepEqual(out.views.a.picks, ['scissors']);
  assert.deepEqual(out.views.b.picks, []);
  assert.doesNotMatch(JSON.stringify(out.views.b), /scissors/);
  assert.doesNotMatch(JSON.stringify(out.state), /"scissors"/);
  referee.stop();
});

test('the game carries on after the host reloads', async () => {
  const first = setup();
  ['a', 'b', 'c', 'd'].forEach((uid) => join(first.referee, uid));
  first.referee.act('configure', { mode: 'queue', secondsPerQueue: 20 });
  first.referee.act('start');
  first.referee.act('startRound');
  first.referee.pick('a', { turn: 1, list: 'rps' });
  await tick();
  first.referee.stop();

  const second = setup(JSON.parse(first.out.saved));
  ['a', 'b', 'c', 'd'].forEach((uid) => join(second.referee, uid));
  await tick();
  assert.equal(second.out.state.phase, 'picking');
  assert.equal(second.out.state.config.secondsPerQueue, 20);
  assert.equal(second.out.state.endsAt, first.out.state.endsAt);
  assert.deepEqual(second.out.views.a.picks, ['rock', 'paper', 'scissors']);
  assert.deepEqual(second.out.state.pairs, first.out.state.pairs);
  second.referee.stop();
});

test('a full room joining at once costs each phone only a few updates', async () => {
  const { referee, out } = setup();
  referee.act('setMaxPlayers', { value: 64 });
  for (let i = 0; i < 64; i++) join(referee, `p${i}`);
  await tick();
  assert.equal(out.state.players.length, 64);
  assert.ok(out.writes <= 128, `${out.writes} writes`);
});
