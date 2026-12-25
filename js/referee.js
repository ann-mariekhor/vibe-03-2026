// Runs the game in the host's browser. It takes in what phones send, applies the
// host's clicks, and works out what each phone may see. It knows nothing about
// Firebase: host.js passes messages in and out, which keeps this easy to test.

import { Game } from './game.js';
import { ACTIONS, GameError, packPicks, unpackPicks } from './rules.js';

// A pick tapped in the last moment needs time to arrive. Phones stop at zero.
const GRACE_MS = 700;

const HOST_ACTIONS = {
  setMaxPlayers: (game, m) => game.setMaxPlayers(m.value),
  configure: (game, m) => game.configure(m),
  sitOut: (game, m) => game.sitOut(m.id),
  sitOutRandom: (game) => game.sitOutRandom(),
  bringBack: (game, m) => game.bringBack(m.id),
  remove: (game, m) => game.remove(m.id),
  unblock: (game, m) => game.unblock(m.id),
  start: (game) => game.start(),
  backToLobby: (game) => game.backToLobby(),
  shuffle: (game) => game.shuffle(),
  swap: (game, m) => game.swap(m.a, m.b),
  startRound: (game) => game.startRound(),
  nextSet: (game) => game.nextSet(),
  endGame: (game) => game.toLobby(),
};

export class Referee {
  /**
   * saved     what save() was last given, to carry on after a reload
   * now       the shared clock
   * publish   gets { uid: text } with every phone view that changed
   * onState   gets the state for the big screen
   * save      gets everything needed to carry on later
   */
  constructor({ saved, now, publish, onState, save }) {
    Object.assign(this, { now, publish, onState, save });
    this.game = new Game({ now, saved: saved?.game });
    this.asks = new Map(saved?.asks); // uid -> the last request to join that was dealt with
    this.phones = new Set();
    this.sent = new Map(); // uid -> the last view sent
  }

  /** Quietly ignores anything a phone may not do, such as a pick that came too late. */
  attempt(change) {
    try {
      change();
      return null;
    } catch (error) {
      if (!(error instanceof GameError)) throw error;
      return error.message;
    }
  }

  // ---- From the phones ----------------------------------------------------------

  phone(uid, data) {
    if (data) this.phones.add(uid);
    else { this.phones.delete(uid); this.sent.delete(uid); }
    if (data?.ask && this.asks.get(uid) !== data.ask) {
      this.asks.set(uid, data.ask);
      this.attempt(() => this.game.join(uid, data.name));
    }
    const player = this.game.byToken(uid);
    if (player) player.online = Boolean(data?.online);
    this.changed();
  }

  pick(uid, data) {
    const player = this.game.byToken(uid);
    if (!player || data?.turn !== this.game.turn) return;
    this.attempt(() => this.game.pick(player.id, unpackPicks(data.list)));
    this.changed();
  }

  // ---- From the host ----------------------------------------------------------------

  /** Returns a message to show if the rules do not allow it. */
  act(type, message = {}) {
    const problem = this.attempt(() => HOST_ACTIONS[type](this.game, message));
    this.changed();
    return problem;
  }

  /** Fills places with pretend players, for trying the game out alone. */
  addBots(count) {
    const names = ['Pebble', 'Origami', 'Snip', 'Boulder', 'Doodle', 'Nugget', 'Pickle', 'Noodle', 'Biscuit', 'Muffin', 'Pancake', 'Dumpling'];
    this.bots = Array.from({ length: count }, (_, i) => `bot-${i}`);
    this.bots.forEach((bot, i) => this.attempt(() => this.game.join(bot, names[i % names.length])));
    this.changed();
  }

  playBots() {
    const { game } = this;
    if (!this.bots || game.phase !== 'picking' || this.botTurn === game.turn) return;
    this.botTurn = game.turn;
    for (const bot of this.bots) {
      setTimeout(() => {
        const list = Array.from({ length: game.queueLength }, () => ACTIONS[Math.floor(Math.random() * 3)]);
        this.pick(bot, { turn: this.botTurn, list: packPicks(list) });
      }, Math.random() * 0.8 * (game.deadline - this.now()));
    }
  }

  // ---- Keeping everyone up to date -----------------------------------------------------

  changed() {
    clearTimeout(this.timer);
    const { deadline, phase } = this.game;
    if (deadline !== null) {
      const wait = Math.max(0, deadline - this.now()) + (phase === 'picking' ? GRACE_MS : 5);
      this.timer = setTimeout(() => { this.game.tick(); this.changed(); }, wait);
    }
    // Many things can change at once, like a whole room joining. One update covers them all.
    this.pending ??= setTimeout(() => { this.pending = null; this.flush(); }, 25);
    this.playBots();
  }

  flush() {
    const changes = {};
    for (const uid of this.phones) {
      const view = JSON.stringify(this.game.playerView(uid));
      if (this.sent.get(uid) === view) continue;
      this.sent.set(uid, view);
      changes[uid] = view;
    }
    if (Object.keys(changes).length) this.publish(changes);
    this.save({ game: this.game.toJSON(), asks: [...this.asks] });
    this.onState(this.game.hostView());
  }

  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.pending);
  }
}
