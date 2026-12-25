# Best of Three

A rock paper scissors tournament for a room full of phones. One big screen runs the game, everyone else joins by QR code. No app and no accounts.

- **Big screen:** https://ann-mariekhor.github.io/vibe-03-2026/host.html
- **Players:** scan the QR code, or open https://ann-mariekhor.github.io/vibe-03-2026/ and type the four-letter code

## Run a game

1. Open the big screen page on the laptop and click **Open a lobby**.
2. Players scan the QR code and pick a name. Any internet connection works.
3. Click **Start game**, then follow the buttons at the bottom right.
4. Afterwards, click **Close lobby** in the lobby. This deletes the room and every name in it.

Keep the big screen's tab open and visible: the game runs in it. If it reloads or closes by accident, open it again in the same browser and the game carries on.

To try it alone, add `?bots=7` to the big screen's address for seven pretend players.

## How a game works

- **Lobby:** set how many places there are, choose how to play, sit people out or remove them. The game only starts with an even number of players.
- **Pairing:** pairs are drawn at random. Click two players to swap them, or shuffle everyone.
- **Round:** a few seconds to pick on the phone. All picks are revealed together on the big screen.
- **Set:** best of three by default, so first to two wins goes through.
- **Next set:** neighbours in the bracket meet, until one champion is left. The first draw is random, so who meets who later is too. The host can still swap or shuffle.

The big screen has three tabs once a game starts. They stay available in the lobby until the next game.

- **Game:** the pairs and the round being played.
- **Bracket:** the whole knockout, with the champion's path in green. Click a name to see that match round by round.
- **Stats:** a leaderboard, and how often rock, paper and scissors get picked and win.

Two ways to play:

- **One by one:** one pick per round. The host starts every round.
- **Queue:** everyone lines up all their picks for the set at once. The big screen then plays them out by itself.

The host can switch between them, and change the rounds per set (1 to 9, odd numbers only) and the seconds to pick (3 to 60), in the lobby and before every set. Hold + or − to change them quickly.

House rules:

- A draw leaves the box empty. One by one, the round is replayed. In a queue, pairs without a winner at the end play a tiebreaker queue.
- Not picking in time loses the round. In a queue, that goes for each empty slot. If neither player picks, it counts as a draw.
- Anyone sitting out goes straight into the next set.
- Removing someone during a set sends their opponent through.
- One browser is one player. A refresh or a locked phone keeps its place. A removed player stays out until the host lets them back in.

## Firebase setup

Needed once per Firebase project.

1. **Authentication:** turn on **Anonymous** under Sign-in method.
2. **Realtime Database:** create one in locked mode. Do not pick Firestore.
3. **Rules tab:** replace everything with [database.rules.json](database.rules.json) and click **Publish**. Do this again whenever that file changes.
4. **Project settings:** add a Web app and put its values in `js/firebase-config.js`. They are not passwords. The rules decide who can read and write.

What is stored: names, picks and results, under a random ID per browser. Only the host can read a whole room, and nobody but the player and the host can read a pick before it is revealed.

The free plan allows 100 connections at once, which covers a full lobby of 64.

## Code

Plain HTML, CSS and JavaScript with no build step. GitHub Pages serves the files as they are, so a push to `main` changes the live game.

| File | Holds |
| --- | --- |
| `host.html`, `js/host.js` | The big screen |
| `index.html`, `js/play.js` | The phone |
| `js/game.js`, `js/rules.js` | Tournament rules. No browser code |
| `js/bracket.js`, `js/stats.js` | Where everything goes in the bracket, and the numbers. No browser code |
| `js/scoreboard.js` | Draws the Bracket and Stats tabs |
| `js/views.js` | What each screen may see |
| `js/referee.js` | Runs the game in the host's browser and decides what each phone gets |
| `js/connection.js` | Firebase sign-in, shared clock and room codes |
| `js/shared.js`, `js/art.js` | Rendering, timer and the characters |
| `database.rules.json` | Who can read and write |
| `vendor/`, `fonts/` | Firebase 13.5.1 (Apache 2.0), qrcode-generator 2.0.4 (MIT), Patrick Hand (OFL). Do not edit |

- **Try it on this computer:** `npm start`, then open http://localhost:3000/vibe-03-2026/host.html
- **Test:** `npm test` (Node 22 or newer)
- **Test the database rules too:** run `npx firebase-tools emulators:start --project demo-rps` first. Add `?emulator` to the page address to play against it.

If phones and the big screen must update together, raise `VERSION` in `js/connection.js`. Phones with an older copy are then told to refresh.

The earlier version that ran on a laptop over Wi-Fi, without the internet, is under the tag `wifi-version`.
