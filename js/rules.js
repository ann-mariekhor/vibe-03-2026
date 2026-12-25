export const ACTIONS = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

export const DEFAULT_CONFIG = {
  maxPlayers: 16,
  roundsPerSet: 3,
  mode: 'live', // live: one pick per round. queue: every pick up front, then it plays out.
  secondsPerRound: 10, // time for one pick in live mode
  secondsPerQueue: 15, // time for the whole queue in queue mode
  shakeMs: 2400,
  revealMs: 3200, // how long each result stays up while a queue plays out
};
export const MODES = ['live', 'queue'];
export const ROUND_LIMIT = 9;
export const SECONDS = { min: 5, max: 60 };
export const PLAYER_LIMIT = 64;
export const AVATARS = 24;

/** A rule was broken. The message is safe to show to people. */
export class GameError extends Error {}

export function need(condition, message) {
  if (!condition) throw new GameError(message);
}

/** 'a', 'b' or null for a draw. Not picking loses to any pick. */
export function judge(a, b) {
  if (a === b) return null;
  if (!a) return 'b';
  if (!b) return 'a';
  return BEATS[a] === b ? 'a' : 'b';
}

// Picks travel as one letter each, with - for an empty slot: "rp-".
const LETTER = { r: 'rock', p: 'paper', s: 'scissors', '-': null };
export const packPicks = (picks) => picks.map((pick) => (pick ? pick[0] : '-')).join('');
export const unpackPicks = (text) => [...String(text)].map((letter) => LETTER[letter] ?? null);
