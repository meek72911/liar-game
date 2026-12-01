import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView } from '../shared/types';
import type { Level } from '../shared/bot';
import type { PresetId } from '../shared/presets';
import { OfflineRoom } from './offline';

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
    begin: (name: string, bots: number, level: Level, preset: PresetId = 'quick') => {
      eng.current?.destroy();
      eng.current = new OfflineRoom({ name, bots, level, preset, onChange });
    },
    msLeft: () => (deadlineAt.current == null ? null : Math.max(0, deadlineAt.current - performance.now())),
    tick: () => force((n) => n + 1),
    start: ok,
    setConfig: ok,
    play: async (ids: string[]) => eng.current?.play(ids) ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    challenge: async () => eng.current?.challenge() ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    pass: async () => eng.current?.pass() ?? { ok: false as const, error: 'no-game', message: 'No game.' },
    rematch: async () => { eng.current?.rematch(); return { ok: true as const }; },
    leave: async () => { eng.current?.destroy(); eng.current = null; setRoom(null); },
  };
}
