// Tournament state. No networking and no timers in here: the server calls
// tick() when `deadline` passes, which keeps all of this easy to test.
//
// Words used throughout:
//   round  one throw, everybody picks at the same time
//   set    a best-of-N series of rounds between two players
//
// Phases:
//   lobby -> pairing -> picking -> shake -> reveal -> (picking | pairing | champion)

import { randomBytes } from 'node:crypto';
import { ACTIONS, AVATARS, DEFAULT_CONFIG, PLAYER_LIMIT, judge, need } from './rules.js';
import { hostView, playerView } from './views.js';

export class Game {
  constructor({ config = {}, now = Date.now, random = Math.random } = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.now = now;
    this.random = random;
    this.players = new Map(); // id -> player
    this.blocked = new Map(); // token -> { id, name, avatar }
    this.toLobby();
  }

  hostView() { return hostView(this); }
  playerView(token) { return playerView(this, token); }

  toLobby() {
    for (const p of this.players.values()) {
      if (p.state === 'removed') this.players.delete(p.id);
      else Object.assign(p, { state: 'in', byes: 0 });
    }
    this.phase = 'lobby';
    this.setNo = 0;
    this.round = 0;
    this.order = []; // ids in pairing order: 0 v 1, 2 v 3, ...
    this.bench = new Set(); // ids sitting this set out
    this.pairs = [];
    this.champion = null;
    this.deadline = null;
  }

  // ---- Joining -------------------------------------------------------------

  byToken(token) {
    for (const p of this.players.values()) {
      if (p.token === token && p.state !== 'removed') return p;
    }
    return null;
  }

  /** Why this device cannot join right now, or null if it can. */
  joinBlocker(token) {
    if (this.blocked.has(token)) return 'removed';
    if (this.phase !== 'lobby') return 'started';
    if (this.players.size >= this.config.maxPlayers) return 'full';
    return null;
  }

  join(token, rawName) {
    const existing = this.byToken(token);
    if (existing) return existing;
    const blocker = this.joinBlocker(token);
    need(blocker !== 'removed', 'The host removed you from this game.');
    need(blocker !== 'started', 'The game has already started.');
    need(blocker !== 'full', 'The lobby is full.');

    const all = [...Array(AVATARS).keys()];
    const used = new Set([...this.players.values()].map((p) => p.avatar));
    const free = all.filter((n) => !used.has(n));
    const player = {
      id: randomBytes(6).toString('hex'),
      token,
      name: this.uniqueName(rawName),
      avatar: this.anyOf(free.length ? free : all),
      online: true,
      state: 'in', // in | out | removed
      byes: 0,
    };
    this.players.set(player.id, player);
    return player;
  }

  uniqueName(raw) {
    const clean = [...String(raw ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 16).join('');
    const base = clean || 'Mystery player';
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    return name;
  }

  // ---- Host: who is playing --------------------------------------------------

  setMaxPlayers(value) {
    const n = Math.round(Number(value));
    need(this.phase === 'lobby' && Number.isFinite(n), 'You can change this in the lobby.');
    this.config.maxPlayers = Math.min(PLAYER_LIMIT, Math.max(2, this.players.size, n));
  }

  activeIds() {
    if (this.phase !== 'lobby') return [...this.order];
    return [...this.players.keys()].filter((id) => !this.bench.has(id));
  }

  needBetweenSets() {
    need(this.phase === 'lobby' || this.phase === 'pairing', 'Wait until this set is over.');
  }

  sitOut(id) {
    this.needBetweenSets();
    need(this.activeIds().includes(id), 'That player is not in this set.');
    if (this.phase === 'pairing') this.dropFromOrder(id);
    this.bench.add(id);
  }

  /** Picks among those who have sat out least, so luck never benches one person twice in a row. */
  sitOutRandom() {
    const ids = this.activeIds();
    need(ids.length > 0, 'There is nobody to sit out.');
    const byes = (id) => this.players.get(id).byes;
    const fewest = Math.min(...ids.map(byes));
    this.sitOut(this.anyOf(ids.filter((id) => byes(id) === fewest)));
  }

  bringBack(id) {
    this.needBetweenSets();
    need(this.bench.delete(id), 'That player is not sitting out.');
    if (this.phase === 'pairing') this.order.push(id);
  }

  /** Takes an id out of the pairing order without disturbing any other pair. */
  dropFromOrder(id) {
    const i = this.order.indexOf(id);
    if (i < 0) return;
    if (this.order.length % 2 === 1) {
      const last = this.order.pop(); // the player without a partner fills the gap
      if (last !== id) this.order[i] = last;
    } else {
      const partner = this.order[i ^ 1];
      this.order.splice(i & ~1, 2);
      this.order.push(partner);
    }
  }

  remove(id) {
    const p = this.players.get(id);
    need(p && p.state !== 'removed', 'That player has already gone.');
    this.blocked.set(p.token, { id: p.id, name: p.name, avatar: p.avatar });

    if (this.phase === 'lobby') {
      this.bench.delete(id);
      this.players.delete(id);
      return;
    }
    const wasOut = p.state === 'out';
    p.state = 'removed';
    if (this.phase === 'champion' || wasOut) return;

    this.bench.delete(id);
    if (this.phase === 'pairing') {
      this.dropFromOrder(id);
      const left = [...this.order, ...this.bench];
      if (left.length === 1 && this.setNo > 1) this.crown(left[0]);
      else if (left.length < 2) this.toLobby();
      return;
    }

    // Mid-set: the opponent takes the place, even if they had already lost it.
    const pair = this.pairOf(id);
    if (pair && (!pair.winner || pair.winner === id)) {
      const other = pair.a === id ? pair.b : pair.a;
      pair.winner = this.players.get(other).state === 'in' ? other : null;
      pair.walkover = true;
    }
    if (this.allDecided()) {
      this.phase = 'reveal';
      this.deadline = null;
    }
  }

  unblock(id) {
    for (const [token, p] of this.blocked) if (p.id === id) this.blocked.delete(token);
  }

  // ---- Host: running the game --------------------------------------------------

  anyOf(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  shuffled(ids) {
    const list = [...ids];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  needEven(count) {
    need(count >= 2, 'You need at least two players.');
    need(count % 2 === 0, 'Odd number of players. Sit someone out or remove someone.');
  }

  start() {
    need(this.phase === 'lobby', 'The game has already started.');
    const ids = this.activeIds();
    this.needEven(ids.length);
    this.phase = 'pairing';
    this.setNo = 1;
    this.order = this.shuffled(ids);
  }

  backToLobby() {
    need(this.phase === 'pairing' && this.setNo === 1, 'The game is already under way.');
    const { bench } = this;
    this.toLobby();
    this.bench = bench;
  }

  shuffle() {
    need(this.phase === 'pairing', 'Pairs are locked once the set starts.');
    this.order = this.shuffled(this.order);
  }

  /** Swaps two players' places. Works between pairs and with the bench. */
  swap(x, y) {
    need(this.phase === 'pairing', 'Pairs are locked once the set starts.');
    const i = this.order.indexOf(x);
    const j = this.order.indexOf(y);
    need((i >= 0 || this.bench.has(x)) && (j >= 0 || this.bench.has(y)), 'That player is not in this set.');
    if (i >= 0) this.order[i] = y;
    if (j >= 0) this.order[j] = x;
    if (i >= 0 && j < 0) { this.bench.delete(y); this.bench.add(x); }
    if (j >= 0 && i < 0) { this.bench.delete(x); this.bench.add(y); }
  }

  startRound() {
    if (this.phase === 'pairing') {
      this.needEven(this.order.length);
      this.pairs = [];
      for (let i = 0; i < this.order.length; i += 2) {
        this.pairs.push({
          a: this.order[i],
          b: this.order[i + 1],
          marks: [], // winner id of each round that counted
          picks: {}, // id -> action, this round only
          last: null, // how the latest round went
          winner: null,
          walkover: false,
        });
      }
      for (const id of this.bench) this.players.get(id).byes++;
      this.round = 0;
    } else {
      need(this.phase === 'reveal', 'A round is already running.');
      need(!this.allDecided(), 'Every pair has a winner. Go to the next set.');
    }
    this.round++;
    for (const pair of this.pairs) pair.picks = {};
    this.phase = 'picking';
    this.deadline = this.now() + this.config.secondsPerRound * 1000;
  }

  nextSet() {
    need(this.phase === 'reveal' && this.allDecided(), 'Some pairs are still playing.');
    for (const pair of this.pairs) {
      for (const id of [pair.a, pair.b]) {
        const p = this.players.get(id);
        if (id !== pair.winner && p.state === 'in') p.state = 'out';
      }
    }
    const through = this.survivors();
    if (through.length === 0) return this.toLobby();
    if (through.length === 1) return this.crown(through[0]);
    this.setNo++;
    this.round = 0;
    this.pairs = [];
    this.bench = new Set();
    this.order = this.shuffled(through);
    this.phase = 'pairing';
  }

  crown(id) {
    this.phase = 'champion';
    this.champion = id;
    this.deadline = null;
  }

  // ---- Playing -----------------------------------------------------------------

  pairOf(id) {
    return this.pairs.find((pair) => pair.a === id || pair.b === id) ?? null;
  }

  decided(pair) {
    return pair.winner !== null || pair.walkover;
  }

  allDecided() {
    return this.pairs.every((pair) => this.decided(pair));
  }

  survivors() {
    return [...this.pairs.map((pair) => pair.winner).filter(Boolean), ...this.bench];
  }

  pick(id, action) {
    need(ACTIONS.includes(action), 'Pick rock, paper or scissors.');
    need(this.phase === 'picking', 'Time is up for this round.');
    const pair = this.pairOf(id);
    need(pair && !this.decided(pair), 'You are not playing this round.');
    pair.picks[id] = action;
  }

  /** Moves on once the deadline has passed. */
  tick() {
    if (this.deadline === null || this.now() < this.deadline) return;
    if (this.phase === 'picking') {
      this.phase = 'shake';
      this.deadline = this.now() + this.config.shakeMs;
    } else {
      this.resolve();
      this.phase = 'reveal';
      this.deadline = null;
    }
  }

  resolve() {
    const winsNeeded = Math.floor(this.config.roundsPerSet / 2) + 1;
    for (const pair of this.pairs) {
      if (this.decided(pair)) continue;
      const a = pair.picks[pair.a] ?? null;
      const b = pair.picks[pair.b] ?? null;
      const side = judge(a, b);
      const winner = side && pair[side];
      pair.last = { round: this.round, a, b, winner };
      if (!winner) continue; // a draw does not use up one of the rounds
      pair.marks.push(winner);
      if (pair.marks.filter((id) => id === winner).length >= winsNeeded) pair.winner = winner;
    }
  }
}
