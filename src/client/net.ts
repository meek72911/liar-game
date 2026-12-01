import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { RoomView, RuleConfig } from '../shared/types';

const KEY = 'liar.session';
// Server address: in the Android app it is typed once and stored; on the web the page's own origin is used.
export const isNativeApp = () => /^(https|http|capacitor):\/\/localhost/.test(location.origin) && !!(window as any).Capacitor;
export const DEFAULT_SERVER_URL = 'https://liar-game-2vuv.onrender.com';
export const getServerUrl = (): string | undefined =>
  (import.meta as any).env?.VITE_SERVER_URL || (isNativeApp() ? localStorage.getItem('liar.server') || DEFAULT_SERVER_URL : undefined);
// Invite links must point at the web game, never at the app's own https://localhost origin.
export const inviteLink = (code: string, native: boolean, server: string | undefined, origin: string): string =>
  `${native ? (server || DEFAULT_SERVER_URL) : origin}/?join=${code}`;
export const setServerUrl = (u: string) => localStorage.setItem('liar.server', u.trim().replace(/\/+$/, ''));
interface Session { code: string; playerId: string; token: string }
type Reply = { ok: true; [k: string]: any } | { ok: false; error: string; message: string };

const load = (): Session | null => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; }
};
const save = (s: Session | null) => (s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY));
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export function useRoom() {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [conn, setConn] = useState<'idle' | 'online' | 'offline'>('idle');
  const [booting, setBooting] = useState(!!load());
  const [notice, setNotice] = useState<string | null>(null);
  const deadlineAt = useRef<number | null>(null);
  const sock = useRef<Socket | null>(null);
  const [, force] = useState(0);

  const connect = useCallback((): Socket => {
    if (sock.current) return sock.current;
    const s = io(getServerUrl() || undefined, { transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
    sock.current = s;
    s.on('connect', () => {
      setConn('online');
      const sess = load();
      if (sess) {
        s.emit('room:resume', sess, (r: Reply) => {
          if (!r.ok) { save(null); setRoom(null); if (r.error !== 'no-room') setNotice(r.message); else setNotice('That game is over or no longer exists.'); }
          setBooting(false);
        });
      } else setBooting(false);
    });
    s.on('disconnect', () => setConn('offline'));
    s.on('connect_error', () => { setConn('offline'); setBooting(false); });
    s.on('room:state', (st: RoomView) => {
      deadlineAt.current = st.deadlineIn == null ? null : performance.now() + st.deadlineIn;
      setRoom(st);
    });
    s.on('session:replaced', () => {
      save(null); setRoom(null);
      setNotice('You opened this game in another tab, so this one was disconnected.');
    });
    return s;
  }, []);

  // Only talk to the server when there is a saved seat to restore or the player asks to go online.
  useEffect(() => {
    if (load()) connect();
    return () => { sock.current?.close(); sock.current = null; };
  }, [connect]);

  const call = useCallback(
    (ev: string, payload: object = {}) =>
      new Promise<Reply>((resolve) => {
        const s = connect();
        const send = () => s.timeout(6000).emit(ev, payload, (e: unknown, r: Reply) => resolve(e ? { ok: false, error: 'timeout', message: 'No answer from the server.' } : r));
        if (s.connected) return send();
        const t = setTimeout(() => { s.off('connect', go); resolve({ ok: false, error: 'offline', message: 'Cannot reach the server. You can still play offline against bots.' }); }, 6000);
        const go = () => { clearTimeout(t); send(); };
        s.once('connect', go);
      }),
    [connect],
  );

  const enter = async (ev: 'room:create' | 'room:join', payload: object) => {
    const r = await call(ev, payload);
    if (r.ok) { save({ code: r.code, playerId: r.playerId, token: r.token }); setNotice(null); }
    return r;
  };

  const msLeft = () => (deadlineAt.current == null ? null : Math.max(0, deadlineAt.current - performance.now()));

  return {
    room, conn, booting, notice, setNotice, msLeft, tick: () => force((n) => n + 1),
    create: (name: string, config?: Partial<RuleConfig>) => enter('room:create', { name, config }),
    join: (code: string, name: string) => enter('room:join', { code, name }),
    start: () => call('room:start'),
    setConfig: (config: Partial<RuleConfig>) => call('room:config', { config }),
    play: (cardIds: string[], claimRank?: number) => call('game:play', { cardIds, claimRank, seq: room!.game!.seq, actionId: uid() }),
    challenge: () => call('game:challenge', { seq: room!.game!.seq, actionId: uid() }),
    pass: () => call('game:pass', { seq: room!.game!.seq, actionId: uid() }),
    emote: (id: string) => call('room:emote', { id }),
    rematch: () => call('room:rematch'),
    leave: async () => { await call('room:leave'); save(null); setRoom(null); },
  };
}
