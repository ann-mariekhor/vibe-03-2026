import { asleep, avatar, boxes, character, crown, mystery } from './art.js';
import { VERSION, emulator, explain, now, randomCode, signIn, watchConnection } from './connection.js';
import { Referee } from './referee.js';
import { bracketScreen, matchDetails, statsScreen } from './scoreboard.js';
import { esc, render, setTimer, stayAwake, timerHTML, toast } from './shared.js';

const app = document.querySelector('#app');
let state = null;
let people = new Map(); // id -> player
let selected = null; // the first of two players to swap
let tab = 'game'; // game | bracket | stats

let referee = null;
let room = null; // this game's place in the database
let code = '';

// ---- Opening a room --------------------------------------------------------------------
// The game runs here, in this browser. It is saved after every change, so a reload carries on.

const SAVED = 'best-of-three-room';
const saved = {
  get() { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } },
  set(value) { try { localStorage.setItem(SAVED, JSON.stringify(value)); } catch { /* private mode */ } },
  clear() { localStorage.removeItem(SAVED); },
};

function notice(title, text, action = '') {
  render(app, `<main class="notice" data-key="notice">
    <div class="trio">${character('rock')}${character('paper')}${character('scissors')}</div>
    <h1>${title}</h1><p>${text}</p>${action}</main>`);
}

async function begin() {
  notice('Best of Three', 'Connecting…');
  // Two tabs running the same game would fight over it, so the second one waits.
  await new Promise((resolve) => {
    const hold = () => { resolve(); return new Promise(() => {}); };
    navigator.locks.request('best-of-three-host', { ifAvailable: true }, (lock) => {
      if (lock) return hold();
      notice('Already open', 'The big screen is open in another tab. Close that one to use it here.');
      navigator.locks.request('best-of-three-host', hold);
      return null;
    });
  });
  try {
    const { db, uid } = await signIn();
    const last = saved.get();
    if (last && (await db.ref(`rooms/${last.code}/host`).get()).val() === uid) return enter(db, last.code, last);
    notice('Best of Three', 'Open a lobby and let everyone join with their phone.', button('Open a lobby', 'open', { kind: 'main' }));
    const open = () => {
      LOCAL.open = () => {}; // one room per click, but let them try again if it fails
      openRoom(db, uid).catch((error) => { failed(error); LOCAL.open = open; });
    };
    LOCAL.open = open;
  } catch (error) {
    console.error(error);
    notice('That didn’t work', explain(error));
  }
}

async function openRoom(db, uid) {
  let fresh = randomCode();
  while ((await db.ref(`rooms/${fresh}/host`).get()).exists()) fresh = randomCode();
  await db.ref(`rooms/${fresh}`).set({ host: uid, version: VERSION, online: true });
  enter(db, fresh, null);
}

function enter(db, roomCode, last) {
  code = roomCode;
  room = db.ref(`rooms/${code}`);
  referee = new Referee({
    saved: last,
    now,
    publish: (changes) => room.child('views').update(changes).catch(failed),
    save: (game) => saved.set({ code, ...game }),
    onState(next) {
      state = next;
      people = new Map(state.players.map((p) => [p.id, p]));
      if (state.phase !== 'pairing') selected = null;
      setTimer(state);
      draw();
    },
  });
  const follow = (path, handle) => {
    const list = room.child(path);
    list.on('child_added', (s) => handle(s.key, s.val()), failed);
    list.on('child_changed', (s) => handle(s.key, s.val()));
    list.on('child_removed', (s) => handle(s.key, null));
  };
  follow('phones', (uid, data) => referee.phone(uid, data));
  follow('picks', (uid, data) => referee.pick(uid, data));
  watchConnection(db, () => {
    const online = room.child('online');
    online.onDisconnect().set(false);
    online.set(true).catch(failed);
  });
  const bots = Math.min(63, Number(new URLSearchParams(location.search).get('bots')) || 0);
  if (bots) referee.addBots(bots);
  referee.changed();
  stayAwake();
}

function failed(error) {
  console.error(error);
  toast(explain(error));
}

async function closeRoom() {
  referee.stop();
  room.child('phones').off();
  room.child('picks').off();
  try {
    await room.child('online').onDisconnect().cancel();
    await room.remove();
    saved.clear();
    location.reload();
  } catch (error) { failed(error); }
}

function joinLink() {
  const url = new URL('./', location.href);
  url.search = '';
  url.searchParams.set('room', code);
  if (emulator) url.searchParams.set('emulator', '');
  return url;
}

const qrCodes = new Map();
function qrCode(text) {
  if (!qrCodes.has(text)) {
    const qr = qrcode(0, 'M'); // smallest size that fits
    qr.addData(text);
    qr.make();
    qrCodes.set(text, qr.createSvgTag({ scalable: true, margin: 0 }));
  }
  return qrCodes.get(text);
}

// ---- Small pieces ------------------------------------------------------------------

const button = (label, action, { kind = '', id = '', disabled = false, title = '' } = {}) => (
  `<button class="btn ${kind}" data-do="${action}" ${id && `data-id="${id}"`} ${disabled ? 'disabled' : ''} ${title && `title="${esc(title)}" aria-label="${esc(title)}"`}>${label}</button>`);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const setName = () => (state.isFinal ? 'The final' : `Set ${state.setNo}`);
const oddMessage = (n) => `${n} is an odd number. Sit someone out or remove someone to start.`;

/** Only once there is something to look at: a game under way, or the last one. */
const hasRecord = () => state.record.sets.length > 0;

function tabs() {
  if (!hasRecord()) return '';
  const names = { game: state.phase === 'lobby' ? 'Lobby' : 'Game', bracket: 'Bracket', stats: 'Stats' };
  return `<nav class="switch" aria-label="Views">${Object.entries(names).map(([name, label]) => (
    `<button class="btn" data-do="tab" data-id="${name}" aria-pressed="${tab === name}">${label}</button>`)).join('')}</nav>`;
}

function footer(message, buttons, warn = false) {
  if (tab !== 'game' && state.phase === 'pairing' && !warn) message = ''; // it is about the pairs on the Game tab
  return `<footer>${tabs()}<p class="${warn ? 'warn' : ''}">${message}</p><div class="row">${buttons}</div></footer>`;
}

const endButton = () => button('End game', 'askEnd', { kind: 'quiet' });

// ---- Settings -------------------------------------------------------------------------
// Shown in the lobby and between sets, so the final can be longer or quicker.

function stepper(label, setting, value, { step, min, max, name, note = '' }) {
  const press = (sign, title, stop) => button(sign === 1 ? '+' : '−', 'set', {
    kind: 'round', title, disabled: stop, id: `${setting}:${value + sign * step}` });
  return `<div class="stepper" role="group" aria-label="${name}">
    ${press(-1, `Less: ${name}`, value <= min)}
    <span>${label}${note && `<small>${note}</small>`}</span>
    ${press(1, `More: ${name}`, value >= max)}
  </div>`;
}

function settings() {
  const { mode, roundsPerSet: rounds, secondsPerRound, secondsPerQueue } = state.config;
  const queue = mode === 'queue';
  const choice = (value, label) => (
    `<button class="btn" data-do="set" data-id="mode:${value}" aria-pressed="${mode === value}">${label}</button>`);
  const seconds = queue ? secondsPerQueue : secondsPerRound;
  return `<div class="settings">
    <div class="switch" role="group" aria-label="How to play">${choice('live', 'One by one')}${choice('queue', 'Queue')}</div>
    ${stepper(rounds === 1 ? 'One round' : `Best of ${rounds}`, 'roundsPerSet', rounds, { step: 2, min: 1, max: 9, name: 'Rounds per set', note: 'per set' })}
    ${stepper(`${seconds} seconds`, queue ? 'secondsPerQueue' : 'secondsPerRound', seconds, {
      step: 1, min: 3, max: 60, name: 'Seconds to pick', note: !queue ? 'per pick' : rounds === 1 ? 'for the pick' : `for all ${rounds} picks` })}
  </div>`;
}

// ---- Lobby ----------------------------------------------------------------------------

function lobby() {
  const bench = new Set(state.bench);
  const active = state.players.length - bench.size;
  const max = state.config.maxPlayers;
  const odd = active % 2 === 1;
  const link = joinLink();

  const chips = state.players.map((p) => {
    const resting = bench.has(p.id);
    return `<li class="chip ${resting ? 'resting' : ''} ${p.online ? '' : 'away'}" data-key="${p.id}">
      ${avatar(p.avatar)}
      <div class="who"><strong>${esc(p.name)}</strong><small>${resting ? 'Sitting out' : p.online ? '' : 'Phone asleep'}</small></div>
      <div class="chip-actions">
        ${resting ? button('Bring back', 'bringBack', { kind: 'small', id: p.id }) : button('Sit out', 'sitOut', { kind: 'small', id: p.id })}
        ${button('Remove', 'remove', { kind: 'small danger-text', id: p.id })}
      </div></li>`;
  }).join('');

  const message = active < 2 ? 'You need at least two players to start.'
    : odd ? oddMessage(active)
      : `${plural(active, 'player')}, ${plural(active / 2, 'pair')}. Ready when you are.`;

  return [`<main class="lobby" data-key="lobby">
    <section class="join">
      <h1>Best of Three</h1>
      <div class="trio">${character('rock')}${character('paper')}${character('scissors')}</div>
      <div class="qr" role="img" aria-label="QR code to join the game">${qrCode(link.href)}</div>
      <p class="hint">Scan with your phone’s camera, or go to</p>
      <p class="url">${esc((link.host + link.pathname).replace(/\/$/, ''))}</p>
      <p class="code">Code <b>${code}</b></p>
    </section>
    <section class="people">
      <header>
        <h2>${state.players.length} of ${max} in the lobby</h2>
        <div class="stepper" role="group" aria-label="Lobby size">
          ${button('−', 'fewer', { kind: 'round', title: 'Fewer places', disabled: max <= Math.max(2, state.players.length) })}
          <span>${max} places</span>
          ${button('+', 'more', { kind: 'round', title: 'More places', disabled: max >= 64 })}
        </div>
      </header>
      ${settings()}
      <ul class="chips">${chips || '<li class="empty" data-key="empty">Nobody here yet. Players show up as they join.</li>'}</ul>
      ${state.blocked.length ? `<p class="blocked">Removed: ${state.blocked.map((p) => `<span data-key="${p.id}">${esc(p.name)} ${button('Let back in', 'unblock', { kind: 'small', id: p.id })}</span>`).join('')}</p>` : ''}
    </section>
  </main>`, footer(message, `${button('Close lobby', 'askClose', { kind: 'quiet' })}${odd && active > 2 ? button('Sit out someone at random', 'sitOutRandom', { kind: 'quiet' }) : ''}${button('Start game', 'start', { kind: 'main', disabled: odd || active < 2 })}`, odd && active > 1)];
}

// ---- Pairing ----------------------------------------------------------------------------

function seat(id, resting = false) {
  if (!id) return '<div class="seat vacant" data-key="vacant"><span>No partner</span></div>';
  const p = people.get(id);
  return `<div class="seat ${selected === id ? 'selected' : ''} ${p.online ? '' : 'away'}" data-key="${id}">
    <button class="pickup" data-do="select" data-id="${id}" aria-pressed="${selected === id}">
      ${avatar(p.avatar)}<strong>${esc(p.name)}</strong>${p.byes ? '<small>Has sat out</small>' : ''}
    </button>
    <div class="seat-actions">
      ${resting ? button('Bring back', 'bringBack', { kind: 'small', id }) : button('Sit out', 'sitOut', { kind: 'small', id })}
      ${button('Remove', 'askRemove', { kind: 'small danger-text', id })}
    </div></div>`;
}

function pairing() {
  const { order, bench } = state;
  const odd = order.length % 2 === 1;
  const cards = [];
  for (let i = 0; i < order.length; i += 2) {
    cards.push(`<li class="pair" data-key="pair${i}">${seat(order[i])}<b class="vs">vs</b>${seat(order[i + 1])}</li>`);
  }
  const message = odd ? oddMessage(order.length)
    : order.length < 2 ? 'You need at least two players in this set.'
      : selected ? `Now click who ${esc(people.get(selected).name)} should swap with.`
        : 'Click two players to swap them, or shuffle everyone.';
  return [`<main class="stage" data-key="pairing${state.setNo}">
    <header class="top"><h1>${setName()}</h1><p>${state.isFinal ? 'One pair left. Winner takes it all.' : `${plural(order.length + bench.length, 'player')}${state.setNo > 1 ? ' left' : ''}. Here is who plays who.`}</p>${settings()}</header>
    <ul class="board" style="${grid(cards.length)}">${cards.join('')}</ul>
    ${bench.length ? `<section class="bench"><h2>Sitting out, straight into the next set</h2><div class="row">${bench.map((id) => seat(id, true)).join('')}</div></section>` : ''}
  </main>`, footer(message, `
    ${state.setNo === 1 ? button('Back to lobby', 'backToLobby', { kind: 'quiet' }) : endButton()}
    ${button('Shuffle', 'shuffle', { kind: 'quiet' })}
    ${odd && order.length > 2 ? button('Sit out someone at random', 'sitOutRandom', { kind: 'quiet' }) : ''}
    ${button(state.config.mode === 'queue' ? 'Start picking' : 'Start round 1', 'startRound', { kind: 'main', disabled: odd || order.length < 2 })}`, odd)];
}

// ---- Playing ------------------------------------------------------------------------------

/** Columns and rows so every pair fits on one screen. */
function grid(count) {
  const columns = count <= 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : count <= 16 ? 4 : count <= 25 ? 5 : 6;
  return `--columns:${columns};--rows:${Math.ceil(count / columns)}`;
}

function player(pair, side) {
  const id = pair[side];
  const p = people.get(id);
  const { phase } = state;
  const isThrough = pair.winner === id;
  const isOut = pair.decided && !isThrough;
  let picture;
  let note;
  let tone = '';

  if (pair.last) {
    const pick = pair.last[side];
    const won = pair.last.winner === id;
    const lost = pair.last.winner && !won;
    picture = pick ? character(pick, won ? 'happy' : lost ? 'sad' : 'wow', pick) : asleep();
    note = isThrough ? (state.isFinal ? 'Champion!' : 'Through!') : isOut ? 'Out' : won ? 'Wins' : lost ? (pick ? 'Loses' : 'Too slow') : (pick ? 'Draw' : 'No pick');
    tone = won ? 'won' : lost ? 'lost' : 'drew';
  } else if (pair.decided) {
    picture = avatar(p.avatar, isThrough ? 'happy' : 'sad');
    note = isThrough ? 'Through!' : p.state === 'removed' ? 'Left the game' : 'Out';
    tone = isThrough ? 'rest-won' : 'lost';
  } else if (phase === 'shake') {
    picture = `<div class="shaking">${mystery()}</div>`;
    note = '&nbsp;';
  } else {
    const count = pair.picked[side];
    const ready = count === state.queueLength;
    picture = ready ? mystery() : avatar(p.avatar);
    note = ready ? 'Ready' : count ? `${count} of ${state.queueLength} picked` : p.online ? 'Thinking…' : 'Phone asleep';
    tone = ready ? 'ready' : '';
  }
  const removable = p.state !== 'removed' && !isOut;
  return `<div class="player ${tone}" data-key="${side}">
    ${isThrough ? `<div class="crown">${crown()}</div>` : ''}
    <div class="picture" data-key="${phase === 'reveal' ? 'shown' : 'hidden'}">${picture}</div>
    <strong>${esc(p.name)}</strong>
    <em>${note}</em>
    ${boxes(pair.marks.map((winner) => winner === id), state.config.roundsPerSet)}
    ${removable ? button('×', 'askRemove', { kind: 'corner', id, title: `Remove ${p.name}` }) : ''}
  </div>`;
}

function board() {
  const { phase, pairs, round, beat, queueLength, autoplay, config, allDecided, survivors } = state;
  const queue = config.mode === 'queue';
  const playing = pairs.filter((pair) => !pair.decided).length;
  const extra = round > config.roundsPerSet;
  const cards = pairs.map((pair, i) => `
    <li class="match ${pair.decided && !pair.last ? 'settled' : ''}" data-key="match${i}">
      ${player(pair, 'a')}<b class="vs">${pair.last && !pair.last.winner ? 'draw' : 'vs'}</b>${player(pair, 'b')}
    </li>`).join('');

  const status = {
    picking: timerHTML(),
    shake: '<div class="chant" data-key="chant"><span>Rock</span><span>Paper</span><span>Scissors</span></div>',
    reveal: '',
  }[phase];

  const count = queueLength === 1 ? '1 pick' : `${queueLength} picks`;
  let title = extra ? 'Tiebreaker' : `Round ${round} of ${config.roundsPerSet}`;
  if (queue) title = `${extra ? 'Tiebreaker: ' : ''}${phase === 'picking' ? `queue ${count}` : `pick ${beat + 1} of ${queueLength}`}`;
  title = title[0].toUpperCase() + title.slice(1);

  let message = queue ? `Queue ${count} on your phone. Then watch them play out here.`
    : 'Pick on your phone. You can change your mind until time runs out.';
  let buttons = '';
  if (phase === 'shake') message = 'Here it comes…';
  if (autoplay) {
    message = 'Next pick coming up…';
  } else if (phase === 'reveal') {
    if (!allDecided) {
      message = playing === pairs.length ? 'Nobody is through yet.' : `${plural(playing, 'pair')} still playing.`;
      buttons = button(round >= config.roundsPerSet ? 'Start tiebreaker' : `Start round ${round + 1}`, 'startRound', { kind: 'main' });
    } else if (survivors <= 1) {
      message = survivors ? 'That settles it.' : 'Nobody is left.';
      buttons = button(survivors ? 'Crown the champion' : 'Back to lobby', 'nextSet', { kind: 'main' });
    } else {
      message = `${plural(survivors, 'player')} through to the next set.`;
      buttons = button(survivors === 2 ? 'On to the final' : `On to set ${state.setNo + 1}`, 'nextSet', { kind: 'main' });
    }
  }
  return [`<main class="stage" data-key="board${state.setNo}">
    <header class="top"><h1>${setName()}</h1><p>${title}</p>${status}</header>
    <ul class="board" style="${grid(pairs.length)}">${cards}</ul>
    ${state.bench.length ? `<p class="resting-line">Sitting out: ${state.bench.map((id) => esc(people.get(id).name)).join(', ')}</p>` : ''}
  </main>`, footer(message, `${endButton()}${buttons}`)];
}

function champion() {
  const { champion: winner } = state;
  const confetti = Array.from({ length: 60 }, (_, i) => (
    `<i style="left:${(i * 37) % 100}%;--delay:${-((i * 53) % 60) / 10}s;--spin:${(i % 2 ? 1 : -1) * (300 + ((i * 71) % 400))}deg;--c:var(--confetti-${i % 5})"></i>`)).join('');
  return [`<main class="champion" data-key="champion">
    <div class="confetti" aria-hidden="true">${confetti}</div>
    <div class="winner">${crown()}${avatar(winner.avatar, 'happy')}</div>
    <p>The champion is</p>
    <h1>${esc(winner.name)}</h1>
  </main>`, footer('Everyone stays in the lobby for the next game.', button('Play again', 'endGame', { kind: 'main' }))];
}

let openMatch = null;

function showMatch() {
  document.querySelector('#match-details').innerHTML = matchDetails(state.record, openMatch);
}

function draw() {
  const screens = { lobby, pairing, champion };
  document.body.dataset.phase = state.phase;
  if (!hasRecord()) tab = 'game';
  const [main, foot] = (screens[state.phase] ?? board)();
  const view = { bracket: bracketScreen, stats: statsScreen }[tab];
  render(app, (view ? view(state) : main) + foot);
  if (openMatch) showMatch(); // keeps up while the match is still being played
}

// ---- Clicks -----------------------------------------------------------------------------------

function ask(question, yes, then) {
  const dialog = document.querySelector('#confirm');
  dialog.querySelector('p').textContent = question;
  dialog.querySelector('[value=yes]').textContent = yes;
  dialog.querySelector('form').onsubmit = (event) => { if (event.submitter?.value === 'yes') then(); };
  dialog.showModal();
}

// These move the game along, so show it even if the bracket was open.
const BACK_TO_GAME = ['start', 'backToLobby', 'startRound', 'nextSet', 'endGame'];

function send(type, data) {
  if (BACK_TO_GAME.includes(type)) tab = 'game';
  const problem = referee.act(type, data);
  if (problem) toast(problem);
}

const LOCAL = {
  fewer: () => send('setMaxPlayers', { value: state.config.maxPlayers - 1 }),
  more: () => send('setMaxPlayers', { value: state.config.maxPlayers + 1 }),
  set(change) {
    const [setting, value] = change.split(':');
    send('configure', { [setting]: setting === 'mode' ? value : Number(value) });
  },
  open() {},
  tab(name) { tab = name; draw(); },
  match(id) {
    const dialog = document.querySelector('#match');
    openMatch = id;
    showMatch();
    dialog.onclose = () => { openMatch = null; };
    dialog.showModal();
  },
  askClose: () => ask('Close this lobby? Everyone leaves, and all names are deleted.', 'Close lobby', closeRoom),
  askEnd: () => ask('End this game and send everyone back to the lobby?', 'End game', () => send('endGame')),
  askRemove: (id) => ask(`Remove ${people.get(id).name}? They can’t rejoin this game.`, 'Remove', () => send('remove', { id })),
  select(id) {
    if (selected && selected !== id) {
      send('swap', { a: selected, b: id });
      selected = null;
    } else {
      selected = selected === id ? null : id;
    }
    draw();
  },
};

function press(target) {
  const { do: action, id } = target.dataset;
  if (selected && action !== 'select') selected = null;
  if (LOCAL[action]) LOCAL[action](id);
  else send(action, id ? { id } : {});
}

let held = false; // a + or − was held down, so letting go is not another click

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-do]');
  if (target && !held) press(target);
});

app.addEventListener('pointerdown', (event) => {
  const target = event.target.closest('.btn.round');
  held = false;
  if (!target || event.button !== 0) return;
  let repeat;
  const delay = setTimeout(() => {
    held = true;
    repeat = setInterval(() => {
      if (target.isConnected && !target.disabled) press(target);
      else clearInterval(repeat);
    }, 90);
  }, 450);
  const stop = () => {
    clearTimeout(delay);
    clearInterval(repeat);
    setTimeout(() => { held = false; });
  };
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, stop, { once: true });
});

begin();
