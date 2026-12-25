// Things both screens need: gentle re-rendering, the timer and short messages.

import { now } from './connection.js';

export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---- Rendering -------------------------------------------------------------------
// Each update renders the whole screen to HTML, then changes only what differs.
// Untouched elements keep their animations, focus and hover. `data-key` keeps an
// element's identity as lists move around; `data-live` marks parts left alone.

const keyOf = (node) => node.dataset?.key;
const isLive = (node) => node.dataset?.live !== undefined;

function patchNode(have, want) {
  if (have.nodeType !== Node.ELEMENT_NODE) {
    if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue;
    return;
  }
  if (isLive(have)) return;
  for (const { name } of [...have.attributes]) if (!want.hasAttribute(name)) have.removeAttribute(name);
  for (const { name, value } of want.attributes) if (have.getAttribute(name) !== value) have.setAttribute(name, value);
  patchChildren(have, want);
}

function patchChildren(from, to) {
  const keyed = new Map();
  for (const child of from.children) if (keyOf(child)) keyed.set(keyOf(child), child);
  let current = from.firstChild;
  for (const want of [...to.childNodes]) {
    const key = keyOf(want);
    let match = key ? keyed.get(key) : current;
    if (match && (match.nodeName !== want.nodeName || keyOf(match) !== key)) match = null;
    if (!match) { from.insertBefore(want, current); continue; }
    if (match === current) current = current.nextSibling;
    else from.insertBefore(match, current);
    patchNode(match, want);
  }
  while (current) {
    const next = current.nextSibling;
    current.remove();
    current = next;
  }
}

export function render(root, html) {
  const next = document.createElement(root.tagName);
  next.innerHTML = html;
  patchChildren(root, next);
}

// ---- Timer --------------------------------------------------------------------------

let endsAt = null;
let total = 1;

export function setTimer(state) {
  endsAt = state.phase === 'picking' ? state.endsAt : null;
  const { mode, secondsPerRound, secondsPerQueue } = state.config;
  total = 1000 * (mode === 'queue' ? secondsPerQueue : secondsPerRound);
}

export const timeLeft = () => (endsAt === null ? 0 : Math.max(0, endsAt - now()));

export const timerHTML = () => (
  '<div class="timer" data-key="timer" data-live role="timer"><b></b><span><i></i></span></div>');

setInterval(() => {
  const timer = document.querySelector('.timer');
  if (!timer || endsAt === null) return;
  const left = timeLeft();
  const seconds = String(Math.ceil(left / 1000));
  const number = timer.firstElementChild;
  if (number.textContent !== seconds) number.textContent = seconds;
  timer.querySelector('i').style.transform = `scaleX(${Math.min(1, left / total)})`;
  timer.classList.toggle('hurry', left <= 3000);
}, 60);

// ---- Staying awake -----------------------------------------------------------------------

/** Asks the device not to dim. Browsers drop this when the page is hidden, so ask again on return. */
export function stayAwake() {
  const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', ask);
  ask();
}

// ---- Messages ----------------------------------------------------------------------------

let toastTimer;
export function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}
