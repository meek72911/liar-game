// Computer opponents for offline play. Pure functions over what a player can legally see.
import type { Card, GameView } from './types';
import type { Rng } from './engine';

export type Level = 'easy' | 'normal';
export type Move = { kind: 'play'; cardIds: string[] } | { kind: 'challenge' } | { kind: 'pass' };

const roll = (rng: Rng, pct: number) => rng(100) < pct;

/** Cards that are cheapest to throw away as a bluff: from ranks we hold the fewest copies of. */
function junkFirst(cards: Card[], hand: Card[], rng: Rng): Card[] {
  const copies = (c: Card) => hand.filter((h) => h.rank === c.rank).length;
  return cards.slice().sort((a, b) => copies(a) - copies(b) || rng(3) - 1);
}

/** Choose cards to play on our turn. Always legal. */
export function decidePlay(view: GameView, level: Level, rng: Rng): Move {
  const hand = view.hand ?? [];
  const max = Math.max(1, view.config.maxCardsPerPlay);
  const honest = hand.filter((c) => c.rank === view.rank);
  const other = hand.filter((c) => c.rank !== view.rank);
  let pick: Card[];

  if (honest.length > 0) {
    let n = Math.min(honest.length, max);
    if (level === 'easy' && n > 1 && roll(rng, 50)) n = 1 + rng(n);
    pick = honest.slice(0, n);
    const bluffPct = level === 'normal' ? 25 : 10;
    // going out with a full truthful hand is always best
    const goingOut = hand.length <= max && other.length === 0;
    if (!goingOut && other.length > 0 && pick.length < max && roll(rng, bluffPct)) pick.push(junkFirst(other, hand, rng)[0]);
  } else {
    let n = 1;
    if (level === 'normal' && hand.length > 9 && max > 1 && roll(rng, 30)) n = 2;
    pick = level === 'normal' ? junkFirst(other, hand, rng).slice(0, n) : other.slice().sort(() => rng(3) - 1).slice(0, n);
  }
  if (pick.length === 0) pick = [hand[0]];
  return { kind: 'play', cardIds: pick.map((c) => c.id) };
}

/** Decide whether to call LIAR on the last play (or let it go). */
export function decideChallenge(view: GameView, level: Level, rng: Rng, myId: string): Move {
  const lp = view.lastPlay;
  if (!lp || lp.playerId === myId) return { kind: 'pass' };
  const held = (view.hand ?? []).filter((c) => c.rank === lp.claimRank).length;
  const claimed = lp.count;
  const certainLie = claimed + held > 4;
  const accusedLeft = view.counts[lp.playerId] ?? 99;
  let pct: number;
  if (certainLie) pct = level === 'normal' ? 100 : 70;
  else if (accusedLeft === 0) pct = level === 'normal' ? 40 : 22;
  else if (level === 'normal') {
    pct = 5 + 12 * (claimed - 1) + 7 * held;
    if (view.pile > 10) pct *= 0.7;
    pct = Math.min(55, pct);
  } else pct = 6 + 4 * claimed;
  return roll(rng, pct) ? { kind: 'challenge' } : { kind: 'pass' };
}

/** How long a bot "thinks", in ms. */
export function thinkMs(level: Level, rng: Rng, scale = 1): number {
  const [lo, hi] = level === 'normal' ? [1800, 4200] : [1400, 3200];
  return Math.round((lo + rng(hi - lo + 1)) * scale);
}
export function reactMs(rng: Rng, scale = 1): number {
  return Math.round((1200 + rng(3300)) * scale);
}
