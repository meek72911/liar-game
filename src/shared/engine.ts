import {
  Card, GameEventInfo, GameView, Phase, RANK_LABELS, RevealInfo, RuleConfig, SUITS,
} from './types';

/** Returns an integer in [0, n). Server passes a crypto-backed one. */
export type Rng = (n: number) => number;

export const nextRank = (r: number) => (r >= 13 ? 1 : r + 1);

export function buildDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) deck.push({ id: RANK_LABELS[rank - 1] + suit, rank, suit });
  return deck;
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sortHand(cards: Card[]): Card[] {
  return cards.slice().sort((a, b) => a.rank - b.rank || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit));
}

export type Fail = { ok: false; error: string; message: string };
export type Ok = { ok: true };
export type Result = Ok | Fail;
const fail = (error: string, message: string): Fail => ({ ok: false, error, message });
const OK: Ok = { ok: true };

export class Game {
  seq = 0;
  phase: Phase = 'turn';
  /** Fixed seat order, includes players who have since been removed. */
  readonly seats: string[];
  private activeSet: Set<string>;
  hands: Record<string, Card[]> = {};
  pile: Card[] = [];
  turn: string | null = null;
  rank = 1;
  lastPlay: { playerId: string; cards: Card[]; claimRank: number } | null = null;
  passes: string[] = [];
  /** Sequential challenge: the one player who may call LIAR right now. */
  challenger: string | null = null;
  reveal: RevealInfo | null = null;
  winner: string | null = null;
  endReason: 'emptied' | 'forfeit' | null = null;
  event: GameEventInfo | null = null;

  constructor(seats: string[], readonly config: RuleConfig, private rng: Rng, hostId?: string) {
    if (seats.length < 3 || seats.length > 5) throw new Error('LIAR needs 3 to 5 players');
    if (new Set(seats).size !== seats.length) throw new Error('duplicate player ids');
    this.seats = seats.slice();
    this.activeSet = new Set(seats);
    const deck = shuffle(buildDeck(), rng);
    for (const s of seats) this.hands[s] = [];
    deck.forEach((c, i) => this.hands[seats[i % seats.length]].push(c)); // 52 = 18/17/17, 13x4, 11/11/10/10/10 ...
    for (const s of seats) this.hands[s] = sortHand(this.hands[s]);
    this.rank = 1;
    if (config.firstPlayer === 'aceOfSpades') {
      this.turn = seats.find((s) => this.hands[s].some((c) => c.id === 'AS')) ?? seats[0];
    } else if (config.firstPlayer === 'host' && hostId && seats.includes(hostId)) {
      this.turn = hostId;
    } else {
      this.turn = seats[rng(seats.length)];
    }
    this.event = { type: 'start', playerId: this.turn };
  }

  get order(): string[] {
    return this.seats.filter((s) => this.activeSet.has(s));
  }
  isActive(id: string) {
    return this.activeSet.has(id);
  }

  private nextActiveAfter(id: string): string {
    const n = this.seats.length;
    const start = this.seats.indexOf(id);
    for (let i = 1; i <= n; i++) {
      const s = this.seats[(start + i) % n];
      if (this.activeSet.has(s)) return s;
    }
    return id;
  }

  private bump(event: GameEventInfo | null) {
    this.seq++;
    this.event = event;
  }

  // ---- actions -------------------------------------------------------------

  play(pid: string, cardIds: string[], seq: number, claimRank?: number): Result {
    if (this.phase === 'finished') return fail('finished', 'The game is over.');
    if (seq !== this.seq) return fail('stale', 'That moment has passed.');
    if (this.phase !== 'turn') return fail('wrong-phase', 'You cannot play right now.');
    if (!this.isActive(pid)) return fail('not-in-game', 'You are not in this game.');
    if (this.turn !== pid) return fail('not-your-turn', 'It is not your turn.');
    if (!Array.isArray(cardIds) || cardIds.length < 1 || cardIds.length > this.config.maxCardsPerPlay)
      return fail('bad-count', `Play between 1 and ${this.config.maxCardsPerPlay} cards.`);
    if (new Set(cardIds).size !== cardIds.length) return fail('duplicate-card', 'Duplicate cards.');
    const hand = this.hands[pid];
    const cards: Card[] = [];
    for (const id of cardIds) {
      const c = hand.find((h) => h.id === id);
      if (!c) return fail('not-in-hand', 'You do not hold that card.');
      cards.push(c);
    }
    let claim = this.rank;
    if (this.config.freeClaim) {
      if (typeof claimRank !== 'number' || !Number.isInteger(claimRank) || claimRank < 1 || claimRank > 13) return fail('bad-rank', 'Pick the rank you are claiming.');
      claim = claimRank;
    }
    this.hands[pid] = hand.filter((h) => !cardIds.includes(h.id));
    this.pile.push(...cards);
    this.lastPlay = { playerId: pid, cards, claimRank: claim };
    this.passes = [];
    if (this.hands[pid].length === 0 && this.config.winCondition === 'immediate') {
      this.winner = pid;
      this.endReason = 'emptied';
      this.phase = 'finished';
      this.turn = null;
      this.bump({ type: 'win', playerId: pid });
      return OK;
    }
    this.phase = 'challenge';
    this.challenger = this.nextActiveAfter(pid);
    this.turn = null;
    this.bump({ type: 'play', playerId: pid });
    return OK;
  }

  challenge(pid: string, seq: number): Result {
    if (this.phase === 'finished') return fail('finished', 'The game is over.');
    if (seq !== this.seq || this.phase !== 'challenge' || !this.lastPlay)
      return fail('stale', 'Too late. That play was already settled.');
    if (!this.isActive(pid)) return fail('not-in-game', 'You are not in this game.');
    if (pid === this.lastPlay.playerId) return fail('self-challenge', 'You cannot challenge your own play.');
    if (pid !== this.challenger) return fail('not-your-call', 'It is not your turn to call LIAR.');
    const { playerId: accusedId, cards, claimRank } = this.lastPlay;
    const truthful = cards.every((c) => c.rank === claimRank);
    const collectorId = truthful ? pid : accusedId;
    const pileSize = this.pile.length;
    this.hands[collectorId] = sortHand([...this.hands[collectorId], ...this.pile]);
    this.pile = [];
    const accusedEmpty = this.hands[accusedId].length === 0;
    const winnerId = truthful && accusedEmpty ? accusedId : null;
    this.reveal = { accusedId, challengerId: pid, cards, claimRank, truthful, collectorId, pileSize, winnerId };
    this.phase = 'reveal';
    this.passes = [];
    this.bump({ type: 'challenge', playerId: pid });
    return OK;
  }

  pass(pid: string, seq: number): Result {
    if (this.phase === 'finished') return fail('finished', 'The game is over.');
    if (seq !== this.seq || this.phase !== 'challenge' || !this.lastPlay) return fail('stale', 'That moment has passed.');
    if (!this.isActive(pid)) return fail('not-in-game', 'You are not in this game.');
    if (pid === this.lastPlay.playerId) return fail('self-pass', 'It is your own play.');
    if (pid !== this.challenger) return fail('not-your-call', 'It is not your turn to call LIAR.');
    this.passOn('pass-through');
    return OK;
  }

  /** The current challenger lets it go. The right moves on; if nobody is left, play continues. */
  private passOn(kind: 'timeout' | 'pass-through') {
    const lp = this.lastPlay!;
    if (this.challenger && !this.passes.includes(this.challenger)) this.passes.push(this.challenger);
    const next = this.challenger ? this.nextActiveAfter(this.challenger) : null;
    if (!next || next === lp.playerId || this.passes.includes(next)) { this.challenger = null; this.settleUnchallenged(kind); return; }
    this.challenger = next;
    this.seq++; // visible change for everyone
    this.event = null;
  }

  /** The challenger's right moved because they left the table. */
  private maybeCloseWindowEarly(next?: string) {
    if (this.phase !== 'challenge' || !this.lastPlay) return;
    if (this.challenger && this.isActive(this.challenger)) return;
    const n = next && this.isActive(next) ? next : null;
    if (!n || n === this.lastPlay.playerId || this.passes.includes(n)) { this.challenger = null; this.settleUnchallenged('pass-through'); return; }
    this.challenger = n;
  }

  /** Timer path: the current challenger ran out of time, which counts as letting it go. */
  closeWindow(seq: number): Result {
    if (seq !== this.seq || this.phase !== 'challenge') return fail('stale', 'stale timer');
    this.passOn('timeout');
    return OK;
  }

  private settleUnchallenged(kind: 'timeout' | 'pass-through') {
    const lp = this.lastPlay!;
    const accusedId = lp.playerId;
    if (this.isActive(accusedId) && this.hands[accusedId].length === 0) {
      this.winner = accusedId;
      this.endReason = 'emptied';
      this.phase = 'finished';
      this.turn = null;
      this.bump({ type: 'win', playerId: accusedId });
      return;
    }
    this.rank = nextRank(this.rank);
    this.turn = this.nextActiveAfter(accusedId);
    this.phase = 'turn';
    this.passes = [];
    this.bump({ type: kind === 'timeout' ? 'timeout' : 'pass-through', playerId: accusedId, detail: 'unchallenged' });
  }

  /** Timer path: reveal has been on screen long enough. */
  finishReveal(seq: number): Result {
    if (seq !== this.seq || this.phase !== 'reveal' || !this.reveal) return fail('stale', 'stale timer');
    const r = this.reveal;
    if (r.winnerId && this.isActive(r.winnerId)) {
      this.winner = r.winnerId;
      this.endReason = 'emptied';
      this.phase = 'finished';
      this.turn = null;
      this.bump({ type: 'win', playerId: r.winnerId });
      return OK;
    }
    this.rank = nextRank(this.rank);
    const lead = this.config.afterChallenge === 'loserLeads' ? r.collectorId : r.accusedId;
    this.turn = this.isActive(lead) && this.config.afterChallenge === 'loserLeads' ? lead : this.nextActiveAfter(lead);
    this.phase = 'turn';
    this.lastPlay = null;
    this.bump(null);
    return OK;
  }

  /** Timer path: the player on turn ran out of time. One card, preferring a true one. */
  autoPlay(seq: number): Result {
    if (seq !== this.seq || this.phase !== 'turn' || !this.turn) return fail('stale', 'stale timer');
    const pid = this.turn;
    const hand = this.hands[pid];
    const pick = hand.find((c) => c.rank === this.rank) ?? hand[0];
    const res = this.play(pid, [pick.id], seq, pick.rank); // free claim: an honest claim of that card
    if (res.ok) this.event = { type: 'timeout', playerId: pid, detail: 'auto-played' };
    return res;
  }

  /** Player left or their seat grace expired. Their cards are dealt to the remaining players. */
  removePlayer(pid: string): Result {
    if (!this.isActive(pid)) return fail('not-in-game', 'Not in game.');
    if (this.phase === 'finished') return OK;
    const wasTurn = this.turn === pid;
    const hand = this.hands[pid];
    delete this.hands[pid];
    const next = this.nextActiveAfter(pid);
    this.activeSet.delete(pid);
    this.passes = this.passes.filter((p) => p !== pid);
    const rest = this.order;
    if (rest.length < 2) {
      this.winner = rest[0] ?? null;
      this.endReason = 'forfeit';
      this.phase = 'finished';
      this.turn = null;
      this.pile = [];
      this.bump({ type: 'removed', playerId: pid });
      return OK;
    }
    const startIdx = Math.max(0, rest.indexOf(next));
    hand.forEach((c, i) => {
      const t = rest[(startIdx + i) % rest.length];
      this.hands[t] = sortHand([...this.hands[t], c]);
    });
    if (this.phase === 'turn' && wasTurn) this.turn = next; // rank unchanged, nobody played
    this.bump({ type: 'removed', playerId: pid });
    if (this.phase === 'challenge' && this.lastPlay) {
      if (this.lastPlay.playerId === pid) {
        // The accused left. Their cards stay in the pile; play moves on.
        this.rank = nextRank(this.rank);
        this.turn = next;
        this.phase = 'turn';
        this.passes = [];
        this.lastPlay = null;
        this.event = { type: 'removed', playerId: pid };
      } else {
        this.maybeCloseWindowEarly(next);
      }
    }
    return OK;
  }

  // ---- views ---------------------------------------------------------------

  counts(): Record<string, number> {
    const c: Record<string, number> = {};
    for (const s of this.order) c[s] = this.hands[s].length;
    return c;
  }

  /** What one player is allowed to see. Opponent cards are never included before a reveal. */
  view(pid: string): GameView {
    return {
      seq: this.seq,
      phase: this.phase,
      order: this.order,
      counts: this.counts(),
      pile: this.pile.length,
      rank: this.rank,
      turn: this.turn,
      lastPlay: this.lastPlay
        ? { playerId: this.lastPlay.playerId, count: this.lastPlay.cards.length, claimRank: this.lastPlay.claimRank }
        : null,
      passes: this.passes.slice(),
      challenger: this.phase === 'challenge' ? this.challenger : null,
      hand: this.isActive(pid) ? sortHand(this.hands[pid]) : null,
      reveal: this.phase === 'reveal' || (this.phase === 'finished' && this.reveal) ? this.reveal : null,
      winner: this.winner,
      endReason: this.endReason,
      event: this.event,
      config: this.config,
    };
  }

  /** Invariant check used by tests: all 52 cards exist exactly once. */
  totalCards(): number {
    return this.order.reduce((n, s) => n + this.hands[s].length, 0) + this.pile.length;
  }
}
