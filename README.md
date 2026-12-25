# Best of Three

A rock paper scissors tournament for a room full of phones. One big screen runs the game, everyone else joins by QR code.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm start
```

1. Open `http://localhost:3000/host` on the computer connected to the big screen.
2. Players scan the QR code. Phones must be on the same Wi-Fi.
3. If macOS asks whether Node may accept incoming connections, allow it. Phones cannot join otherwise.

To try it alone, run `npm run bots -- 7` in a second terminal to add seven pretend players.

## How a game works

- **Lobby:** set how many places there are, choose how to play, sit people out or remove them. The game only starts with an even number of players.
- **Pairing:** pairs are drawn at random. Click two players to swap them, or shuffle everyone.
- **Round:** a few seconds to pick on the phone. All picks are revealed together on the big screen.
- **Set:** best of three by default, so first to two wins goes through.
- **Next set:** the winners are paired up again until one champion is left.

Two ways to play:

- **One by one:** one pick per round. The host starts every round.
- **Queue:** everyone lines up all their picks for the set at once. The big screen then plays them out by itself.

The host can switch between them, and change the rounds per set (1 to 9, odd numbers only) and the seconds to pick (5 to 60), in the lobby and before every set.

House rules:

- A draw leaves the box empty. One by one, the round is replayed. In a queue, pairs without a winner at the end play a tiebreaker queue.
- Not picking in time loses the round. In a queue, that goes for each empty slot. If neither player picks, it counts as a draw.
- Anyone sitting out goes straight into the next set.
- Removing someone during a set sends their opponent through.
- One device is one player. A refresh or a locked phone keeps its place. A removed device stays out until the host lets it back in.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to run on |
| `SECONDS_PER_ROUND` | `10` | Starting value for the seconds per pick |
| `SECONDS_PER_QUEUE` | `15` | Starting value for the seconds per queue |
| `PUBLIC_URL` | this computer's Wi-Fi address | Address in the QR code |
| `HOST_KEY` | random | Key for opening the host screen from another device. The full link is printed at startup |

The host screen only opens on the computer running the game, or with the key. The game lives in memory, so restarting the server clears it.

## Code

- `src/game.js`: tournament rules, no networking
- `src/views.js`: what each screen may see. Picks stay on the server until the reveal
- `src/server.js`, `src/pages.js`: live connections, pages and the QR code
- `public/`: `host.*` is the big screen, `play.*` is the phone, `art.js` draws the characters

Run the tests with `npm test`.
