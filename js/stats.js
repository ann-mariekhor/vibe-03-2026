// Adds up a game's record into a leaderboard and pick statistics. No browser code.

import { ACTIONS } from './rules.js';

export function tally({ cast, sets, champion }) {
  const picks = Object.fromEntries(ACTIONS.map((action) => [action, { action, picked: 0, won: 0 }]));
  const totals = { players: Object.keys(cast).length, sets: sets.length, rounds: 0, draws: 0 };
  const players = new Map(Object.entries(cast).map(([id, { name, avatar }]) => [id, {
    id, name, avatar, reached: 0, out: null, left: false, setsWon: 0, won: 0, lost: 0, drawn: 0, used: {},
  }]));

  sets.forEach((set, level) => {
    for (const id of set.byes) players.get(id).reached = level;
    for (const pair of set.pairs) {
      const over = Boolean(pair.winner) || pair.walkover;
      for (const side of ['a', 'b']) {
        const player = players.get(pair[side]);
        player.reached = level;
        if (pair.winner === player.id) player.setsWon++;
        else if (over) Object.assign(player, { out: level, left: pair.walkover });
        for (const round of pair.rounds) {
          const pick = round[side];
          if (!round.winner) player.drawn++;
          else if (round.winner === player.id) player.won++;
          else player.lost++;
          if (!pick) continue;
          player.used[pick] = (player.used[pick] ?? 0) + 1;
          picks[pick].picked++;
          if (round.winner === player.id) picks[pick].won++;
        }
      }
      totals.rounds += pair.rounds.length;
      totals.draws += pair.rounds.filter((round) => !round.winner).length;
    }
  });

  const last = sets.length - 1;
  const isFinal = last >= 0 && sets[last].pairs.length === 1 && sets[last].byes.length === 0;
  const standing = (p) => {
    if (p.id === champion) return 'Champion';
    if (p.out !== null) {
      if (p.left) return `Left in set ${p.out + 1}`;
      return champion && isFinal && p.out === last ? 'Runner-up' : `Out in set ${p.out + 1}`;
    }
    // Someone removed between sets has no lost match, they are just not there any more.
    return !champion && p.reached >= last ? 'Still in' : `Left after set ${p.reached + 1}`;
  };
  const list = [...players.values()].map((p) => {
    const [favourite = null] = Object.keys(p.used).sort((a, b) => p.used[b] - p.used[a]);
    return { ...p, favourite, standing: standing(p) };
  });
  list.sort((a, b) => (b.id === champion) - (a.id === champion)
    || b.reached - a.reached
    || (a.out !== null) - (b.out !== null)
    || b.setsWon - a.setsWon
    || b.won - a.won
    || a.lost - b.lost
    || a.name.localeCompare(b.name));
  return { totals, picks: Object.values(picks), players: list };
}
