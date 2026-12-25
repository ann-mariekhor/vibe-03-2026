import { asleep, avatar, boxes, character, crown } from './art.js';
import { connect, esc, render, setTimer, timerHTML, toast } from './shared.js';

const app = document.querySelector('#app');
const TOKEN = 'best-of-three-device';
let state = null;
let takenOver = false;

// Remembering this device means a refresh or a locked phone keeps its place.
const store = {
  get: () => { try { return localStorage.getItem(TOKEN); } catch { return null; } },
  set: (value) => { try { localStorage.setItem(TOKEN, value); } catch { /* private mode */ } },
};
let token = store.get();

const net = connect({
  onOpen: () => net.send('hello', { token }),
  onMessage(message) {
    if (message.type === 'welcome') {
      token = message.token;
      store.set(token);
    } else if (message.type === 'superseded') {
      takenOver = true;
      net.stop();
      draw();
    } else if (message.type === 'error') {
      toast(message.message);
    } else if (message.type === 'state') {
      state = message.state;
      setTimer(state);
      draw();
    }
  },
});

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
    <button class="btn main">Join the game</button>
  </form>`;
}

const LABELS = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };

function picking() {
  const options = Object.entries(LABELS).map(([action, label]) => `
    <button class="choice ${action} ${state.pick === action ? 'picked' : ''}" data-do="pick" data-action="${action}" aria-pressed="${state.pick === action}" data-key="${action}">
      ${character(action, state.pick === action ? 'happy' : state.pick ? 'wow' : 'happy')}<span>${label}</span>
    </button>`).join('');
  return `<section class="picking" data-key="picking">
    ${timerHTML()}
    <p class="against">${state.pick ? 'Picked. You can still change your mind.' : `Pick one to play ${esc(state.opponent.name)}`}</p>
    <div class="choices ${state.pick ? 'has-pick' : ''}">${options}</div>
  </section>`;
}

const hand = (pick, mood) => (pick ? character(pick, mood, LABELS[pick]) : asleep());

function result() {
  const { result: how, mine, theirs } = state.outcome;
  const nextSet = state.isFinal ? 'You won the final!' : 'You’re through to the next set.';
  const [title, text] = {
    win: ['You win!', state.status === 'through' ? nextSet : 'That round is yours.'],
    loss: [mine ? 'You lose' : 'Too slow!', state.status === 'lost' ? 'You’re out. Thanks for playing!' : 'Shake it off, you’re still in.'],
    draw: ['Draw', mine ? 'Same pick. This round gets replayed.' : 'Nobody picked. This round gets replayed.'],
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
      <h1>${state.isFinal ? 'The final!' : 'Get ready'}</h1><p>Best of ${state.config.roundsPerSet}. The host starts the round.</p></section>`;
  }
  if (status === 'champion') return message(`<div class="crowned">${crown()}${mine()}</div>`, 'Champion!', 'You beat everyone. Take a bow.');
  if (status === 'finished') return message(avatar(state.champion.avatar), `${esc(state.champion.name)} wins`, 'Stay here to play the next game.');
  if (state.outcome) return result();
  if (status === 'through') return message(mine(), 'You’re through!', state.walkover ? 'Your opponent left, so the set is yours.' : 'Waiting for the other pairs to finish.');
  if (status === 'lost' || status === 'out') return message(mine('sad'), 'You’re out', 'Thanks for playing! Cheer someone on.');
  if (phase === 'shake') return message('<div class="look-up" aria-hidden="true">↑</div>', 'Look up!', state.pick ? `You picked ${state.pick}.` : 'You didn’t pick in time.');
  return picking();
}

function draw() {
  if (takenOver) {
    render(app, `<main>${message(character('paper', 'wow'), 'Open somewhere else', 'You’re playing in another tab on this phone.')}
      <button class="btn main" data-do="reload">Play here instead</button></main>`);
    return;
  }
  if (!state) return;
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
  net.send('join', { name: event.target.elements.name.value });
});

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-do]');
  if (!target) return;
  if (target.dataset.do === 'reload') location.reload();
  if (target.dataset.do === 'rename') document.querySelector('#name').value = randomName();
  if (target.dataset.do === 'pick') {
    navigator.vibrate?.(15);
    net.send('pick', { action: target.dataset.action });
  }
});
