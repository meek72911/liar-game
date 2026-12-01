# LIAR

An online bluff card game for 3 to 5 friends. No sign-up: make a room, share the 4-letter code or invite link, play on phones or computers.

Card faces, back and hand layout are drawn in SVG/CSS (no image files). Preview the deck in dev with `npm run dev:client` then open `/gallery.html` (not part of the production build).

Style: dark emerald table, ivory cards, gold accents. Animated dealing, card selection, face-down plays, a dramatic LIAR! call, card flips, pile pickup and a winner screen. Respects "reduce motion".

## Run it on your computer
You need Node.js 20 or newer.

```
npm install
npm run build      # builds the site (dist/) and the server (dist-server/)
npm start          # open http://localhost:3001
```
Friends on the same Wi-Fi can open `http://<your-computer-IP>:3001`.

For development with live reload: `npm run dev:start` (server) in one terminal and `npm run dev:client` in another, then open http://localhost:5173.

## Test
```
npm run typecheck
npm test            # rules engine, 2,000 simulated games, 5-client online tests
npm run screenshots # drives 5 real Chrome windows through a full game, saves ./shots (git-ignored) (needs Google Chrome at /usr/bin/google-chrome; edit the path in scripts/screenshots.mjs if yours differs)
```

## How the game works
Read `docs/RULES.md`. House rules (cards per play, time to call LIAR, turn timer, who leads after a challenge, who opens, win condition) are chosen by the host in the lobby.

## Deploy on Render (free plan works)
The repo has a `render.yaml`, so Render can set everything up from it.
1. On render.com choose New, then Blueprint, and pick this GitHub repo. (Or New Web Service with: Build `npm ci --include=dev && npm run build`, Start `npm start`, Health check path `/healthz`.)
2. Environment: `NODE_VERSION=22` and `TRUST_PROXY=1` are in the blueprint. `PORT` is set by Render automatically. Optional: `ALLOWED_ORIGINS=https://<your-app>.onrender.com` to accept browser connections only from your own site (by default only same-site connections are accepted).
3. Open the URL Render shows, create a room, share the code or invite link.

Notes: rooms live in memory, so a restart or redeploy ends running games. The free plan sleeps when idle, so the first visit can take about a minute. Run one instance only. Check Render's current free-plan limits before relying on it. Any host that runs Node 20+ with WebSockets works the same way (`npm run build`, `npm start`, or the included `Dockerfile`).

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
