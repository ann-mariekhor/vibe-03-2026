import { asleep, avatar, boxes, character, crown } from './art.js';
import { VERSION, cleanCode, emulator, explain, signIn, watchConnection } from './connection.js';
import { packPicks } from './rules.js';
import { esc, render, setTimer, stayAwake, timeLeft, timerHTML, toast } from './shared.js';

const app = document.querySelector('#app');
const code = cleanCode(new URLSearchParams(location.search).get('room'));
let state = null; // what the host says this phone may show
let problem = null; // [title, text] when there is no game to show
let asking = false; // tapped Join, waiting for the host
let phone = null; // this phone's own places in the database
let picks = null;

// ---- Connection ------------------------------------------------------------------------

async function begin() {
  draw();
  if (!code) return;
  try {
    const { db, uid } = await signIn();
    const room = db.ref(`rooms/${code}`);
    const [host, version] = await Promise.all([room.child('host').get(), room.child('version').get()]);
    if (!host.exists()) return stopWith('No game here', `There is no open lobby with the code ${code}.`);
    if (version.val() !== VERSION) return stopWith('Update needed', 'This phone has an older copy of the game. Refresh the page.');

    phone = room.child(`phones/${uid}`);
    picks = room.child(`picks/${uid}`);
    watchConnection(db, () => {
      phone.child('online').onDisconnect().set(false);
      phone.update({ online: true }).catch(failed);
    });
    // Closing a second tab marks this phone as away while the first is still in use.
    phone.child('online').on('value', (s) => {
      if (s.val() === false) phone.update({ online: true }).catch(() => {});
    });
    room.child('online').on('value', (s) => document.body.classList.toggle('host-away', s.val() === false));
    room.child('host').on('value', (s) => {
      if (s.exists()) return;
      document.body.classList.remove('host-away');
      stopWith('That’s a wrap', 'The host closed this lobby. Thanks for playing!');
    });
    room.child(`views/${uid}`).on('value', (s) => {
      if (!s.exists()) return;
      state = JSON.parse(s.val());
      if (state.me || state.blocker) asking = false;
      setTimer(state);
      syncQueue();
      draw();
    });
    stayAwake();
  } catch (error) { failed(error); }
}

function stopWith(...reason) {
  problem = reason;
  draw();
}

function failed(error) {
  console.error(error);
  if (state) toast(explain(error));
  else stopWith('That didn’t work', explain(error));
}

// Picks live here first, so taps show at once and never wait for the connection.
let queue = { turn: null, picks: [], slot: null }; // slot: the one being changed

function syncQueue() {
  if (state.phase !== 'picking' || state.status !== 'playing' || queue.turn === state.turn) return;
  queue = {
    turn: state.turn,
    picks: Array.from({ length: state.queueLength }, (_, i) => state.picks[i] ?? null),
    slot: null,
  };
}

function choose(slot, action) {
  if (timeLeft() <= 0) return;
  navigator.vibrate?.(15);
  queue.picks[slot] = action;
  queue.slot = null;
  picks.set({ turn: queue.turn, list: packPicks(queue.picks) }).catch(failed);
  draw();
}

const openSlot = () => queue.slot ?? queue.picks.indexOf(null); // -1 once every slot is full

const FIRST = ['Sleepy', 'Bouncy', 'Sneaky', 'Fluffy', 'Tiny', 'Mighty', 'Wobbly', 'Sunny', 'Cheeky', 'Lucky', 'Fuzzy', 'Zippy'];
const SECOND = ['Pebble', 'Origami', 'Snip', 'Boulder', 'Doodle', 'Nugget', 'Pickle', 'Noodle', 'Biscuit', 'Muffin', 'Pancake', 'Dumpling'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
const randomName = () => `${any(FIRST)} ${any(SECOND)}`.slice(0, 16);
const suggestion = randomName();

// ---- Screens ------------------------------------------------------------------------

const message = (picture, title, text = '') => (
  `<section class="message">${picture}<h1>${title}</h1>${text && `<p>${text}</p>`}</section>`);

function join() {
  const blocked = {
    removed: ['You were removed', 'Ask the host if you think that was a mistake.'],
    started: ['Game in progress', 'You can join when the next one opens. Keep this page open.'],
    full: ['The lobby is full', 'You can join if a place opens up. Keep this page open.'],
  }[state.blocker];
  if (blocked) return message(character('rock', state.blocker === 'removed' ? 'sad' : 'wow'), ...blocked);
  return `<form class="join-form" data-key="join">
    <div class="trio">${character('rock')}${character('paper')}${character('scissors')}</div>
    <h1>Best of Three</h1>
    <label for="name">Your name</label>
    <div class="name-row">
      <input id="name" name="name" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" value="${esc(suggestion)}">
      <button type="button" class="btn quiet" data-do="rename">Shuffle</button>
    </div>
    <button class="btn main" ${asking ? 'disabled' : ''}>${asking ? 'Joining…' : 'Join the game'}</button>
  </form>`;
}

function askCode() {
  return `<form class="join-form" data-key="code">
    <div class="trio">${character('rock')}${character('paper')}${character('scissors')}</div>
    <h1>Best of Three</h1>
    <label for="code">Code from the big screen</label>
    <input id="code" name="code" class="code-input" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
    <button class="btn main">Find the game</button>
  </form>`;
}

const LABELS = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };

function queueing() {
  const slot = openSlot();
  const options = Object.entries(LABELS).map(([action, label]) => `
    <button class="choice ${action}" data-do="enqueue" data-action="${action}" data-key="${action}" ${slot < 0 ? 'disabled' : ''}>
      ${character(action)}<span>${label}</span>
    </button>`).join('');
  const slots = queue.picks.map((pick, i) => `
    <button class="slot ${pick ?? ''} ${i === slot ? 'open' : ''}" data-do="slot" data-slot="${i}" aria-label="Pick ${i + 1}: ${pick ?? 'empty'}">
      ${pick ? `<span class="art-wrap" data-key="${pick}">${character(pick)}</span>` : `<b>${i + 1}</b>`}
    </button>`).join('');
  const total = queue.picks.length;
  const hint = slot < 0 ? 'All set! Tap a slot to change it.'
    : queue.slot !== null ? `Changing pick ${slot + 1}` : `Choose pick ${slot + 1} of ${total}`;
  return `<section class="picking" data-key="queueing">
    ${timerHTML()}
    <div class="slots" style="--total:${total}">${slots}</div>
    <p class="against" aria-live="polite">${hint}</p>
    <div class="choices ${slot < 0 ? 'has-pick' : ''}">${options}</div>
  </section>`;
}

function picking() {
  const [picked] = queue.picks;
  const options = Object.entries(LABELS).map(([action, label]) => `
    <button class="choice ${action} ${picked === action ? 'picked' : ''}" data-do="pick" data-action="${action}" aria-pressed="${picked === action}" data-key="${action}">
      ${character(action, picked && picked !== action ? 'wow' : 'happy')}<span>${label}</span>
    </button>`).join('');
  return `<section class="picking" data-key="picking">
    ${timerHTML()}
    <p class="against">${picked ? 'Picked. You can still change your mind.' : `Pick one to play ${esc(state.opponent.name)}`}</p>
    <div class="choices ${picked ? 'has-pick' : ''}">${options}</div>
  </section>`;
}

const hand = (pick, mood) => (pick ? character(pick, mood, LABELS[pick]) : asleep());

function result() {
  const { result: how, mine, theirs } = state.outcome;
  const nextSet = state.isFinal ? 'You won the final!' : 'You’re through to the next set.';
  const [title, text] = {
    win: ['You win!', state.status === 'through' ? nextSet : 'That round is yours.'],
    loss: [mine ? 'You lose' : 'Too slow!', state.status === 'lost' ? 'You’re out. Thanks for playing!' : 'Shake it off, you’re still in.'],
    draw: ['Draw', `${mine ? 'Same pick.' : 'Nobody picked.'} ${state.config.mode === 'queue' ? 'Nobody scores.' : 'This round gets replayed.'}`],
  }[how];
  return `<section class="result" data-key="result${state.setNo}-${state.round}">
    <div class="hands">
      <figure>${hand(mine, how === 'loss' ? 'sad' : how === 'draw' ? 'wow' : 'happy')}<figcaption>You</figcaption></figure>
      <b class="vs">vs</b>
      <figure>${hand(theirs, how === 'win' ? 'sad' : how === 'draw' ? 'wow' : 'happy')}<figcaption>${esc(state.opponent.name)}</figcaption></figure>
    </div>
    <h1>${title}</h1><p>${text}</p>
  </section>`;
}

function howTo() {
  const { mode, roundsPerSet: rounds, secondsPerRound, secondsPerQueue } = state.config;
  const length = rounds === 1 ? 'One round' : `Best of ${rounds}`;
  if (mode === 'queue' && rounds > 1) return `${length}. You get ${secondsPerQueue} seconds to queue up ${rounds} picks. Then watch the big screen.`;
  return `${length}. You get ${mode === 'queue' ? secondsPerQueue : secondsPerRound} seconds to pick.`;
}

function body() {
  const { status, phase, me, opponent } = state;
  const mine = (mood) => avatar(me.avatar, mood);
  if (status === 'lobby') return message(mine(), 'You’re in!', 'Watch the big screen. The host starts the game.');
  if (status === 'bench') {
    return phase === 'lobby'
      ? message(mine('wink'), 'Sitting out', 'You skip the first set and go straight into the next one.')
      : message(mine('wink'), 'Put your feet up', 'You sit this set out and go straight into the next one.');
  }
  if (status === 'paired') {
    if (!opponent) return message(mine('wow'), 'Finding you a partner', 'Hang on, the host is sorting the pairs.');
    return `<section class="message versus">
      <div class="hands"><figure>${mine()}<figcaption>You</figcaption></figure><b class="vs">vs</b><figure>${avatar(opponent.avatar)}<figcaption>${esc(opponent.name)}</figcaption></figure></div>
      <h1>${state.isFinal ? 'The final!' : 'Get ready'}</h1><p>${howTo()}</p></section>`;
  }
  if (status === 'champion') return message(`<div class="crowned">${crown()}${mine()}</div>`, 'Champion!', 'You beat everyone. Take a bow.');
  if (status === 'finished') return message(avatar(state.champion.avatar), `${esc(state.champion.name)} wins`, 'Stay here to play the next game.');
  if (state.outcome) return result();
  if (status === 'through') return message(mine(), 'You’re through!', state.walkover ? 'Your opponent left, so the set is yours.' : 'Waiting for the other pairs to finish.');
  if (status === 'lost' || status === 'out') return message(mine('sad'), 'You’re out', 'Thanks for playing! Cheer someone on.');
  if (phase === 'shake') return message('<div class="look-up" aria-hidden="true">↑</div>', 'Look up!', state.picks[state.beat] ? `You picked ${state.picks[state.beat]}.` : 'You didn’t pick in time.');
  return state.config.mode === 'queue' ? queueing() : picking();
}

function draw() {
  if (!code || problem || !state) {
    document.body.dataset.tone = '';
    const screen = !code ? askCode()
      : problem ? `${message(character('paper', 'wow'), problem[0], problem[1])}<button class="btn" data-do="another">Enter another code</button>`
        : message(character('rock'), 'Finding the game…');
    render(app, `<main data-key="start">${screen}</main>`);
    return;
  }
  if (!state.me) {
    document.body.dataset.tone = '';
    render(app, `<main data-key="join">${join()}</main>`);
    return;
  }
  document.body.dataset.tone = state.outcome?.result ?? (state.status === 'champion' ? 'win' : '');
  const inSet = ['playing', 'through', 'lost'].includes(state.status) && state.setNo > 0;
  render(app, `<main data-key="game">
    <header><span class="me">${avatar(state.me.avatar)}${esc(state.me.name)}</span>${state.setNo && state.phase !== 'champion' ? `<span>${state.isFinal ? 'Final' : `Set ${state.setNo}`}</span>` : ''}</header>
    ${body()}
    ${inSet || state.status === 'paired' ? `<footer>${boxes(state.marks, state.config.roundsPerSet)}</footer>` : ''}
  </main>
  ${state.outcome?.result === 'win' ? `<div class="flash" data-key="flash${state.setNo}-${state.round}"></div>` : ''}`);
}

// ---- Taps ------------------------------------------------------------------------------

app.addEventListener('submit', (event) => {
  event.preventDefault();
  const { code: typed, name } = event.target.elements;
  if (typed) {
    if (cleanCode(typed.value).length === 4) goTo(cleanCode(typed.value));
    else toast('The code has four letters.');
    return;
  }
  asking = true;
  phone.update({ name: name.value.slice(0, 40), ask: Date.now() }).catch((error) => { asking = false; failed(error); });
  draw();
});

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-do]');
  if (!target) return;
  if (target.dataset.do === 'another') goTo('');
  if (target.dataset.do === 'rename') document.querySelector('#name').value = randomName();
  if (target.dataset.do === 'pick') choose(0, target.dataset.action);
  if (target.dataset.do === 'enqueue' && openSlot() >= 0) choose(openSlot(), target.dataset.action);
  if (target.dataset.do === 'slot') {
    const slot = Number(target.dataset.slot);
    queue.slot = queue.slot === slot ? null : slot;
    draw();
  }
});

function goTo(room) {
  const url = new URL(location.href);
  url.search = '';
  if (room) url.searchParams.set('room', room);
  if (emulator) url.searchParams.set('emulator', '');
  location.href = url;
}

begin();
