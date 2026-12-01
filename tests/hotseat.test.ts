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
