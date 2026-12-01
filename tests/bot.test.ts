import { describe, it, expect } from 'vitest';
import { Game, Rng } from '../src/shared/engine';
import { decideChallenge, decidePlay } from '../src/shared/bot';
import { DEFAULT_RULES } from '../src/shared/types';
import { OfflineRoom, HUMAN } from '../src/client/offline';
import type { RoomView } from '../src/shared/types';

function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return (n) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
}

describe('bot decisions', () => {
  it('always makes a legal play, both levels, across many games', () => {
    for (const level of ['easy', 'normal'] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const rng = seeded(seed);
        const ids = ['a', 'b', 'c', 'd'].slice(0, 3 + (seed % 2));
        const g = new Game(ids, { ...DEFAULT_RULES, firstPlayer: 'random' }, rng);
        for (let step = 0; step < 20000 && g.phase !== 'finished'; step++) {
          if (g.phase === 'turn') {
            const t = g.turn!;
            const m = decidePlay(g.view(t), level, rng);
            expect(m.kind).toBe('play');
            if (m.kind === 'play') {
              expect(m.cardIds.length).toBeGreaterThanOrEqual(1);
              expect(m.cardIds.length).toBeLessThanOrEqual(DEFAULT_RULES.maxCardsPerPlay);
              expect(g.play(t, m.cardIds, g.seq).ok).toBe(true);
            }
          } else if (g.phase === 'challenge') {
            const lp = g.lastPlay!.playerId;
            let ended = false;
            for (const p of g.order.filter((x) => x !== lp)) {
              const m = decideChallenge(g.view(p), level, rng, p);
              const r = m.kind === 'challenge' ? g.challenge(p, g.seq) : g.pass(p, g.seq);
              expect(r.ok).toBe(true);
              if (m.kind === 'challenge' || g.phase !== 'challenge') { ended = true; break; }
            }
            if (!ended && g.phase === 'challenge') g.closeWindow(g.seq);
          } else if (g.phase === 'reveal') g.finishReveal(g.seq);
          expect(g.totalCards()).toBe(52);
        }
        expect(g.phase).toBe('finished');
      }
    }
  });

  it('a normal bot calls LIAR when the claim is impossible', () => {
    const g = new Game(['a', 'b', 'c'], { ...DEFAULT_RULES, firstPlayer: 'random' }, seeded(5));
    const view = g.view('b');
    view.hand = [1, 2, 3].map((n) => ({ id: `A${n}`, rank: 1, suit: 'S' as const })); // we hold 3 aces
    view.lastPlay = { playerId: 'a', count: 2, claimRank: 1 }; // 3 + 2 > 4 aces
    for (let i = 0; i < 20; i++) expect(decideChallenge(view, 'normal', seeded(i), 'b').kind).toBe('challenge');
  });

  it('never challenges its own play', () => {
    const g = new Game(['a', 'b', 'c'], { ...DEFAULT_RULES, firstPlayer: 'random' }, seeded(9));
    const view = g.view('a');
    view.lastPlay = { playerId: 'a', count: 1, claimRank: 1 };
    expect(decideChallenge(view, 'normal', seeded(1), 'a').kind).toBe('pass');
  });
});

describe('offline room', () => {
  it('plays a full game against bots to the winner screen, and rematch works', async () => {
    for (const bots of [2, 4]) {
      let last: RoomView | null = null;
      const rng = seeded(100 + bots);
      const room = new OfflineRoom({ name: 'Tester', bots, level: 'normal', rng, thinkScale: 0, config: { revealMs: 50, challengeWindowMs: 400 }, onChange: (v) => { last = v; } });
      expect(room.view().players).toHaveLength(bots + 1);
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline && last!.status !== 'finished') {
        const v = last!;
        const g = v.game!;
        if (g.phase === 'turn' && g.turn === HUMAN) {
          const m = decidePlay(g, 'normal', rng);
          expect(m.kind === 'play' && room.play(m.cardIds).ok).toBe(true);
        } else if (g.phase === 'challenge' && g.lastPlay!.playerId !== HUMAN && !g.passes.includes(HUMAN)) {
          const m = decideChallenge(g, 'normal', rng, HUMAN);
          if (m.kind === 'challenge') room.challenge(); else room.pass();
        }
        await new Promise((r) => setTimeout(r, 2));
      }
      expect(last!.status).toBe('finished');
      expect(last!.game!.winner).toBeTruthy();
      room.rematch();
      expect(last!.status).toBe('playing');
      room.destroy();
    }
  }, 120_000);
});
