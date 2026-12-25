// Works out where everything goes in the knockout bracket. No browser code.
//
// The bracket is a tree read backwards from the final: each seat was won in the match
// before it. Following those links puts neighbours next to each other, whoever the host
// swapped around. Sets still to come are filled in with empty seats.

/**
 * record: { sets: [{ pairs: [{ a, b, marks, rounds, winner, walkover }], byes, live }], champion }
 *
 * Returns { levels, sides: [left, right] }. Each side has
 *   rows   how many first-set lines it has, for sizing
 *   seats  { key, level, y, id, state, score, match }   y runs from 0 to 1
 *   joins  { key, level, y, to, id, state }             the uprights, one per seat
 * state is one of: won, rest (sat out, goes through), lost, playing, waiting, empty.
 * match is "set:pair", for looking up what was played there.
 */
export function layout({ sets, champion }) {
  const levels = [];
  const loose = []; // matches that lead nowhere, because their winner left the game

  sets.forEach((set, level) => {
    const previous = levels[level - 1] ?? [];
    const used = new Set();
    const seat = (id) => {
      const from = previous.find((node) => node.winner === id) ?? null;
      used.add(from);
      return { id, from };
    };
    const byes = set.byes.map((id) => ({ level, seats: [seat(id)], winner: id, bye: true }));
    const matches = set.pairs.map((pair, i) => ({
      level,
      pair,
      match: `${level}:${i}`,
      seats: [seat(pair.a), seat(pair.b)],
      winner: pair.winner,
      over: Boolean(pair.winner) || pair.walkover,
      live: set.live,
    }));
    loose.push(...previous.filter((node) => !used.has(node)));
    levels.push([...byes, ...matches]);
  });
  if (!levels.length) return null;

  // Sets still to come, paired the way the game will pair them.
  const latest = levels.at(-1);
  let alive = latest.filter((node) => node.winner || !node.over);
  loose.push(...latest.filter((node) => !alive.includes(node)));
  while (alive.length > 1) {
    const level = levels.length;
    const next = [];
    for (let i = 0; i < alive.length; i += 2) {
      const seats = alive.slice(i, i + 2).map((from) => ({ id: from.winner, from }));
      const bye = seats.length === 1;
      next.push({ level, seats, bye, winner: bye ? seats[0].id : null });
    }
    levels.push(next);
    alive = next;
  }

  const sides = [0, 1].map(() => ({ rows: 0, seats: [], joins: [] }));

  const stateOf = (node, id) => {
    if (!id) return 'empty';
    if (id === champion && node.level === levels.length - 1) return 'won';
    if (node.bye) return node.level < sets.length ? 'rest' : 'waiting';
    if (node.winner === id) return 'won';
    if (node.over) return 'lost';
    return node.live ? 'playing' : 'waiting';
  };

  const placeSeat = (side, node, seat) => {
    const y = seat.from ? placeNode(side, seat.from) : side.rows++;
    const placed = {
      key: `${node.level}-${seat.id ?? `empty${sides.indexOf(side)}-${side.seats.length}`}`,
      level: node.level,
      y,
      id: seat.id,
      state: stateOf(node, seat.id),
      score: node.pair ? node.pair.marks.filter((id) => id === seat.id).length : null,
      match: node.match ?? null,
    };
    side.seats.push(placed);
    return placed;
  };

  const placeNode = (side, node) => {
    const placed = node.seats.map((seat) => placeSeat(side, node, seat));
    const middle = placed.reduce((sum, { y }) => sum + y, 0) / placed.length;
    if (placed.length === 2) {
      for (const { key, level, y, id, state } of placed) side.joins.push({ key, level, y, to: middle, id, state });
    }
    return middle;
  };

  // The two finalists face each other, one on each side.
  const [top] = alive;
  top?.seats.forEach((seat, i) => placeSeat(sides[i], top, seat));
  for (const node of loose) placeNode(sides[0].rows <= sides[1].rows ? sides[0] : sides[1], node);

  for (const side of sides) {
    const scale = (y) => (y + 0.5) / Math.max(1, side.rows);
    for (const seat of side.seats) seat.y = scale(seat.y);
    for (const join of side.joins) Object.assign(join, { y: scale(join.y), to: scale(join.to) });
  }
  return { levels: levels.length, sides, hasFinal: Boolean(top) && !top.bye };
}
