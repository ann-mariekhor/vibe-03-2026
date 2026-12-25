import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Game } from './game.js';
import { createPages, joinUrls } from './pages.js';
import { DEFAULT_CONFIG, GameError } from './rules.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST_KEY = process.env.HOST_KEY || randomBytes(4).toString('hex');

const game = new Game({
  config: {
    secondsPerRound: Number(process.env.SECONDS_PER_ROUND) || DEFAULT_CONFIG.secondsPerRound,
    secondsPerQueue: Number(process.env.SECONDS_PER_QUEUE) || DEFAULT_CONFIG.secondsPerQueue,
    shakeMs: Number(process.env.SHAKE_MS) || DEFAULT_CONFIG.shakeMs,
    revealMs: Number(process.env.REVEAL_MS) || DEFAULT_CONFIG.revealMs,
  },
});
const hosts = new Set(); // sockets showing the big screen
const phones = new Map(); // token -> socket, so one device is one player

/** Only this computer runs the game, unless the link has the host key in it. */
function mayHost(req) {
  const url = new URL(req.url, 'http://localhost');
  if (url.searchParams.get('key') === HOST_KEY) return true;
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  // Checking the Host header too keeps a tunnel from turning every visitor into a host.
  return local && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
}

const server = createServer(createPages({ port: PORT, mayHost }));
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 2048,
  verifyClient: ({ origin, req }) => {
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  },
});

function say(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

// Many things can change at once, like a whole room joining. Sending one update
// for all of them keeps the work per change from growing with the room.
let pending = null;
function broadcast() {
  pending ??= setTimeout(() => { pending = null; sendState(); }, 25);
}

function sendState() {
  if (hosts.size) {
    const state = { ...game.hostView(), joinUrls: joinUrls(PORT) };
    for (const socket of hosts) say(socket, { type: 'state', state });
  }
  for (const [token, socket] of phones) say(socket, { type: 'state', state: game.playerView(token) });
}

let timer;
function changed() {
  clearTimeout(timer);
  if (game.deadline !== null) {
    timer = setTimeout(() => { game.tick(); changed(); }, Math.max(0, game.deadline - Date.now()) + 5);
  }
  broadcast();
}

const HOST_ACTIONS = {
  setMaxPlayers: (m) => game.setMaxPlayers(m.value),
  configure: (m) => game.configure(m),
  sitOut: (m) => game.sitOut(m.id),
  sitOutRandom: () => game.sitOutRandom(),
  bringBack: (m) => game.bringBack(m.id),
  remove: (m) => game.remove(m.id),
  unblock: (m) => game.unblock(m.id),
  start: () => game.start(),
  backToLobby: () => game.backToLobby(),
  shuffle: () => game.shuffle(),
  swap: (m) => game.swap(m.a, m.b),
  startRound: () => game.startRound(),
  nextSet: () => game.nextSet(),
  endGame: () => game.toLobby(),
};

function setOnline(token, online) {
  const player = game.byToken(token);
  if (player) player.online = online;
}

function handlePlayer(socket, message) {
  if (message.type === 'hello') {
    if (socket.token) return;
    const token = /^[0-9a-f]{32}$/.test(message.token) ? message.token : randomBytes(16).toString('hex');
    const previous = phones.get(token);
    socket.token = token;
    phones.set(token, socket);
    if (previous) {
      say(previous, { type: 'superseded' });
      previous.close();
    }
    setOnline(token, true);
    say(socket, { type: 'welcome', token });
    return changed();
  }
  if (!socket.token || phones.get(socket.token) !== socket) return;
  if (message.type === 'join') {
    game.join(socket.token, message.name);
  } else if (message.type === 'pick') {
    const player = game.byToken(socket.token);
    if (!player) return;
    game.pick(player.id, message.picks);
  } else return;
  changed();
}

wss.on('connection', (socket, req) => {
  const isHost = new URL(req.url, 'http://localhost').searchParams.get('role') === 'host';
  if (isHost && !mayHost(req)) return socket.close(4003, 'Not the host');

  socket.alive = true;
  socket.on('pong', () => { socket.alive = true; });
  socket.on('error', () => {});
  socket.on('message', (raw) => {
    try {
      const message = JSON.parse(raw);
      if (!message || typeof message !== 'object') return;
      if (!isHost) return handlePlayer(socket, message);
      if (!Object.hasOwn(HOST_ACTIONS, message.type)) return;
      HOST_ACTIONS[message.type](message);
      changed();
    } catch (error) {
      if (error instanceof GameError) say(socket, { type: 'error', message: error.message });
      else if (!(error instanceof SyntaxError)) console.error(error);
    }
  });
  socket.on('close', () => {
    hosts.delete(socket);
    if (socket.token && phones.get(socket.token) === socket) {
      phones.delete(socket.token);
      setOnline(socket.token, false);
      broadcast();
    }
  });
  if (isHost) {
    hosts.add(socket);
    broadcast();
  }
});

// Phones that lock or walk out of range never say goodbye, so ask.
setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.alive) { socket.terminate(); continue; }
    socket.alive = false;
    socket.ping();
  }
}, 5000).unref();

// The websocket server re-emits the http server's errors, so listen there.
wss.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${PORT} is already in use. Try: PORT=${PORT + 1} npm start`);
  process.exit(1);
});

server.listen(PORT, () => {
  const [url] = joinUrls(PORT);
  console.log(`
  Best of Three is running

  Big screen (this computer)   http://localhost:${PORT}/host
  Players join at              ${url}
  Host from another device     ${url}/host?key=${HOST_KEY}
`);
});
