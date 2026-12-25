// What each screen is allowed to see. Picks stay with the referee until the reveal,
// so neither the big screen nor an opponent's phone can leak them.

function common(game) {
  const { phase, turn, setNo, round, beat, queueLength, config, deadline, order, bench, pairs } = game;
  return {
    phase,
    turn,
    setNo,
    round,
    beat,
    queueLength,
    autoplay: game.autoplay(),
    config,
    isFinal: bench.size === 0 && (phase === 'pairing' ? order.length === 2 : pairs.length === 1),
    endsAt: deadline, // on the shared clock
    champion: game.champion && card(game, game.champion),
  };
}

function card(game, id) {
  const { name, avatar } = game.players.get(id);
  return { id, name, avatar };
}

const picked = (pair, id) => (pair.picks[id] ?? []).filter(Boolean).length;

const lastRound = (game, pair) => (
  game.phase === 'reveal' && pair.last?.round === game.round ? pair.last : null);

/** Every set so far, with the current one at the end. */
function record(game) {
  const { cast, sets, champion } = game.record;
  const { phase, order, bench, pairs } = game;
  const all = [...sets];
  if (phase === 'pairing') {
    const drawn = [];
    for (let i = 0; i + 1 < order.length; i += 2) {
      drawn.push({ a: order[i], b: order[i + 1], marks: [], rounds: [], winner: null, walkover: false });
    }
    const alone = order.length % 2 ? order.slice(-1) : [];
    all.push({ pairs: drawn, byes: [...bench, ...alone] });
  } else if (pairs.length) {
    all.push({ pairs, byes: [...bench], live: true });
  }
  // Only finished rounds are in here. Picks still to be revealed stay out.
  const tidy = ({ a, b, marks, rounds = [], winner, walkover }) => ({ a, b, marks, rounds, winner, walkover });
  return { cast, champion, sets: all.map((set) => ({ ...set, pairs: set.pairs.map(tidy) })) };
}

export function hostView(game) {
  return {
    ...common(game),
    players: [...game.players.values()].map(({ id, name, avatar, online, byes, state }) => (
      { id, name, avatar, online, byes, state })),
    order: game.order,
    bench: [...game.bench],
    pairs: game.pairs.map((pair) => ({
      a: pair.a,
      b: pair.b,
      marks: pair.marks,
      winner: pair.winner,
      walkover: pair.walkover,
      decided: game.decided(pair),
      picked: { a: picked(pair, pair.a), b: picked(pair, pair.b) }, // how many, never what
      last: lastRound(game, pair),
    })),
    allDecided: game.pairs.length > 0 && game.allDecided(),
    survivors: game.survivors().length,
    blocked: [...game.blocked.values()],
    record: record(game),
  };
}

export function playerView(game, token) {
  const p = game.byToken(token);
  if (!p) return { ...common(game), me: null, blocker: game.joinBlocker(token) };

  const view = { ...common(game), me: card(game, p.id), opponent: null, marks: [], picks: [], outcome: null };
  if (game.phase === 'champion') {
    view.status = game.champion === p.id ? 'champion' : 'finished';
  } else if (game.bench.has(p.id)) {
    view.status = 'bench';
  } else if (game.phase === 'lobby') {
    view.status = 'lobby';
  } else if (p.state === 'out') {
    view.status = 'out';
  } else if (game.phase === 'pairing') {
    const other = game.order[game.order.indexOf(p.id) ^ 1];
    view.status = 'paired';
    view.opponent = other ? card(game, other) : null;
  } else {
    const pair = game.pairOf(p.id);
    const [mine, theirs] = pair.a === p.id ? ['a', 'b'] : ['b', 'a'];
    view.status = !game.decided(pair) ? 'playing' : pair.winner === p.id ? 'through' : 'lost';
    view.walkover = pair.walkover;
    view.opponent = card(game, pair[theirs]);
    view.marks = pair.marks.map((id) => id === p.id);
    view.picks = pair.picks[p.id] ?? [];
    const last = lastRound(game, pair);
    if (last) {
      view.outcome = {
        result: !last.winner ? 'draw' : last.winner === p.id ? 'win' : 'loss',
        mine: last[mine],
        theirs: last[theirs],
      };
    }
  }
  return view;
}
