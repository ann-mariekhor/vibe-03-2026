// What each screen is allowed to see. Picks stay on the server until the reveal,
// so neither the big screen nor an opponent's phone can leak them.

function common(game) {
  const { phase, setNo, round, config, deadline, order, bench, pairs } = game;
  return {
    phase,
    setNo,
    round,
    config,
    isFinal: bench.size === 0 && (phase === 'pairing' ? order.length === 2 : pairs.length === 1),
    msLeft: deadline === null ? null : Math.max(0, deadline - game.now()),
    champion: game.champion && card(game, game.champion),
  };
}

function card(game, id) {
  const { name, avatar } = game.players.get(id);
  return { id, name, avatar };
}

const lastRound = (game, pair) => (
  game.phase === 'reveal' && pair.last?.round === game.round ? pair.last : null);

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
      ready: { a: pair.a in pair.picks, b: pair.b in pair.picks }, // whether, never what
      last: lastRound(game, pair),
    })),
    allDecided: game.pairs.length > 0 && game.allDecided(),
    survivors: game.survivors().length,
    blocked: [...game.blocked.values()],
  };
}

export function playerView(game, token) {
  const p = game.byToken(token);
  if (!p) return { ...common(game), me: null, blocker: game.joinBlocker(token) };

  const view = { ...common(game), me: card(game, p.id), opponent: null, marks: [], pick: null, outcome: null };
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
    view.pick = pair.picks[p.id] ?? null;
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
