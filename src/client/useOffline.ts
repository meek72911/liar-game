import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView } from '../shared/types';
import type { Level } from '../shared/bot';
import type { PresetId } from '../shared/presets';
import { OfflineRoom } from './offline';
import { dailySeed, setGameCtx } from './store';
import type { Rng } from '../shared/engine';

const lcg = (seed: number): Rng => { let s = seed >>> 0; return (n) => { s = (s * 1664525 + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); }; };

/** Same surface as useRoom, but the game runs on this device against computer players. */
export function useOffline() {
  const [room, setRoom] = useState<RoomView | null>(null);
  const deadlineAt = useRef<number | null>(null);
  const eng = useRef<OfflineRoom | null>(null);
  const [, force] = useState(0);

  const onChange = useCallback((st: RoomView) => {
    deadlineAt.current = st.deadlineIn == null ? null : performance.now() + st.deadlineIn;
    setRoom(st);
  }, []);
  useEffect(() => () => eng.current?.destroy(), []);

  const ok = async () => ({ ok: true as const });
  return {
    room, active: room !== null,
    begin: (name: string, bots: number, level: Level, preset: PresetId = 'quick', daily = false, freeClaim = false) => {
      eng.current?.destroy();
      setGameCtx({ level, preset, daily });
      eng.current = new OfflineRoom({ name, bots, level, preset, config: freeClaim ? { freeClaim: true } : undefined, onChange, dealRng: daily ? () => lcg(dailySeed()) : undefined });
    },
    msLeft: () => (deadlineAt.current == null ? null : Math.max(0, deadlineAt.current - performance.now())),
    tick: () => force((n) => n + 1),
    start: ok,
    setConfig: ok,
    play: async (ids: string[], claimRank?: number) => eng.current?.play(ids, claimRank) ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    challenge: async () => eng.current?.challenge() ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    pass: async () => eng.current?.pass() ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    emote: async (id: string) => eng.current?.emote(id) ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    begin2: (names: string[], freeClaim = false) => { eng.current?.destroy(); setGameCtx({ hot: true }); eng.current = new OfflineRoom({ name: names[0], bots: 2, level: 'easy', preset: 'quick', hotseat: names, config: freeClaim ? { freeClaim: true } : undefined, onChange }); },
    ready: () => eng.current?.ready(),
    rematch: async () => { eng.current?.rematch(); return { ok: true as const }; },
    leave: async () => { setGameCtx({}); eng.current?.destroy(); eng.current = null; setRoom(null); },
  };
}
