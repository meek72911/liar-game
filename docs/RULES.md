# LIAR: rules, state machine, events (Phase A)

## Rules (all configurable per room, defaults first)
| Rule | Options | Default |
|---|---|---|
| Cards per play | 1-4 | 4 |
| Time to call LIAR | 5s / 8s / 12s | 8s |
| Turn timer | off / 30s / 45s / 90s | 45s (one card is auto-played on timeout, a true one if held) |
| After a challenge | next seat after the accused / loser leads | next seat |
| Who opens | holder of Ace of Spades / random | Ace of Spades |
| Win when | last play survives / hand empty | last play survives |
| Claims | rank rises each turn / free claim | rank rises |

Fixed: one 52-card deck, 3-5 players, dealt round-robin (3p: 18/17/17, 4p: 13 each, 5p: 11/11/10/10/10). First required rank is Ace; rank advances A,2..K,A after every resolved play. Nobody can challenge their own play.

**Free claim** (optional, per room, offline and pass-and-play too): the player picks 1 to 4 cards AND names any rank, freely each turn (for example two 4s called as two 6s). The rank does not have to rise. A challenge compares the cards with the rank that was named. The sequential challenge rule and everything else are unchanged. A turn timeout auto-plays one card and honestly claims its own rank. Plays without a valid rank (1 to 13) are rejected with 'bad-rank'.

## State machine
`lobby -> turn -> challenge -> (turn | reveal -> turn) ... -> finished -> (rematch) lobby`

- `turn`: only the player on turn may play 1..N cards from their hand, claiming the required rank.
- `challenge`: only the next player (after the one who played) may press LIAR! or "Let it go". If they let it go, or their own timer runs out, the right moves to the following player, skipping the one who played. Ends when someone challenges or every other player has let it go.
- `reveal`: played cards are public for a few seconds, pile moves to the loser, then play continues (or the game ends).
- `finished`: winner decided. Anyone can press Rematch (back to the lobby with the same people).

## Deterministic edge-case handling
- Out-of-turn challenges are rejected ('not-your-call'). Duplicate or late messages get "stale" (every state change bumps a sequence number the client must echo).
- Replayed / duplicate network events: each action carries a unique id; repeats are acknowledged and ignored. Actions with an old sequence number are rejected.
- Invalid turn, cards not held, 0 or too many cards, duplicate card ids: rejected with a message. Nothing changes.
- Challenge timeout: that player's turn to call is skipped and the right moves on. If all skip, play moves on and the rank advances.
- Empty hand before resolution: the player who plays their last card must survive the challenge window. If unchallenged they win. If challenged and honest, they win and the challenger takes the pile. If challenged and bluffing, they take the pile and play on.
- Disconnect: seat is held (default 60s). A refreshed browser resumes with its saved seat token. After the grace time the player is removed and their cards are dealt to the others. If the removed player was on turn, the turn passes on with the same rank. If they were the accused, the pile stays and play moves on. If only one player remains they win by forfeit.
- Room owner disconnects: host passes to the next connected player in join order immediately.
- Same seat opened in a second tab: the newer tab takes over, the older one is told.
- Rematch: back to the lobby, disconnected players dropped, host starts a fresh deal.
- Players cannot join a game in progress. 6th player is refused.

## Hidden information
The server sends each client only: its own hand, everyone's card counts, the pile size, and the last play as a count plus claimed rank. Card identities of a play are sent to everyone only at the reveal.

## Events (Socket.IO)
Client to server: `room:create`, `room:join`, `room:resume`, `room:start`, `room:config`, `room:rematch`, `room:leave`, `game:play {cardIds, seq, actionId}`, `game:challenge {seq, actionId}`, `game:pass {seq, actionId}`.
Server to client: `room:state` (a personalised snapshot, sent after every change), `session:replaced`.

## Acceptance criteria
See "Definition of done" in the mission. Each item maps to a test in `tests/` or a step in `scripts/screenshots.mjs`.
