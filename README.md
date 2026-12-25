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

- **Lobby:** set how many places there are, sit people out or remove them. The game only starts with an even number of players.
- **Pairing:** pairs are drawn at random. Click two players to swap them, or shuffle everyone.
- **Round:** 10 seconds to pick on the phone. All picks are revealed together on the big screen.
- **Set:** first to two wins goes through. The host starts every round.
- **Next set:** the winners are paired up again until one champion is left.

House rules:

- A draw leaves the box empty and is replayed, so a set can run past three rounds.
- Not picking in time loses the round. If neither player picks, it counts as a draw.
- Anyone sitting out goes straight into the next set.
- Removing someone during a set sends their opponent through.
- One device is one player. A refresh or a locked phone keeps its place. A removed device stays out until the host lets it back in.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to run on |
| `SECONDS_PER_ROUND` | `10` | Time to pick |
| `PUBLIC_URL` | this computer's Wi-Fi address | Address in the QR code |
| `HOST_KEY` | random | Key for opening the host screen from another device. The full link is printed at startup |

The host screen only opens on the computer running the game, or with the key. The game lives in memory, so restarting the server clears it.

## Code

- `src/game.js`: tournament rules, no networking
- `src/views.js`: what each screen may see. Picks stay on the server until the reveal
- `src/server.js`, `src/pages.js`: live connections, pages and the QR code
- `public/`: `host.*` is the big screen, `play.*` is the phone, `art.js` draws the characters

Run the tests with `npm test`.

## Next

- [ ] Choose the number of rounds per set in the lobby (`roundsPerSet` in `src/rules.js` already drives the rules and the boxes)
- [ ] Choose the seconds per round in the lobby (`secondsPerRound`, same place)
- [ ] Queue mode: pick three actions in 15 seconds, then watch them play out on the big screen
