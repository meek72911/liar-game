import { describe, it, expect } from 'vitest';
import { Game, Rng, buildDeck } from '../src/shared/engine';
import { DEFAULT_RULES, RuleConfig } from '../src/shared/types';

function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return (n) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const mk = (n: number, seed = 1, cfg: Partial<RuleConfig> = {}) => new Game(ids(n), { ...DEFAULT_RULES, ...cfg }, seeded(seed));

/** Everyone in line lets it go (timers run out one after another). */
function passAll(g: Game) { let n = 0; while (g.phase === 'challenge' && n++ < 10) g.closeWindow(g.seq); }

describe('deal', () => {
  it.each([3, 4, 5])('deals all 52 cards evenly for %i players', (n) => {
    const g = mk(n);
    const sizes = Object.values(g.counts());
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(52);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    const all = g.order.flatMap((p) => g.hands[p].map((c) => c.id));
    expect(new Set(all).size).toBe(52);
    expect(buildDeck().length).toBe(52);
  });
  it('3 players: 18/17/17, 5 players: 11/11/10/10/10', () => {
    expect(Object.values(mk(3).counts()).sort()).toEqual([17, 17, 18]);
    expect(Object.values(mk(5).counts()).sort()).toEqual([10, 10, 10, 11, 11]);
  });
  it('Ace of Spades holder starts, required rank is Ace', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = mk(4, seed);
      expect(g.hands[g.turn!].some((c) => c.id === 'AS')).toBe(true);
      expect(g.rank).toBe(1);
    }
  });
  it('rejects bad player counts', () => {
    expect(() => mk(2)).toThrow();
    expect(() => mk(6)).toThrow();
  });
});

/** Make a game where p1 starts with a known hand. */
function rig(g: Game, pid: string, ids_: string[]) {
  const all = g.order.flatMap((p) => g.hands[p]);
  const want = ids_.map((id) => all.find((c) => c.id === id)!);
  // swap cards between hands to keep the deck intact
  for (const c of want) {
    const owner = g.order.find((p) => g.hands[p].some((x) => x.id === c.id))!;
    if (owner === pid) continue;
    const give = g.hands[pid].find((x) => !ids_.includes(x.id))!;
    g.hands[owner] = g.hands[owner].map((x) => (x.id === c.id ? give : x));
    g.hands[pid] = g.hands[pid].map((x) => (x.id === give.id ? c : x));
  }
  g.turn = pid;
}

describe('play and challenge', () => {
  it('only the player on turn can play, with held cards, 1-4', () => {
    const g = mk(3);
    const first = g.turn!;
    const other = g.order.find((p) => p !== first)!;
    expect(g.play(other, [g.hands[other][0].id], g.seq)).toMatchObject({ ok: false, error: 'not-your-turn' });
    expect(g.play(first, [], g.seq)).toMatchObject({ ok: false, error: 'bad-count' });
    expect(g.play(first, g.hands[first].slice(0, 5).map((c) => c.id), g.seq)).toMatchObject({ ok: false, error: 'bad-count' });
    expect(g.play(first, [g.hands[other][0].id], g.seq)).toMatchObject({ ok: false, error: 'not-in-hand' });
    const c = g.hands[first][0].id;
    expect(g.play(first, [c, c], g.seq)).toMatchObject({ ok: false, error: 'duplicate-card' });
    expect(g.play(first, [c], g.seq + 1)).toMatchObject({ ok: false, error: 'stale' });
    expect(g.play(first, [c], g.seq).ok).toBe(true);
    expect(g.phase).toBe('challenge');
  });

  it('truthful play: challenger collects the pile', () => {
    const g = mk(3);
    rig(g, 'p1', ['AS', 'AH']);
    expect(g.play('p1', ['AS', 'AH'], g.seq).ok).toBe(true);
    const before = g.hands['p2'].length;
    expect(g.challenge('p2', g.seq).ok).toBe(true);
    expect(g.reveal).toMatchObject({ truthful: true, collectorId: 'p2', pileSize: 2 });
    expect(g.hands['p2'].length).toBe(before + 2);
    expect(g.pile.length).toBe(0);
    expect(g.totalCards()).toBe(52);
  });

  it('bluff: the bluffer collects the pile (including earlier plays)', () => {
    const g = mk(3);
    rig(g, 'p1', ['AS', '5H']);
    g.play('p1', ['AS'], g.seq);
    passAll(g);
    expect(g.turn).toBe('p2');
    expect(g.rank).toBe(2);
    rig(g, 'p2', ['9C']);
    g.play('p2', ['9C'], g.seq); // lie about a 2
    expect(g.challenge('p3', g.seq).ok).toBe(true);
    expect(g.reveal).toMatchObject({ truthful: false, collectorId: 'p2', pileSize: 2 });
    expect(g.totalCards()).toBe(52);
  });

  it('multi-card bluff: one wrong card among right ones is a bluff', () => {
    const g = mk(4);
    rig(g, 'p1', ['AS', 'AH', 'KD']);
    g.play('p1', ['AS', 'AH', 'KD'], g.seq);
    g.challenge('p2', g.seq);
    expect(g.reveal!.truthful).toBe(false);
    expect(g.reveal!.collectorId).toBe('p1');
  });

  it('cannot challenge own play; only the next player may call; replay is stale', () => {
    const g = mk(5);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    const s = g.seq;
    const a = g.challenger!;
    expect(a).toBe(g.order[(g.order.indexOf(first) + 1) % 5]);
    expect(g.challenge(first, s)).toMatchObject({ ok: false, error: 'self-challenge' });
    const b = g.order.find((p) => p !== first && p !== a)!;
    expect(g.challenge(b, s)).toMatchObject({ ok: false, error: 'not-your-call' });
    expect(g.pass(b, s)).toMatchObject({ ok: false, error: 'not-your-call' });
    expect(g.challenge(a, s).ok).toBe(true);
    expect(g.challenge(a, s)).toMatchObject({ ok: false, error: 'stale' });
  });

  it('the right to call moves to the next player when one lets it go, skipping the one who played', () => {
    const g = mk(4);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    const seen: string[] = [];
    while (g.phase === 'challenge') { seen.push(g.challenger!); expect(g.pass(g.challenger!, g.seq).ok).toBe(true); }
    const i = g.order.indexOf(first);
    expect(seen).toEqual([1, 2, 3].map((k) => g.order[(i + k) % 4]));
    expect(g.phase).toBe('turn');
    expect(g.rank).toBe(2);
  });

  it('a later player can call after earlier ones let it go', () => {
    const g = mk(4);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    g.pass(g.challenger!, g.seq);
    const second = g.challenger!;
    g.pass(second, g.seq);
    const third = g.challenger!;
    expect(g.challenge(third, g.seq).ok).toBe(true);
    expect(g.reveal!.challengerId).toBe(third);
  });

  it('challenge outside the window is rejected', () => {
    const g = mk(3);
    expect(g.challenge('p2', g.seq)).toMatchObject({ ok: false });
  });

  it('timeout closes the window and advances rank and turn', () => {
    const g = mk(3);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    expect(g.closeWindow(g.seq).ok).toBe(true);
    expect(g.phase).toBe('challenge'); // only the first challenger timed out
    passAll(g);
    expect(g.phase).toBe('turn');
    expect(g.rank).toBe(2);
    expect(g.turn).toBe(g.order[(g.order.indexOf(first) + 1) % 3]);
  });

  it('everyone passing closes the window early', () => {
    const g = mk(3);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    g.pass(g.challenger!, g.seq);
    expect(g.phase).toBe('challenge');
    g.pass(g.challenger!, g.seq);
    expect(g.phase).toBe('turn');
  });

  it('a stale timer cannot close a newer window', () => {
    const g = mk(3);
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    const old = g.seq;
    g.challenge(g.challenger!, old);
    expect(g.closeWindow(old)).toMatchObject({ ok: false });
  });

  it('rank wraps K -> A', () => {
    const g = mk(3);
    g.rank = 13;
    const first = g.turn!;
    g.play(first, [g.hands[first][0].id], g.seq);
    passAll(g);
    expect(g.rank).toBe(1);
  });

  it('loserLeads: the player who picked up the pile leads', () => {
    const g = mk(3, 2, { afterChallenge: 'loserLeads' });
    rig(g, 'p1', ['AS', '5H']);
    g.play('p1', ['5H'], g.seq);
    g.challenge('p2', g.seq);
    g.finishReveal(g.seq);
    expect(g.turn).toBe('p1');
  });
  it('nextSeat (default): play continues after the accused', () => {
    const g = mk(3);
    rig(g, 'p1', ['AS', '5H']);
    g.play('p1', ['5H'], g.seq);
    g.challenge('p2', g.seq);
    g.finishReveal(g.seq);
    expect(g.turn).toBe('p2');
    expect(g.rank).toBe(2);
    expect(g.phase).toBe('turn');
  });
});

describe('winning', () => {
  function emptyHandGame(cfg: Partial<RuleConfig> = {}) {
    const g = mk(3, 5, cfg);
    // p1 holds exactly one card left; move the rest into p2
    const extra = g.hands['p1'].slice(1);
    g.hands['p1'] = g.hands['p1'].slice(0, 1);
    g.hands['p2'].push(...extra);
    g.turn = 'p1';
    g.rank = g.hands['p1'][0].rank;
    return g;
  }
  it('truthful last card: unchallenged wins when window closes', () => {
    const g = emptyHandGame();
    g.play('p1', [g.hands['p1'][0].id], g.seq);
    expect(g.phase).toBe('challenge');
    passAll(g);
    expect(g.phase).toBe('finished');
    expect(g.winner).toBe('p1');
  });
  it('truthful last card challenged: accused survives and wins, challenger takes pile', () => {
    const g = emptyHandGame();
    g.play('p1', [g.hands['p1'][0].id], g.seq);
    g.challenge('p2', g.seq);
    expect(g.reveal!.winnerId).toBe('p1');
    g.finishReveal(g.seq);
    expect(g.phase).toBe('finished');
    expect(g.winner).toBe('p1');
  });
  it('bluffed last card challenged: bluffer takes the pile and plays on', () => {
    const g = emptyHandGame();
    g.rank = g.hands['p1'][0].rank === 13 ? 1 : g.hands['p1'][0].rank + 1;
    g.play('p1', [g.hands['p1'][0].id], g.seq);
    g.challenge('p2', g.seq);
    expect(g.reveal!.winnerId).toBeNull();
    g.finishReveal(g.seq);
    expect(g.phase).toBe('turn');
    expect(g.hands['p1'].length).toBeGreaterThan(0);
  });
  it('immediate win condition ends the game on the last card', () => {
    const g = emptyHandGame({ winCondition: 'immediate' });
    g.play('p1', [g.hands['p1'][0].id], g.seq);
    expect(g.phase).toBe('finished');
    expect(g.winner).toBe('p1');
  });
  it('no actions after the game is finished', () => {
    const g = emptyHandGame({ winCondition: 'immediate' });
    g.play('p1', [g.hands['p1'][0].id], g.seq);
    expect(g.play('p2', [g.hands['p2'][0].id], g.seq)).toMatchObject({ ok: false });
    expect(g.challenge('p2', g.seq)).toMatchObject({ ok: false });
  });
});

describe('timeouts and removals', () => {
  it('turn timeout auto-plays one card, preferring a true one', () => {
    const g = mk(3);
    const first = g.turn!;
    const hasAce = g.hands[first].some((c) => c.rank === 1);
    g.autoPlay(g.seq);
    expect(g.phase).toBe('challenge');
    expect(g.lastPlay!.cards.length).toBe(1);
    if (hasAce) expect(g.lastPlay!.cards[0].rank).toBe(1);
  });
  it('removed player on turn: cards are dealt out, turn passes, rank unchanged', () => {
    const g = mk(4);
    const t = g.turn!;
    const n = g.hands[t].length;
    const total = Object.values(g.counts()).reduce((a, b) => a + b, 0);
    g.removePlayer(t);
    expect(g.order.length).toBe(3);
    expect(g.turn).not.toBe(t);
    expect(g.rank).toBe(1);
    expect(Object.values(g.counts()).reduce((a, b) => a + b, 0)).toBe(total);
    expect(n).toBeGreaterThan(0);
    expect(g.totalCards()).toBe(52);
  });
  it('accused leaves during window: pile stays, play moves on', () => {
    const g = mk(4);
    const t = g.turn!;
    g.play(t, [g.hands[t][0].id], g.seq);
    g.removePlayer(t);
    expect(g.phase).toBe('turn');
    expect(g.pile.length).toBe(1);
    expect(g.totalCards()).toBe(52);
  });
  it('last remaining player wins by forfeit', () => {
    const g = mk(3);
    g.removePlayer('p1');
    expect(g.phase).toBe('turn');
    g.removePlayer('p2');
    expect(g.phase).toBe('finished');
    expect(g.winner).toBe('p3');
    expect(g.endReason).toBe('forfeit');
  });
  it('a remaining passer-complete window closes when the last non-passer leaves', () => {
    const g = mk(4);
    const t = g.turn!;
    g.play(t, [g.hands[t][0].id], g.seq);
    g.pass(g.challenger!, g.seq);
    g.pass(g.challenger!, g.seq);
    g.removePlayer(g.challenger!);
    expect(g.phase).toBe('turn');
  });
});

describe('hidden information', () => {
  it('views never contain other players cards before reveal', () => {
    const g = mk(5);
    const t = g.turn!;
    g.play(t, [g.hands[t][0].id, g.hands[t][1].id], g.seq);
    for (const p of g.order) {
      const json = JSON.stringify(g.view(p));
      for (const q of g.order) {
        if (q === p) continue;
        for (const c of g.hands[q]) expect(json.includes(`"${c.id}"`)).toBe(false);
      }
      if (p !== t) for (const c of g.lastPlay!.cards) expect(json.includes(`"${c.id}"`)).toBe(false);
    }
  });
  it('reveal publishes the played cards', () => {
    const g = mk(3);
    const t = g.turn!;
    g.play(t, [g.hands[t][0].id], g.seq);
    const other = g.challenger!;
    g.challenge(other, g.seq);
    expect(g.view(other).reveal!.cards.length).toBe(1);
  });
});

describe('simulation', () => {
  it('2000 random games (3-5 players) always finish with 52 cards intact', () => {
    for (let i = 0; i < 2000; i++) {
      const n = 3 + (i % 3);
      const rng = seeded(1000 + i);
      const g = new Game(ids(n), { ...DEFAULT_RULES, afterChallenge: i % 2 ? 'loserLeads' : 'nextSeat' }, rng);
      let steps = 0;
      while (g.phase !== 'finished' && steps++ < 20000) {
        expect(g.totalCards()).toBe(52);
        if (g.phase === 'turn') {
          const p = g.turn!;
          const h = g.hands[p];
          const k = 1 + rng(Math.min(4, h.length));
          const truthful = h.filter((c) => c.rank === g.rank);
          const pick = truthful.length && rng(3) ? truthful.slice(0, k) : h.slice(0, k);
          expect(g.play(p, pick.map((c) => c.id), g.seq).ok).toBe(true);
        } else if (g.phase === 'challenge') {
          const lp = g.lastPlay!;
          const r = rng(4);
          if (r === 0) expect(g.challenge(g.challenger!, g.seq).ok).toBe(true);
          else if (r === 1) expect(g.pass(g.challenger!, g.seq).ok).toBe(true);
          else g.closeWindow(g.seq);
        } else if (g.phase === 'reveal') {
          g.finishReveal(g.seq);
        }
      }
      expect(g.phase).toBe('finished');
      expect(g.winner).not.toBeNull();
      expect(g.hands[g.winner!].length).toBe(0);
    }
  });
});

describe('free claim', () => {
  const free = (n = 3, seed = 1) => mk(n, seed, { freeClaim: true });
  it('default is off and a claim rank is ignored', () => {
    const g = mk(3);
    const t = g.turn!;
    g.play(t, [g.hands[t][0].id], g.seq, 9);
    expect(g.lastPlay!.claimRank).toBe(1);
  });
  it('needs a valid rank', () => {
    const g = free();
    const t = g.turn!; const c = g.hands[t][0].id;
    expect(g.play(t, [c], g.seq)).toMatchObject({ ok: false, error: 'bad-rank' });
    expect(g.play(t, [c], g.seq, 0)).toMatchObject({ ok: false, error: 'bad-rank' });
    expect(g.play(t, [c], g.seq, 14)).toMatchObject({ ok: false, error: 'bad-rank' });
    expect(g.play(t, [c], g.seq, 2.5)).toMatchObject({ ok: false, error: 'bad-rank' });
    expect(g.phase).toBe('turn');
  });
  it('two 4s called as two 6s is a lie; the same cards called as 4s are true', () => {
    for (const [claim, truthful] of [[6, false], [4, true]] as const) {
      const g = free();
      rig(g, 'p1', ['4S', '4H', 'KD']);
      expect(g.play('p1', ['4S', '4H'], g.seq, claim).ok).toBe(true);
      expect(g.lastPlay!.claimRank).toBe(claim);
      expect(g.challenge(g.challenger!, g.seq).ok).toBe(true);
      expect(g.reveal).toMatchObject({ truthful, claimRank: claim, collectorId: truthful ? g.reveal!.challengerId : 'p1' });
      expect(g.totalCards()).toBe(52);
    }
  });
  it('the next claim is free: it need not rise, and the same rank can repeat', () => {
    const g = free();
    rig(g, 'p1', ['4S']);
    g.play('p1', ['4S'], g.seq, 4);
    while (g.phase === 'challenge') g.pass(g.challenger!, g.seq);
    const t = g.turn!;
    const c = g.hands[t][0].id;
    expect(g.play(t, [c], g.seq, 4).ok).toBe(true);
    expect(g.lastPlay!.claimRank).toBe(4);
  });
  it('sequential challenge still applies', () => {
    const g = free(4);
    const t = g.turn!; g.play(t, [g.hands[t][0].id], g.seq, 7);
    const other = g.order.find((p) => p !== t && p !== g.challenger)!;
    expect(g.challenge(other, g.seq)).toMatchObject({ ok: false, error: 'not-your-call' });
  });
  it('turn timeout claims the card it plays honestly', () => {
    const g = free();
    const t = g.turn!;
    expect(g.autoPlay(g.seq).ok).toBe(true);
    const lp = g.lastPlay!;
    expect(lp.cards.every((c) => c.rank === lp.claimRank)).toBe(true);
    expect(t).toBe(lp.playerId);
  });
  it('random free-claim games always finish with 52 cards', () => {
    for (let i = 0; i < 300; i++) {
      const rng = seeded(7000 + i);
      const g = new Game(ids(3 + (i % 3)), { ...DEFAULT_RULES, freeClaim: true }, rng);
      let steps = 0;
      while (g.phase !== 'finished' && steps++ < 20000) {
        if (g.phase === 'turn') {
          const p = g.turn!; const h = g.hands[p];
          expect(g.play(p, h.slice(0, 1 + rng(Math.min(4, h.length))).map((c) => c.id), g.seq, 1 + rng(13)).ok).toBe(true);
        } else if (g.phase === 'challenge') { if (rng(3) === 0) g.challenge(g.challenger!, g.seq); else g.pass(g.challenger!, g.seq); }
        else g.finishReveal(g.seq);
        expect(g.totalCards()).toBe(52);
      }
      expect(g.phase).toBe('finished');
    }
  });
});
