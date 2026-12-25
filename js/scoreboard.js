// The Bracket and Stats tabs on the big screen, and the details of one match.

import { asleep, avatar, character, crown } from './art.js';
import { layout } from './bracket.js';
import { esc } from './shared.js';
import { tally } from './stats.js';

const NAMES = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };

/** One line on where the game stands. */
function status({ phase, setNo, isFinal, record }) {
  const winner = record.champion && record.cast[record.champion];
  if (winner) return `${esc(winner.name)} won it all.`;
  if (phase === 'lobby') return 'The last game ended early.';
  const set = isFinal ? 'The final' : `Set ${setNo}`;
  return phase === 'pairing' ? `${set} is about to start.` : `${set} is being played.`;
}

// ---- Bracket -----------------------------------------------------------------------------

export function bracketScreen(state) {
  const { record } = state;
  const { levels, sides, hasFinal } = layout(record);
  const rows = Math.max(1, ...sides.map((side) => side.rows));
  const middle = 1.4; // the champion's column, compared to the others
  const column = 100 / (levels * 2 + middle);
  const champion = record.champion && record.cast[record.champion];

  // Everything is worked out for the left side. The right side is its mirror image.
  const lines = [];
  const seats = sides.flatMap((side, s) => {
    const x = (level) => (s ? 100 - level * column : level * column);
    const on = (state_, id) => (id === record.champion && id ? 'gold' : ['won', 'rest'].includes(state_) ? 'on' : '');
    for (const { level, y, id, state: how } of side.seats) lines.push([on(how, id), `M${x(level)} ${y * 100}H${x(level + 1)}`]);
    for (const { level, y, to, id, state: how } of side.joins) lines.push([on(how, id), `M${x(level + 1)} ${y * 100}V${to * 100}`]);
    const finalist = side.seats.find((seat) => seat.level === levels - 1);
    if (finalist) lines.push([on(finalist.state, finalist.id), `M${x(levels)} ${finalist.y * 100}V50H50`]);

    return side.seats.map((seat) => {
      const person = record.cast[seat.id];
      const left = s ? 100 - (seat.level + 1) * column : seat.level * column;
      const place = `left:${left}%;top:${seat.y * 100}%;width:${column}%`;
      if (!person) return `<li class="slot-line" data-key="${seat.key}" style="${place}"></li>`;
      const played = seat.match && seat.state !== 'waiting';
      const inner = `${rows <= 4 ? avatar(person.avatar, seat.state === 'lost' ? 'sad' : 'happy') : ''}<span>${esc(person.name)}</span>${seat.score === null || seat.state === 'waiting' ? '' : `<b>${seat.score}</b>`}`;
      return `<li class="slot-line ${seat.state} ${s ? 'mirrored' : ''} ${seat.id === record.champion ? 'champ' : ''}" data-key="${seat.key}" style="${place}">
        ${played ? `<button data-do="match" data-id="${seat.match}" title="${esc(person.name)}: see this match">${inner}</button>` : `<div>${inner}</div>`}</li>`;
    });
  });
  // Draw the winning paths last, so they sit on top.
  const order = { '': 0, on: 1, gold: 2 };
  lines.sort((a, b) => order[a[0]] - order[b[0]]);

  const headings = Array.from({ length: levels }, (_, level) => {
    const label = hasFinal && level === levels - 1 ? 'Final' : `Set ${level + 1}`;
    return `<span style="left:${level * column}%;width:${column}%">${label}</span>
      <span style="right:${level * column}%;width:${column}%">${label}</span>`;
  }).join('');

  return `<main class="stage" data-key="bracket">
    <header class="top"><h1>Bracket</h1><p>${status(state)}</p></header>
    <div class="headings">${headings}</div>
    <div class="bracket" style="--rows:${rows};--column:${column}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines.map(([kind, d]) => `<path class="${kind}" d="${d}"/>`).join('')}</svg>
      <ul>${seats.join('')}</ul>
      <div class="crowned-one ${champion ? 'known' : ''}" style="width:${column * middle}%">
        ${champion ? `<div class="winner-art">${crown()}${avatar(champion.avatar, 'happy')}</div><strong>${esc(champion.name)}</strong>` : `<div class="winner-art">${crown()}</div><strong>?</strong>`}
      </div>
    </div>
  </main>`;
}

export function matchDetails(record, id) {
  const [set, index] = id.split(':').map(Number);
  const pair = record.sets[set]?.pairs[index];
  if (!pair) return '';
  const name = (who) => esc(record.cast[who].name);
  const wins = (who) => pair.marks.filter((mark) => mark === who).length;
  const loser = pair.winner === pair.a ? pair.b : pair.a;
  const result = !pair.winner ? (pair.walkover ? 'Both players left.' : 'Still being played.')
    : pair.walkover ? `${name(pair.winner)} went through because the other player left.`
      : `${name(pair.winner)} won ${wins(pair.winner)} to ${wins(loser)}.`;
  const hand = (pick, won, lost) => (pick ? character(pick, won ? 'happy' : lost ? 'sad' : 'wow', NAMES[pick]) : asleep());
  const rounds = pair.rounds.map(({ a, b, winner }, i) => `<li>
    <small>Round ${i + 1}</small>
    <span class="${winner === pair.a ? 'won' : ''}">${hand(a, winner === pair.a, winner === pair.b)}</span>
    <em>${winner ? `${name(winner)} wins` : 'Draw'}</em>
    <span class="${winner === pair.b ? 'won' : ''}">${hand(b, winner === pair.b, winner === pair.a)}</span></li>`).join('');
  return `<h2>${name(pair.a)} <i>vs</i> ${name(pair.b)}</h2><p>${result}</p>
    <ol>${rounds || '<li class="none">No rounds played yet.</li>'}</ol>`;
}

// ---- Stats ---------------------------------------------------------------------------------

export function statsScreen(state) {
  const { totals, picks, players } = tally(state.record);
  const all = picks.reduce((sum, { picked }) => sum + picked, 0);
  const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
  const longest = Math.max(1, ...picks.map(({ picked }) => picked));

  const tiles = [['Players', totals.players], ['Sets', totals.sets], ['Rounds played', totals.rounds], ['Draws', totals.draws]]
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  const bars = picks.map(({ action, picked, won }) => `<li>
    ${character(action)}
    <div><p><strong>${NAMES[action]}</strong><span>${picked} ${picked === 1 ? 'pick' : 'picks'}, ${share(picked, all)}%</span></p>
      <i style="width:${(picked / longest) * 100}%"></i>
      <small>${picked ? `Won ${share(won, picked)}% of the time` : 'Not picked yet'}</small></div></li>`).join('');
  const rows = players.map((p, i) => `<tr data-key="${p.id}" class="${p.standing === 'Champion' ? 'champ' : p.out === null && p.standing === 'Still in' ? '' : 'gone'}">
    <td>${i + 1}</td>
    <th scope="row">${avatar(p.avatar)}<span>${esc(p.name)}</span></th>
    <td class="text">${p.standing}</td>
    <td>${p.setsWon}</td><td>${p.won}</td><td>${p.lost}</td><td>${p.drawn}</td>
    <td class="text">${p.favourite ? NAMES[p.favourite] : 'None yet'}</td></tr>`).join('');

  return `<main class="stage" data-key="stats">
    <header class="top"><h1>Stats</h1><p>${status(state)}</p></header>
    <div class="stats">
      <section class="summary">
        <dl>${tiles}</dl>
        <h2>What people pick</h2>
        <ul class="picks">${bars}</ul>
      </section>
      <section class="table"><table>
        <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col" class="text">How far</th><th scope="col">Sets won</th><th scope="col">Rounds won</th><th scope="col">Lost</th><th scope="col">Drawn</th><th scope="col" class="text">Favourite</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></section>
    </div>
  </main>`;
}
