// Fills the lobby with pretend players, for trying the game out alone.
//   npm run bots -- 7
//   npm run bots -- 7 http://localhost:3000
import { WebSocket } from 'ws';
import { ACTIONS } from '../src/rules.js';

const count = Number(process.argv[2] ?? 5);
const base = process.argv[3] ?? `http://localhost:${process.env.PORT ?? 3000}`;
const NAMES = ['Pebble', 'Origami', 'Snip', 'Boulder', 'Doodle', 'Nugget', 'Pickle', 'Noodle', 'Biscuit', 'Muffin', 'Pancake', 'Dumpling', 'Waffle', 'Mochi', 'Peanut'];

for (let i = 0; i < count; i++) {
  const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`);
  let playedRound = '';
  let asked = false;
  socket.on('open', () => socket.send(JSON.stringify({ type: 'hello' })));
  socket.on('error', (error) => { console.error(`Could not connect to ${base}: ${error.message}`); process.exit(1); });
  socket.on('message', (raw) => {
    const { type, state } = JSON.parse(raw);
    if (type !== 'state') return;
    if (state.me || state.blocker) asked = false;
    else if (!asked) {
      asked = true;
      socket.send(JSON.stringify({ type: 'join', name: NAMES[i % NAMES.length] }));
    }
    if (state.phase !== 'picking') playedRound = '';
    const thisRound = `${state.setNo}-${state.round}`;
    if (state.phase !== 'picking' || state.status !== 'playing' || playedRound === thisRound) return;
    playedRound = thisRound;
    const picks = Array.from({ length: state.queueLength }, () => ACTIONS[Math.floor(Math.random() * ACTIONS.length)]);
    setTimeout(() => socket.send(JSON.stringify({ type: 'pick', picks })), Math.random() * state.msLeft * 0.8);
  });
}
console.log(`${count} bots heading for ${base}. Press Ctrl+C to send them home.`);
