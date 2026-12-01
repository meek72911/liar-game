// Computer opponents for offline play. Pure functions over what a player can legally see.
import type { Card, GameView } from './types';
import type { Rng } from './engine';

export type Level = 'easy' | 'normal' | 'hard';
export type Move = { kind: 'play'; cardIds: string[]; claimRank?: number } | { kind: 'challenge' } | { kind: 'pass' };

const roll = (rng: Rng, pct: number) => rng(100) < pct;

/** Per-bot style. bluff and suspicion shift percentages; think scales thinking time. */
export interface Traits { bluff: number; suspicion: number; think: number }
export const NEUTRAL: Traits = { bluff: 0, suspicion: 0, think: 1 };
export interface Persona { traits: Traits; tagline: string; lines: { caught: string[]; wrong: string[]; busted: string[]; win: string[]; close: string[] } }
export const PERSONAS: Record<string, Persona> = {
  Vinnie: { tagline: 'Reckless. Bluffs a lot.', traits: { bluff: 20, suspicion: -5, think: 0.8 }, lines: { caught: ['Gotcha, pal.', 'Too easy.'], wrong: ['Beginner luck.', 'Ah, forget it.'], busted: ['You got me. This time.', 'Lucky guess.'], win: ['Read it and weep!'], close: ['Almost out, baby.'] } },
  Mona: { tagline: 'Suspicious. Calls everything.', traits: { bluff: -5, suspicion: 15, think: 1.1 }, lines: { caught: ['I knew it.', 'I never trust a smile.'], wrong: ['Hm. I was sure.', 'Next time.'], busted: ['Clever.', 'You saw that?'], win: ['Honesty pays. Sometimes.'], close: ['Watch me.'] } },
  Sal: { tagline: 'Cautious. Rarely lies.', traits: { bluff: -15, suspicion: 0, think: 1.2 }, lines: { caught: ['Nothing personal.', 'Numbers do not lie.'], wrong: ['Noted.', 'My mistake.'], busted: ['Rare slip.', 'Hm.'], win: ['Patience.'], close: ['Quiet now.'] } },
  Dolly: { tagline: 'Sly. Bluffs with a smile.', traits: { bluff: 10, suspicion: 5, think: 1 }, lines: { caught: ['Sweet of you to try.', 'Oh honey.'], wrong: ['Oops!', 'Cute.'], busted: ['You wound me.', 'Ha. Good eye.'], win: ['Thanks for the cards!'], close: ['Look at that.'] } },
  Rico: { tagline: 'Steady. Hard to read.', traits: { bluff: 0, suspicion: 0, think: 1 }, lines: { caught: ['Liar.', 'Pick it up.'], wrong: ['Fair play.', 'I will take it.'], busted: ['Well played.', 'Fine.'], win: ['Good game.'], close: ['Close now.'] } },
};

/** What the hard bots remember: how often each player has been caught lying when challenged. */
export class BotMemory {
  private lies: Record<string, number> = {};
  private seen: Record<string, number> = {};
  observe(accusedId: string, truthful: boolean) {
    this.seen[accusedId] = (this.seen[accusedId] ?? 0) + 1;
    if (!truthful) this.lies[accusedId] = (this.lies[accusedId] ?? 0) + 1;
  }
  /** Estimated chance this player lies, 0..1 (prior 0.4, fades toward evidence). */
  lieRate(id: string) {
    const n = this.seen[id] ?? 0;
    return (0.4 * 3 + (this.lies[id] ?? 0)) / (3 + n);
  }
}
export interface Mind { traits?: Traits; memory?: BotMemory }

/** Cards that are cheapest to throw away as a bluff: from ranks we hold the fewest copies of. */
function junkFirst(cards: Card[], hand: Card[], rng: Rng): Card[] {
  const copies = (c: Card) => hand.filter((h) => h.rank === c.rank).length;
  return cards.slice().sort((a, b) => copies(a) - copies(b) || rng(3) - 1);
}

/** Choose cards to play on our turn. Always legal. */
/** Free claim: any rank may be named. Tell the truth about the biggest group, or throw junk and name a rank we do not hold. */
function decideFreePlay(view: GameView, level: Level, rng: Rng, mind: Mind): Move {
  const hand = view.hand ?? [];
  const max = Math.max(1, view.config.maxCardsPerPlay);
  const held = (r: number) => hand.filter((c) => c.rank === r).length;
  let best = hand[0].rank;
  for (const c of hand) if (held(c.rank) > held(best) || (held(c.rank) === held(best) && rng(2) === 0)) best = c.rank;
  const honest = hand.filter((c) => c.rank === best);
  const goingOut = hand.length <= max && honest.length === hand.length;
  const bluffPct = Math.max(0, (level === 'easy' ? 20 : level === 'normal' ? 35 : 40) + (mind.traits?.bluff ?? 0));
  const honestMove = (): Move => {
    let n = Math.min(honest.length, max);
    if (level === 'easy' && n > 1 && roll(rng, 50)) n = 1 + rng(n);
    return { kind: 'play', cardIds: honest.slice(0, n).map((c) => c.id), claimRank: best };
  };
  if (goingOut || !roll(rng, bluffPct)) return honestMove();
  const n = level !== 'easy' && hand.length > 9 && max > 1 && roll(rng, 30) ? 2 : 1;
  const pick = junkFirst(hand.filter((c) => c.rank !== best || honest.length === hand.length), hand, rng).slice(0, n);
  const used = new Set(pick.map((c) => c.rank));
  const ranks = Array.from({ length: 13 }, (_, i) => i + 1).filter((r) => !used.has(r));
  const unheld = ranks.filter((r) => held(r) === 0);
  const pool = unheld.length ? unheld : ranks;
  return { kind: 'play', cardIds: pick.map((c) => c.id), claimRank: pool[rng(pool.length)] };
}

export function decidePlay(view: GameView, level: Level, rng: Rng, mind: Mind = {}): Move {
  if (view.config.freeClaim && (view.hand?.length ?? 0) > 0) return decideFreePlay(view, level, rng, mind);
  const hand = view.hand ?? [];
  const max = Math.max(1, view.config.maxCardsPerPlay);
  const honest = hand.filter((c) => c.rank === view.rank);
  const other = hand.filter((c) => c.rank !== view.rank);
  let pick: Card[];

  if (honest.length > 0) {
    let n = Math.min(honest.length, max);
    if (level === 'easy' && n > 1 && roll(rng, 50)) n = 1 + rng(n);
    pick = honest.slice(0, n);
    const bluffPct = Math.max(0, (level === 'easy' ? 10 : level === 'normal' ? 25 : 32) + (mind.traits?.bluff ?? 0));
    // going out with a full truthful hand is always best
    const goingOut = hand.length <= max && other.length === 0;
    if (!goingOut && other.length > 0 && pick.length < max && roll(rng, bluffPct)) pick.push(junkFirst(other, hand, rng)[0]);
  } else {
    let n = 1;
    if (level !== 'easy' && hand.length > 9 && max > 1 && roll(rng, 30 + (mind.traits?.bluff ?? 0))) n = 2;
    pick = level !== 'easy' ? junkFirst(other, hand, rng).slice(0, n) : other.slice().sort(() => rng(3) - 1).slice(0, n);
  }
  if (pick.length === 0) pick = [hand[0]];
  return { kind: 'play', cardIds: pick.map((c) => c.id) };
}

/** Decide whether to call LIAR on the last play (or let it go). */
export function decideChallenge(view: GameView, level: Level, rng: Rng, myId: string, mind: Mind = {}): Move {
  const lp = view.lastPlay;
  if (!lp || lp.playerId === myId) return { kind: 'pass' };
  const held = (view.hand ?? []).filter((c) => c.rank === lp.claimRank).length;
  const claimed = lp.count;
  const certainLie = claimed + held > 4;
  const accusedLeft = view.counts[lp.playerId] ?? 99;
  const sus = mind.traits?.suspicion ?? 0;
  let pct: number;
  if (certainLie) pct = level === 'easy' ? 70 : 100;
  else if (level === 'hard') {
    const rate = mind.memory ? mind.memory.lieRate(lp.playerId) : 0.4;
    pct = rate * 100 * (1 + 0.3 * (claimed - 1)) + 6 * held + sus;
    if (accusedLeft === 0) pct = 85;
    pct *= 1 - Math.min(0.5, view.pile / 40);
    pct = Math.max(8, Math.min(88, pct));
  }
  else if (accusedLeft === 0) pct = level === 'normal' ? 40 : 22;
  else if (level === 'normal') {
    pct = 5 + 12 * (claimed - 1) + 7 * held + sus;
    if (view.pile > 10) pct *= 0.7;
    pct = Math.min(55, pct);
  } else pct = 6 + 4 * claimed;
  return roll(rng, pct) ? { kind: 'challenge' } : { kind: 'pass' };
}

/** How long a bot "thinks", in ms. */
export function thinkMs(level: Level, rng: Rng, scale = 1): number {
  const [lo, hi] = level === 'easy' ? [1400, 3200] : [1800, 4200];
  return Math.round((lo + rng(hi - lo + 1)) * scale);
}
export function reactMs(rng: Rng, scale = 1): number {
  return Math.round((1200 + rng(3300)) * scale);
}
