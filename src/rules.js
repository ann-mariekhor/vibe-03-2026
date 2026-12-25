export const ACTIONS = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

export const DEFAULT_CONFIG = {
  maxPlayers: 16,
  roundsPerSet: 3,
  secondsPerRound: 10,
  shakeMs: 2400,
};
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
