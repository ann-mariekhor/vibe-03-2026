import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { judge } from '../src/rules.js';

function setup(count, config = {}) {
  let time = 0;
  const game = new Game({ config: { maxPlayers: 64, ...config }, now: () => time });
  const ids = Array.from({ length: count }, (_, i) => game.join(`t${i}`, `P${i}`).id);
  const pass = (ms) => { time += ms; game.tick(); };
  // choose() returns [a's pick, b's pick] for each pair still playing
  const play = (choose) => {
    game.startRound();
    for (const pair of game.pairs) {
      if (game.decided(pair)) continue;
      const [a, b] = choose();
      if (a) game.pick(pair.a, a);
      if (b) game.pick(pair.b, b);
    }
    pass(game.config.secondsPerRound * 1000);
    pass(game.config.shakeMs);
  };
  return { game, ids, pass, play };
}
const aWins = () => ['rock', 'scissors'];
const bWins = () => ['rock', 'paper'];
const draw = () => ['rock', 'rock'];

test('judge covers every combination', () => {
  const cases = [
    ['rock', 'scissors', 'a'], ['scissors', 'paper', 'a'], ['paper', 'rock', 'a'],
    ['scissors', 'rock', 'b'], ['paper', 'scissors', 'b'], ['rock', 'paper', 'b'],
    ['rock', 'rock', null], [null, null, null], ['rock', null, 'a'], [null, 'rock', 'b'],
  ];
  for (const [a, b, result] of cases) assert.equal(judge(a, b), result, `${a} v ${b}`);
});

test('an odd lobby cannot start until someone sits out or is removed', () => {
  const { game, ids } = setup(5);
  assert.throws(() => game.start(), /Odd number/);
  game.sitOut(ids[0]);
  game.start();
  assert.equal(game.order.length, 4);
  game.backToLobby();
  assert.ok(game.bench.has(ids[0]));
  game.bringBack(ids[0]);
  assert.throws(() => game.start(), /Odd number/);
  game.remove(ids[0]);
  game.start();
});

test('an odd later set cannot start either, and the bench goes through', () => {
  const { game, play } = setup(6);
  game.start();
  play(aWins); play(aWins);
  game.nextSet();
  assert.equal(game.order.length, 3);
  assert.throws(() => game.startRound(), /Odd number/);
  game.sitOutRandom();
  const [resting] = game.bench;
  play(aWins); play(aWins);
  game.nextSet();
  assert.equal(game.phase, 'pairing');
  assert.ok(game.order.includes(resting));
  assert.equal(game.hostView().isFinal, true);
});

test('random sit-out skips people who already had one', () => {
  const { game, ids } = setup(3);
  game.players.get(ids[0]).byes = 1;
  game.players.get(ids[1]).byes = 1;
  game.sitOutRandom();
  assert.deepEqual([...game.bench], [ids[2]]);
});

test('lobby capacity, duplicate names and one player per device', () => {
  const { game } = setup(2, { maxPlayers: 3 });
  assert.equal(game.join('t0', 'again').name, 'P0');
  assert.equal(game.players.size, 2);
  assert.equal(game.join('x', ' p1 ').name, 'p1 2');
  assert.throws(() => game.join('y', 'late'), /full/);
  game.setMaxPlayers(1);
  assert.equal(game.config.maxPlayers, 3);
});

test('removed devices stay out until let back in', () => {
  const { game, ids } = setup(3);
  game.remove(ids[0]);
  assert.throws(() => game.join('t0', 'back'), /removed you/);
  game.unblock(ids[0]);
  assert.ok(game.join('t0', 'back'));
});

test('nobody can join once the game has started', () => {
  const { game } = setup(2);
  game.start();
  assert.throws(() => game.join('late', 'late'), /already started/);
  assert.equal(game.playerView('late').blocker, 'started');
});

test('two wins decide a set, and 1-1 goes to round three', () => {
  const { game, play } = setup(2);
  game.start();
  play(aWins);
  play(bWins);
  assert.equal(game.allDecided(), false);
  play(aWins);
  assert.equal(game.pairs[0].winner, game.pairs[0].a);
  game.nextSet();
  assert.equal(game.phase, 'champion');
});

test('a draw leaves the boxes empty and the pair keeps going', () => {
  const { game, play } = setup(2);
  game.start();
  play(draw); play(draw); play(draw);
  assert.deepEqual(game.pairs[0].marks, []);
  assert.equal(game.allDecided(), false);
  play(aWins); play(aWins);
  assert.equal(game.allDecided(), true);
});

test('not picking loses, and neither picking is a draw', () => {
  const { game, play } = setup(2);
  game.start();
  play(() => ['rock', null]);
  assert.deepEqual(game.pairs[0].marks, [game.pairs[0].a]);
  play(() => [null, null]);
  assert.equal(game.pairs[0].marks.length, 1);
});

test('picks stay hidden until the reveal and can change until time is up', () => {
  const { game, pass } = setup(2);
  game.start();
  game.startRound();
  const { a, b } = game.pairs[0];
  game.pick(a, 'rock');
  game.pick(a, 'paper');
  const { token } = game.players.get(b);
  const leaked = () => /"(rock|paper|scissors)"/.test(JSON.stringify([game.hostView(), game.playerView(token)]));
  assert.equal(leaked(), false);
  pass(10_000);
  assert.equal(game.phase, 'shake');
  assert.equal(leaked(), false);
  assert.throws(() => game.pick(b, 'rock'), /Time is up/);
  pass(2400);
  assert.equal(game.hostView().pairs[0].last.a, 'paper');
});

test('swapping works between pairs and with the bench', () => {
  const { game, ids } = setup(5);
  game.sitOut(ids[4]);
  game.start();
  const [a, b, c, d] = game.order;
  game.swap(a, c);
  assert.deepEqual(game.order, [c, b, a, d]);
  game.swap(ids[4], b);
  assert.deepEqual(game.order, [c, ids[4], a, d]);
  assert.deepEqual([...game.bench], [b]);
});

test('sitting out in the pairing leaves the other pairs alone', () => {
  const { game } = setup(6);
  game.start();
  const [a, b, c, d, e, f] = game.order;
  game.sitOut(a);
  assert.deepEqual(game.order, [c, d, e, f, b]);
  game.sitOut(d);
  assert.deepEqual(game.order, [c, b, e, f]);
});

test('removing someone mid-round sends the opponent through', () => {
  const { game } = setup(4);
  game.start();
  game.startRound();
  const [one, two] = game.pairs;
  game.remove(one.a);
  assert.equal(one.winner, one.b);
  assert.equal(game.phase, 'picking');
  game.remove(two.b);
  assert.equal(game.phase, 'reveal');
  game.remove(two.a);
  assert.equal(two.winner, null);
  game.nextSet();
  assert.equal(game.champion, one.b);
});

test('random tournaments of every size end with one champion', () => {
  const hands = ['rock', 'paper', 'scissors', null];
  const any = () => hands[Math.floor(Math.random() * 4)];
  for (let size = 2; size <= 64; size++) {
    const { game, ids, play } = setup(size);
    if (size % 2) game.sitOutRandom();
    game.start();
    for (let guard = 0; game.phase !== 'champion'; guard++) {
      assert.ok(guard < 2000, `size ${size} never finished`);
      if (game.phase === 'pairing' && game.order.length % 2) game.sitOutRandom();
      if (game.phase === 'reveal' && game.allDecided()) game.nextSet();
      else play(() => [any(), any()]);
      game.hostView();
      ids.forEach((_, i) => game.playerView(`t${i}`));
    }
    assert.ok(ids.includes(game.champion));
    game.toLobby();
    assert.equal(game.players.size, size);
  }
});
