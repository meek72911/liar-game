import { describe, it, expect } from 'vitest';
import { OfflineRoom } from '../src/client/offline';
import type { RoomView } from '../src/shared/types';

describe('pass and play', () => {
  it('covers the screen between players, never leaks a hand, and finishes', () => {
    let v: RoomView | null = null;
    const r: any = new OfflineRoom({ name: 'A', bots: 2, level: 'easy', hotseat: ['Ann', 'Bo', 'Cy'], onChange: (x) => { v = x; } });
    v = r.view();
    let covers = 0, guard = 0;
    while (guard++ < 3000 && v!.status !== 'finished') {
      const room = v!;
      if (room.cover) { covers++; expect(room.game!.hand).toBeNull(); r.ready(); v = r.view(); continue; }
      const g = r.game;
      if (g.phase === 'turn') { expect(room.game!.hand!.length).toBeGreaterThan(0); r.play([room.game!.hand![0].id]); }
      else if (g.phase === 'challenge') r.pass();
      else r.ready();
      v = r.view();
    }
    expect(covers).toBeGreaterThan(2);
    expect(guard).toBeLessThan(3000);
  });
});

describe('free claim, offline', () => {
  it('bots and hot-seat games play with free claim and the human must name a rank', () => {
    let v: RoomView | null = null;
    const r: any = new OfflineRoom({ name: 'A', bots: 2, level: 'normal', hotseat: ['Ann', 'Bo', 'Cy'], config: { freeClaim: true }, onChange: (x) => { v = x; } });
    v = r.view();
    expect(v!.config.freeClaim).toBe(true);
    r.ready(); v = r.view();
    const hand = v!.game!.hand!;
    expect(r.play([hand[0].id]).ok).toBe(false); // no rank named
    expect(r.play([hand[0].id], 6).ok).toBe(true);
    expect(r.game.lastPlay.claimRank).toBe(6);
  });
});
