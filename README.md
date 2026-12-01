# LIAR

An online bluff card game for 3 to 5 friends. No sign-up: make a room, share the 4-letter code or invite link, play on phones or computers.

Card faces, back and hand layout are drawn in SVG/CSS (no image files). Preview the deck in dev with `npm run dev:client` then open `/gallery.html` (not part of the production build).

Style: dark emerald table, ivory cards, gold accents. Animated dealing, card selection, face-down plays, a dramatic LIAR! call, card flips, pile pickup and a winner screen. Respects "reduce motion".

## Run it on your computer
You need Node.js 20 or newer.

```
npm install
npm run build
npm start          # open http://localhost:3001
```
Friends on the same Wi-Fi can open `http://<your-computer-IP>:3001`.

For development with live reload: `npm run dev:server` in one terminal and `npm run dev:client` in another, then open http://localhost:5173.

## Test
```
npm run typecheck
npm test            # rules engine, 2,000 simulated games, 5-client online tests
npm run screenshots # drives 5 real Chrome windows through a full game, saves ./shots (git-ignored) (needs Google Chrome at /usr/bin/google-chrome; edit the path in scripts/screenshots.mjs if yours differs)
```

## How the game works
Read `docs/RULES.md`. House rules (cards per play, time to call LIAR, turn timer, who leads after a challenge, who opens, win condition) are chosen by the host in the lobby.

## Deploy free or cheap
It is one Node process that serves the built site and the game server together (WebSockets needed). Rooms live in memory, so a restart ends running games.

1. Push this folder to a Git host (a private repo is fine).
2. Pick a host that runs a long-lived Node web service with WebSocket support, for example Render, Railway, Fly.io or a small VPS.
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Port: the host's `PORT` variable is read automatically.
3. Open the URL the host gives you and share the room code.

Notes: free tiers of some hosts put the app to sleep when idle, so the first visit can take about a minute to wake. Use one instance only (rooms are not shared between instances). Check each host's current free-plan limits before relying on it.

## Limits
- Rooms are in memory: restarting the server ends all games.
- One server instance only.
- No accounts, chat, sound or spectators (a removed player can only watch the final screen).
- Not tested on real iPhones or Android phones, only in desktop Chrome at phone and desktop sizes.

## Server settings (all optional)
`PORT` (default 3001), `ALLOWED_ORIGINS` (comma list of allowed browser origins; default is same host only), `TRUST_PROXY=1` when behind a proxy so per-IP limits use `X-Forwarded-For`, `MAX_CONN_PER_IP` (default 10), `MAX_ROOM_CREATES` (default 5 per 10 minutes per IP). A `Dockerfile` is included.

## Privacy
No accounts, cookies or tracking. Nicknames and hands live in server memory only while a room exists. See the Privacy note on the landing page.

## License
MIT
