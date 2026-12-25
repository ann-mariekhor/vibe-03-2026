// Sign-in, the shared clock and room codes. Used by the big screen and the phones.
//
// Everything about one game lives under rooms/CODE:
//   host, version, online   who runs the room, which code it runs, whether it is there
//   phones/UID              written by that phone: name, whether it is connected
//   picks/UID               written by that phone, readable only by it and the host
//   views/UID               written by the host: everything that one phone may show
//
// `firebase` comes from the vendor scripts in the page.

import { FIREBASE_CONFIG } from './firebase-config.js';

export const VERSION = 1; // raise when phones and host must run the same new code

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const emulator = local && new URLSearchParams(location.search).has('emulator');

let offset = 0; // server clock minus this device's clock, in milliseconds
export const now = () => Date.now() + offset;

/** Signs in without an account. The browser keeps the same identity after a reload. */
export async function signIn() {
  const config = emulator
    ? { apiKey: 'demo', projectId: 'demo-rps', databaseURL: 'http://127.0.0.1:9000/?ns=demo-rps-default-rtdb' }
    : FIREBASE_CONFIG;
  const app = firebase.initializeApp(config);
  if (emulator) {
    app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
    app.database().useEmulator('127.0.0.1', 9000);
  }
  const db = app.database();
  db.ref('.info/serverTimeOffset').on('value', (s) => { offset = s.val() || 0; });
  // A reload gets the same person back. Waiting for this avoids making a new one.
  const known = await new Promise((resolve) => {
    const stop = app.auth().onAuthStateChanged((user) => { stop(); resolve(user); });
  });
  const uid = known ? known.uid : (await app.auth().signInAnonymously()).user.uid;
  return { db, uid };
}

/** Calls back whenever the connection comes or goes, and shows the notice when it is gone. */
export function watchConnection(db, onConnect) {
  let ever = false;
  db.ref('.info/connected').on('value', (s) => {
    const up = s.val() === true;
    ever = ever || up;
    document.body.classList.toggle('offline', ever && !up);
    if (up) onConnect();
  });
}

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: easy to misread on a big screen
export const cleanCode = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

export function randomCode() {
  const numbers = crypto.getRandomValues(new Uint32Array(4));
  return Array.from(numbers, (n) => LETTERS[n % LETTERS.length]).join('');
}

/** Plain words for the setup mistakes that are easy to make. */
export function explain(error) {
  const text = `${error?.code} ${error?.message}`;
  if (/operation-not-allowed|admin-restricted/i.test(text)) return 'Anonymous sign-in is off in Firebase. Turn it on under Authentication.';
  if (/permission.denied/i.test(text)) return 'The database said no. Publish the rules from database.rules.json in Firebase.';
  if (/too-many-requests/i.test(text)) return 'Too many new players from this network in a short time. Try again in a few minutes.';
  if (/network/i.test(text)) return 'No internet connection. Check it and reload the page.';
  return 'Could not connect. Reload the page to try again.';
}
