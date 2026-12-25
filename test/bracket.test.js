import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/game.js';
import { layout } from '../js/bracket.js';
import { tally } from '../js/stats.js';

function setup(count) {
  let time = 0;
  const game = new Game({ config: { maxPlayers: 64 }, now: () => time });
  for (let i = 0; i < count; i++) game.join(`t${i}`, `P${i}`);
  const pass = () => { time = game.deadline; game.tick(); };
  const round = (choose = () => ['rock', 'scissors']) => {
    game.startRound();
    for (const pair of game.pairs) {
      if (game.decided(pair)) continue;
      const [a, b] = choose();
      game.pick(pair.a, [a]);
      game.pick(pair.b, [b]);
    }
    pass(); pass();
  };
  return { game, round };
}
const record = (game) => game.hostView().record;

/** Things that must be true of any bracket, whatever happened in the game. */
function check(game, label) {
  const { sets, cast, champion } = record(game);
  const plan = layout({ sets, champion });
  const seats = plan.sides.flatMap((side) => side.seats);
  const first = seats.filter((seat) => seat.level === 0);
  assert.equal(first.length, sets[0].pairs.length * 2 + sets[0].byes.length, `${label}: everyone in set one has a line`);
  sets.forEach((set, level) => {
    const expected = [...set.byes, ...set.pairs.flatMap((pair) => [pair.a, pair.b])].sort();
    const drawn = seats.filter((seat) => seat.level === level).map((seat) => seat.id).sort();
    assert.deepEqual(drawn, expected, `${label}: set ${level + 1}`);
  });
  const keys = seats.map((seat) => seat.key);
  assert.equal(new Set(keys).size, keys.length, `${label}: keys are unique`);
  for (const side of plan.sides) {
    for (let level = 0; level < plan.levels; level++) {
      const ys = side.seats.filter((seat) => seat.level === level).map((seat) => seat.y).sort((a, b) => a - b);
      assert.ok(ys.every((y) => y > 0 && y < 1), `${label}: inside the page`);
      ys.forEach((y, i) => assert.ok(i === 0 || y - ys[i - 1] > 0.5 / side.rows, `${label}: no two names on top of each other`));
    }
  }
  const stats = tally({ sets, cast, champion });
  assert.equal(stats.players.length, Object.keys(cast).length);
  const sum = (key) => stats.players.reduce((total, p) => total + p[key], 0);
  assert.equal(sum('won'), sum('lost'));
  assert.equal(sum('won') + sum('drawn') / 2, stats.totals.rounds);
  return { plan, stats, seats };
}

test('eight players fill a bracket like the one on paper', () => {
  const { game, round } = setup(8);
  game.start();
  const { plan } = check(game, 'drawn');
  assert.equal(plan.levels, 3);
  assert.deepEqual(plan.sides.map((side) => side.rows), [4, 4]);
  assert.deepEqual(plan.sides[0].seats.filter((s) => s.level === 0).map((s) => s.y), [0.125, 0.375, 0.625, 0.875]);
  const before = plan.sides.flatMap((side) => side.seats).filter((s) => s.level === 0).map((s) => s.id);

  round(); round();
  game.nextSet();
  const { plan: later } = check(game, 'set two');
  const after = later.sides.flatMap((side) => side.seats).filter((s) => s.level === 0).map((s) => s.id);
  assert.deepEqual(after, before, 'nobody moves between sets');
});

test('swapping and shuffling later sets still gives a clean bracket', () => {
  const { game, round } = setup(16);
  game.start();
  round(); round();
  game.nextSet();
  game.shuffle();
  game.swap(game.order[0], game.order[5]);
  check(game, 'after a swap');
});

test('the champion and runner-up come out on top', () => {
  const { game, round } = setup(4);
  game.start();
  for (const _ of [1, 2]) { round(); round(); game.nextSet(); }
  const { stats, seats } = check(game, 'finished');
  assert.deepEqual(stats.players.map((p) => p.standing), ['Champion', 'Runner-up', 'Out in set 1', 'Out in set 1']);
  assert.equal(stats.players[0].id, game.champion);
  assert.equal(stats.players[0].setsWon, 2);
  assert.equal(seats.filter((s) => s.id === game.champion && s.state === 'won').length, 2);
  assert.deepEqual(stats.picks.map((p) => [p.action, p.picked, p.won]), [['rock', 6, 6], ['paper', 0, 0], ['scissors', 6, 0]]);
});

test('the bracket stays up in the lobby and clears for a new game', () => {
  const { game, round } = setup(2);
  assert.equal(layout(record(game)), null);
  game.start();
  round(); round();
  game.nextSet();
  game.toLobby();
  assert.equal(record(game).sets.length, 1);
  assert.equal(record(game).champion !== null, true);
  game.remove([...game.players.keys()][0]);
  check(game, 'after someone left the lobby');
  game.join('late', 'Late');
  game.start();
  assert.equal(record(game).sets.length, 1);
  assert.equal(record(game).champion, null);
});

test('a game ended early keeps what was played', () => {
  const { game, round } = setup(4);
  game.start();
  round();
  game.toLobby();
  assert.equal(record(game).sets.length, 1);
  assert.equal(record(game).sets[0].pairs[0].rounds.length, 1);
  check(game, 'ended early');
});

test('the record never shows a pick before its reveal', () => {
  const { game } = setup(2);
  game.start();
  game.startRound();
  game.pick(game.pairs[0].a, ['paper']);
  assert.doesNotMatch(JSON.stringify(record(game)), /"paper"/);
});

test('any size, with sit-outs, swaps and people leaving, gives a valid bracket', () => {
  const hands = ['rock', 'paper', 'scissors'];
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  for (let size = 2; size <= 64; size++) {
    const { game, round } = setup(size);
    if (size % 2) game.sitOutRandom();
    game.start();
    for (let guard = 0; game.phase !== 'champion' && game.phase !== 'lobby'; guard++) {
      assert.ok(guard < 500);
      const inside = [...game.players.values()].filter((p) => p.state === 'in');
      if (inside.length > 3 && Math.random() < 0.15) game.remove(any(inside).id);
      else if (game.phase === 'pairing' && game.order.length % 2) game.sitOutRandom();
      else if (game.phase === 'reveal' && game.allDecided()) game.nextSet();
      else {
        if (game.phase === 'pairing' && Math.random() < 0.3) game.shuffle();
        round(() => [any(hands), any(hands)]);
      }
      if (record(game).sets.length) check(game, `size ${size}, ${game.phase} ${game.setNo}`);
    }
  }
});
