import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LazyMotion, m, useReducedMotion } from 'framer-motion';
import { useRoom, getServerUrl, inviteLink, isNativeApp, setServerUrl } from './net';
import { useOffline } from './useOffline';
import { PRESETS, presetById, PresetId } from '../shared/presets';
import { setSound, sfx, soundOn } from './sound';
import { nextTheme } from './theme';
import { DailyButton, HandOff, HotseatSetup, SettingsSheet, SheetId, StatsSheet, StatsStrip, Toasts, Tutorial } from './extras';
import { bump, getSettings, haptic, recordGame, setSetting, takeToasts, useMeta } from './store';
import { CardBack, CardFace, FlipCard, HandCard, sortHand } from './Card';
import {
  Card, EMOTES, EMOTE_IDS, GameView, MAX_PLAYERS, MIN_PLAYERS, PlayerPublic, RANK_LABELS, RANK_NAMES, RoomView, RuleConfig, SUIT_SYMBOL,
} from '../shared/types';

type Api = ReturnType<typeof useRoom>;
const loadMotion = () => import('framer-motion').then((m) => m.domMax);

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const rankPlural = (r: number) => (r === 6 ? 'Sixes' : `${RANK_NAMES[r - 1]}s`);
const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

export function App() {
  const online = useRoom();
  const offline = useOffline();
  const api = (offline.active ? offline : online) as Api;
  const { room } = api;
  const { booting, conn, notice } = online;
  const [sheet, setSheet] = useState<SheetId | null>(() => (getSettings().tutorialSeen ? null : 'help'));
  useEffect(() => { const f = () => setSheet('help'); document.addEventListener('liar:help', f); return () => document.removeEventListener('liar:help', f); }, []);
  const meta = useMeta();
  const [toasts, setToasts] = useState<string[]>([]);
  useEffect(() => { const t = takeToasts(); if (t.length) { setToasts(t); sfx('achieve'); } }, [meta]);
  const closeSheet = () => { setSetting('tutorialSeen', true); setSheet(null); };
  const [screen, setScreen] = useState<'landing' | 'join' | 'offline' | 'server' | 'hotseat'>(() => (new URLSearchParams(location.search).get('join') ? 'join' : 'landing'));

  useEffect(() => {
    if (room) history.replaceState(null, '', '/');
  }, [room?.code]);

  let body;
  if (booting) body = <Splash text="Finding your seat..." />;
  else if (!room) body = screen === 'landing' ? <Landing onHot={() => setScreen('hotseat')} onDaily={() => offline.begin(localStorage.getItem('liar.name') || 'You', 3, 'normal', 'quick', true)} onSheet={setSheet} onPlay={() => setScreen(isNativeApp() && !getServerUrl() ? 'server' : 'join')} onOffline={() => setScreen('offline')} notice={notice} /> : screen === 'offline' ? <OfflineSetup onBack={() => setScreen('landing')} onStart={(n, b, l, p, f) => { setScreen('landing'); offline.begin(n, b, l, p, false, f); }} /> : screen === 'hotseat' ? <HotseatSetup onBack={() => setScreen('landing')} onStart={(names, free) => { setScreen('landing'); offline.begin2(names, free); }} /> : screen === 'server' ? <ServerSetup onBack={() => setScreen('landing')} onSave={() => setScreen('join')} /> : <Enter api={api} onBack={() => setScreen('landing')} />;
  else if (room.cover) body = <HandOff name={room.cover} onReady={() => offline.ready()} />;
  else if (room.status === 'lobby') body = <Lobby api={api} room={room} />;
  else if (room.status === 'playing' && room.game) body = <Table api={api} room={room} game={room.game} />;
  else if (room.status === 'finished' && room.game) body = <Finale api={api} room={room} game={room.game} />;
  else body = <Splash text="Loading..." />;

  return (
    <LazyMotion features={loadMotion} strict>
    <div className="app">
      {body}
      <Toasts items={toasts} onDone={() => setToasts([])} />
      {sheet === 'help' && <Tutorial onClose={closeSheet} />}
      {sheet === 'stats' && <StatsSheet onClose={closeSheet} />}
      {sheet === 'settings' && <SettingsSheet onClose={closeSheet} />}
      {conn === 'offline' && !booting && !offline.active && <div className="offline" role="status">Reconnecting...</div>}
    </div>
    </LazyMotion>
  );
}

function Splash({ text }: { text: string }) {
  return <div className="center-screen"><div className="logo-mark">{'\u2660'}</div><p className="muted">{text}</p></div>;
}

// ---- Screen 1: landing ------------------------------------------------------

function Landing({ onHot, onPlay, onOffline, onDaily, onSheet, notice }: { onHot: () => void; onDaily: () => void; onPlay: () => void; onOffline: () => void; onSheet: (s: SheetId) => void; notice: string | null }) {
  const reduce = useReducedMotion();
  const fan: Card[] = [
    { id: 'AS', rank: 1, suit: 'S' }, { id: 'KH', rank: 13, suit: 'H' }, { id: 'QD', rank: 12, suit: 'D' }, { id: 'JC', rank: 11, suit: 'C' }, { id: '10H', rank: 10, suit: 'H' },
  ];
  return (
    <main className="landing">
      <div className="landing-glow" />
      <div className="fan" aria-hidden>
        {fan.map((c, i) => (
          <m.div
            key={c.id}
            className="fan-card"
            initial={reduce ? false : { y: 80, opacity: 0, rotate: 0 }}
            animate={{ y: Math.abs(i - 2) * 10, opacity: 1, rotate: (i - 2) * 11 }}
            transition={{ delay: reduce ? 0 : 0.15 + i * 0.09, type: 'spring', stiffness: 120, damping: 14 }}
            style={{ zIndex: i }}
          >
            {i === 2 ? <CardBack /> : <CardFace card={c} />}
          </m.div>
        ))}
      </div>
      <h1 className="title">LIAR</h1>
      <p className="tag">The card game where a straight face is the only thing that wins.</p>
      {notice && <p className="notice">{notice}</p>}
      <button className="btn gold big" onClick={onPlay}>Play with friends</button>
      <button className="btn ghost big" onClick={onOffline}>Play offline vs bots</button>
      <DailyButton onPlay={onDaily} />
      <button className="btn ghost big" onClick={onHot}>Pass and play (one phone)</button>
      <div className="landing-tools">
        <StatsStrip onOpen={() => onSheet('stats')} />
        <button className="iconbtn" aria-label="How to play" onClick={() => onSheet('help')}>?</button>
        <button className="iconbtn" aria-label="Settings" onClick={() => onSheet('settings')}>{'\u2699'}</button>
      </div>
      <p className="fine">3 to 5 players. No sign-up. Works on phones.</p>
      <details className="howto privacy">
        <summary>Privacy</summary>
        <p>No accounts, no cookies, no ads, no tracking. Your nickname and cards are held in the server's memory only while a room is open, then deleted. Your browser keeps your nickname (to prefill it) and a seat key for this tab (so a refresh keeps your seat). Rooms that sit idle are removed automatically. LIAR is a free card game with no money, prizes or betting. For ages 13 and up. Pick a nickname that is not your real name if you prefer.</p>
      </details>
      <details className="howto">
        <summary>How it works</summary>
        <ol>
          <li>Everyone gets cards. Whoever holds the Ace of Spades starts.</li>
          <li>On your turn, place 1 to 4 cards face down and say they match the called rank. Aces first, then 2, 3 and on to King. (With the Free claim rule you name any rank you like.)</li>
          <li>Tell the truth or bluff. Only the next player may shout <b>LIAR!</b> If they let it go, the right passes to the one after.</li>
          <li>Caught bluffing? You pick up the whole pile. Called wrongly? They do.</li>
          <li>First to empty their hand, and survive the last challenge, wins.</li>
        </ol>
      </details>
    </main>
  );
}

// ---- Screen 2: create or join ----------------------------------------------

function Enter({ api, onBack }: { api: Api; onBack: () => void }) {
  const preset = new URLSearchParams(location.search).get('join')?.toUpperCase().slice(0, 4) ?? '';
  const [mode, setMode] = useState<'create' | 'join'>(preset ? 'join' : 'create');
  const [name, setName] = useState(() => localStorage.getItem('liar.name') ?? '');
  const [code, setCode] = useState(preset);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Pick a nickname first.');
    if (mode === 'join' && code.trim().length < 4) return setErr('Room codes have 4 letters.');
    setBusy(true); setErr('');
    localStorage.setItem('liar.name', name.trim());
    const r = mode === 'create' ? await api.create(name) : await api.join(code, name);
    setBusy(false);
    if (!r.ok) setErr(r.message);
  };
  return (
    <main className="panel-screen">
      <button className="link back" onClick={onBack}>{'\u2190'} Back</button>
      <h2 className="h2">Take a seat</h2>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={mode === 'create'} className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Create room</button>
        <button role="tab" aria-selected={mode === 'join'} className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>Join room</button>
      </div>
      <form onSubmit={go} className="form">
        <label>Your nickname
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="e.g. Maya" autoComplete="nickname" autoFocus={mode === 'create'} />
        </label>
        {mode === 'join' && (
          <label>Room code
            <input className="code-input" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="ABCD" autoCapitalize="characters" autoComplete="off" autoFocus={!!preset || mode === 'join'} />
          </label>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn gold big" disabled={busy}>{busy ? 'One moment...' : mode === 'create' ? 'Create private room' : 'Join room'}</button>
      </form>
    </main>
  );
}

function OfflineSetup({ onBack, onStart }: { onBack: () => void; onStart: (name: string, bots: number, level: 'easy' | 'normal' | 'hard', preset: PresetId, freeClaim: boolean) => void }) {
  const [free, setFree] = useState(false);
  const [name, setName] = useState(() => localStorage.getItem('liar.name') ?? '');
  const [bots, setBots] = useState(3);
  const [preset, setPreset] = useState<PresetId>('quick');
  const [level, setLevel] = useState<'easy' | 'normal' | 'hard'>('normal');
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim() || 'You';
    localStorage.setItem('liar.name', n);
    onStart(n, bots, level, preset, free);
  };
  return (
    <main className="panel-screen">
      <button className="link back" onClick={onBack}>{'\u2190'} Back</button>
      <h2 className="h2">Play offline</h2>
      <p className="muted">No internet needed. Everything runs on this device.</p>
      <form onSubmit={go} className="form">
        <label>Your nickname
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="e.g. Maya" autoComplete="nickname" />
        </label>
        <div className="opt"><span className="optl">Game mode</span>
          <div className="chips">{PRESETS.map((p) => <button type="button" key={p.id} className={`chip ${preset === p.id ? 'on' : ''}`} aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}>{p.label}</button>)}</div>
          <p className="fine">{presetById(preset).blurb}</p>
        </div>
        <div className="opt"><span className="optl">Claims</span>
          <div className="chips">{[[false, 'rank rises'], [true, 'free claim']].map(([v, t]) => <button type="button" key={String(t)} className={`chip ${free === v ? 'on' : ''}`} aria-pressed={free === v} onClick={() => setFree(v as boolean)}>{t as string}</button>)}</div>
          <p className="fine">{free ? 'Name any rank you like each turn.' : 'The called rank goes up each turn.'}</p>
        </div>
        <div className="opt"><span className="optl">Opponents</span>
          <div className="chips">{[2, 3, 4].map((n) => <button type="button" key={n} className={`chip ${bots === n ? 'on' : ''}`} aria-pressed={bots === n} onClick={() => setBots(n)}>{n} bots</button>)}</div>
        </div>
        <div className="opt"><span className="optl">Difficulty</span>
          <div className="chips">{(['easy', 'normal', 'hard'] as const).map((l) => <button type="button" key={l} className={`chip ${level === l ? 'on' : ''}`} aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</div>
        </div>
        <button className="btn gold big">Deal me in</button>
      </form>
    </main>
  );
}

// ---- Screen 3: lobby --------------------------------------------------------

function Lobby({ api, room }: { api: Api; room: RoomView }) {
  const isHost = room.hostId === room.you;
  const link = inviteLink(room.code, isNativeApp(), getServerUrl(), location.origin);
  const [copied, setCopied] = useState('');
  const [err, setErr] = useState('');
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
    setCopied(what); setTimeout(() => setCopied(''), 1600);
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'LIAR', text: `Join my LIAR game. Code ${room.code}`, url: link }); return; } catch { /* cancelled */ } }
    copy(link, 'link');
  };
  const n = room.players.length;
  const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => room.players[i] ?? null);
  const start = async () => { const r = await api.start(); if (!r.ok) setErr(r.message); };
  return (
    <main className="panel-screen lobby">
      <div className="lobby-head">
        <span className="eyebrow">Private room</span>
        <button className="codecard" onClick={() => copy(room.code, 'code')} aria-label={`Room code ${room.code.split('').join(' ')}. Tap to copy`}>
          {room.code.split('').map((ch, i) => <span key={i}>{ch}</span>)}
        </button>
        <div className="row">
          <button className="btn ghost" onClick={() => copy(link, 'link')}>{copied === 'link' ? 'Link copied' : 'Copy invite link'}</button>
          <button className="btn ghost" onClick={share}>Share</button>
        </div>
        {copied === 'code' && <span className="muted small">Code copied</span>}
      </div>

      <ul className="seats" aria-label="Players">
        {slots.map((p, i) => (
          <li key={i} className={p ? 'seat filled' : 'seat'}>
            {p ? (
              <>
                <Avatar p={p} />
                <span className="pname">{p.name}{p.id === room.you ? ' (you)' : ''}</span>
                {p.isHost && <span className="crown" title="Host">{'\u265b'} host</span>}
                <span className={`dot ${p.connected ? 'on' : 'off'}`} title={p.connected ? 'Connected' : 'Disconnected'} />
              </>
            ) : <span className="empty">Waiting for a player...</span>}
          </li>
        ))}
      </ul>

      <Rules room={room} api={api} isHost={isHost} />

      {err && <p className="error">{err}</p>}
      {isHost ? (
        <button className="btn gold big" disabled={n < MIN_PLAYERS} onClick={start}>
          {n < MIN_PLAYERS ? `Need ${MIN_PLAYERS - n} more player${MIN_PLAYERS - n > 1 ? 's' : ''}` : `Deal ${n} players in`}
        </button>
      ) : (
        <p className="muted center">Waiting for the host to start...</p>
      )}
      <button className="link" onClick={api.leave}>Leave room</button>
    </main>
  );
}

function Rules({ room, api, isHost }: { room: RoomView; api: Api; isHost: boolean }) {
  const c = room.config;
  const set = (p: Partial<RuleConfig>) => api.setConfig(p);
  const Opt = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="rule"><span>{label}</span><div className="chips">{children}</div></div>
  );
  const chip = (on: boolean, text: string, onClick: () => void) => (
    <button key={text} className={`chip ${on ? 'on' : ''}`} disabled={!isHost} onClick={onClick} aria-pressed={on}>{text}</button>
  );
  return (
    <details className="rules" open={isHost}>
      <summary>House rules {isHost ? '' : '(host sets these)'}</summary>
      <Opt label="Cards per play">{[1, 2, 3, 4].map((n) => chip(c.maxCardsPerPlay === n, `up to ${n}`, () => set({ maxCardsPerPlay: n })))}</Opt>
      <Opt label="Time per player to call LIAR">{[5, 8, 12].map((s) => chip(c.challengeWindowMs === s * 1000, `${s}s`, () => set({ challengeWindowMs: s * 1000 })))}</Opt>
      <Opt label="Turn timer">{[[0, 'off'], [30, '30s'], [45, '45s'], [90, '90s']].map(([s, t]) => chip(c.turnTimerMs === (s as number) * 1000, t as string, () => set({ turnTimerMs: (s as number) * 1000 })))}</Opt>
      <Opt label="Mode">{PRESETS.map((p) => chip(Object.entries(p.config).every(([k, v]) => (c as any)[k] === v), p.label, () => set(p.config)))}</Opt>
      <Opt label="Claims">{chip(!c.freeClaim, 'rank rises', () => set({ freeClaim: false }))}{chip(c.freeClaim, 'free claim', () => set({ freeClaim: true }))}</Opt>
      <Opt label="After a challenge">{chip(c.afterChallenge === 'nextSeat', 'next seat', () => set({ afterChallenge: 'nextSeat' }))}{chip(c.afterChallenge === 'loserLeads', 'loser leads', () => set({ afterChallenge: 'loserLeads' }))}</Opt>
      <Opt label="Who opens">{chip(c.firstPlayer === 'aceOfSpades', 'Ace of Spades', () => set({ firstPlayer: 'aceOfSpades' }))}{chip(c.firstPlayer === 'random', 'random', () => set({ firstPlayer: 'random' }))}</Opt>
      <Opt label="Win when">{chip(c.winCondition === 'surviveChallenge', 'last play survives', () => set({ winCondition: 'surviveChallenge' }))}{chip(c.winCondition === 'immediate', 'hand empty', () => set({ winCondition: 'immediate' }))}</Opt>
    </details>
  );
}

const SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'];
function Avatar({ p, size = 40 }: { p: PlayerPublic | { name: string }; size?: number }) {
  const h = hue(p.name);
  return (
    <span className="avatar" data-suit={SUITS[[...p.name].reduce((n, c) => n + c.charCodeAt(0), 0) % 4]} style={{ width: size, height: size, fontSize: size * 0.45, background: `linear-gradient(145deg, hsl(${h} 38% 34%), hsl(${(h + 40) % 360} 42% 20%))` }}>
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// ---- Screen 4: table --------------------------------------------------------

function useCountdown(api: Api, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(api.tick, 100);
    return () => clearInterval(t);
  }, [active]);
  return api.msLeft();
}

function EmoteBar({ api }: { api: Api }) {
  const [open, setOpen] = useState(false);
  const [cool, setCool] = useState(false);
  const send = (id: string) => { if (cool) return; api.emote(id); setCool(true); setOpen(false); setTimeout(() => setCool(false), 2000); };
  return (
    <div className="emotes">
      <button className="iconbtn talk" aria-expanded={open} aria-label="Say something" onClick={() => setOpen(!open)}>Talk</button>
      {open && <div className="emote-row" role="menu">{EMOTE_IDS.map((id) => <button key={id} role="menuitem" className="chip" onClick={() => send(id)}>{EMOTES[id]}</button>)}</div>}
    </div>
  );
}

function SayBubble({ room }: { room: RoomView }) {
  const say = room.say;
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!say) return;
    setShown(say.n);
    const t = setTimeout(() => setShown(null), 3200);
    return () => clearTimeout(t);
  }, [say?.n]);
  if (!say || shown !== say.n) return null;
  const p = room.players.find((x) => x.id === say.from);
  return <div className="say" role="status" key={say.n}><b>{p?.name ?? 'Someone'}</b> {say.text}</div>;
}

function Table({ api, room, game }: { api: Api; room: RoomView; game: GameView }) {
  const reduce = useReducedMotion();
  const me = room.you;
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.name ?? 'Someone';
  const [sel, setSel] = useState<string[]>([]);
  const [claim, setClaim] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const myTurn = game.phase === 'turn' && game.turn === me;
  const free = game.config.freeClaim;
  const lpEarly = game.lastPlay;
  const shownRank = game.phase === 'challenge' && lpEarly ? lpEarly.claimRank : game.rank;
  const defaultClaim = game.hand?.find((c) => c.id === sel[0])?.rank ?? null;
  const claimRank = free ? (claim ?? defaultClaim) : game.rank;
  useEffect(() => { setClaim(null); }, [game.seq]);
  const inGame = game.hand !== null;
  const ms = useCountdown(api, game.phase === 'challenge' || (game.phase === 'turn' && room.deadlineIn !== null));

  useEffect(() => { setSel([]); }, [game.seq]);
  useEffect(() => { sfx('deal'); }, []);
  const [pickup, setPickup] = useState(false);
  const lastReveal = useRef(game.reveal);
  const prevPhase = useRef(game.phase);
  useEffect(() => {
    if (game.reveal) lastReveal.current = game.reveal;
    if (prevPhase.current === 'reveal' && game.phase !== 'reveal' && lastReveal.current?.collectorId === room.you) {
      setPickup(true); sfx('pickup'); haptic([30, 30, 30]);
      const t = setTimeout(() => setPickup(false), 900);
      prevPhase.current = game.phase;
      return () => clearTimeout(t);
    }
    prevPhase.current = game.phase;
  }, [game.phase]);
  const secLeft = ms == null ? null : Math.ceil(ms / 1000);
  useEffect(() => { if (secLeft !== null && secLeft <= 5 && secLeft > 0 && (myTurn || game.phase === 'challenge')) sfx('tick'); }, [secLeft]);
  const [sound, setSoundState] = useState(soundOn());
  useEffect(() => {
    if (game.phase === 'challenge') sfx('place');
    else if (game.phase === 'reveal') { sfx('liar'); const t = setTimeout(() => sfx('flip'), 1300); return () => clearTimeout(t); }
  }, [game.phase, game.seq]);
  useEffect(() => { if (myTurn) sfx('turn'); }, [myTurn]);
  useEffect(() => {
    document.title = myTurn ? '\u25cf Your turn - LIAR' : 'LIAR';
    if (myTurn) { haptic(60); }
    return () => { document.title = 'LIAR - the bluff card game'; };
  }, [myTurn]);
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const get = async () => { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* not allowed */ } };
    get();
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, []);
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2200); };

  const opponents = useMemo(() => {
    const order = game.order;
    const i = Math.max(0, order.indexOf(me));
    return order.slice(i + 1).concat(order.slice(0, i)).filter((id) => id !== me);
  }, [game.order.join(','), me]);

  const toggle = (id: string) => {
    if (!myTurn) return;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= game.config.maxCardsPerPlay ? (flash(`Up to ${game.config.maxCardsPerPlay} cards per play`), s) : [...s, id]));
  };
  const act = async (p: Promise<{ ok: boolean; message?: string }>) => { const r = await p; if (!r.ok && r.message) flash(r.message); };

  const lp = game.lastPlay;
  const iAmAccusedEarly = lp?.playerId === me;
  useEffect(() => {
    // Keyboard: L calls LIAR, Enter places the selected cards.
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'l' && game.phase === 'challenge' && inGame && !iAmAccusedEarly && game.challenger === me) { api.challenge(); }
      else if (e.key === 'Enter' && myTurn && sel.length > 0 && (free ? claimRank != null : true) && (e.target as HTMLElement)?.tagName !== 'BUTTON') { api.play(sel, claimRank ?? undefined); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  const iAmAccused = lp?.playerId === me;
  const canChallenge = game.phase === 'challenge' && inGame && !iAmAccused && game.challenger === me;
  const passed = false;
  const window = game.config.challengeWindowMs;
  const frac = game.phase === 'challenge' && ms != null ? Math.max(0, Math.min(1, ms / window)) : null;
  const turnFrac = game.phase === 'turn' && ms != null && game.config.turnTimerMs ? Math.max(0, Math.min(1, ms / game.config.turnTimerMs)) : null;

  let status = '';
  if (game.phase === 'turn') status = myTurn ? (free ? 'Your turn. Pick 1 to ' + game.config.maxCardsPerPlay + ' cards and say any rank.' : `Your turn. Place cards and call them ${rankPlural(game.rank)}.`) : `${nameOf(game.turn!)} is choosing cards...`;
  else if (game.phase === 'challenge' && lp) status = iAmAccused ? 'Your play is out. Hold your nerve.' : `${nameOf(lp.playerId)} put down ${plural(lp.count, 'card')} and says ${lp.count === 1 ? 'it is a' : 'they are'} ${lp.count === 1 ? RANK_NAMES[lp.claimRank - 1] : rankPlural(lp.claimRank)}.`;
  else if (game.phase === 'reveal') status = 'Cards on the table...';
  if (!inGame) status = 'You are watching. Your seat was released.';

  const ev = game.event;
  const evText = ev?.type === 'timeout' && ev.detail === 'auto-played' ? `${nameOf(ev.playerId!)} ran out of time. A card was played for them.`
    : ev?.type === 'removed' ? `${nameOf(ev.playerId!)} left. Their cards were dealt to the others.` : '';

  return (
    <main className="table-screen">
      <header className="topbar">
        <div className="brand">LIAR</div>
        <div className="topright">
          <button className="iconbtn" aria-label="How to play" onClick={() => document.dispatchEvent(new Event('liar:help'))}>?</button>
          <button className="iconbtn" aria-label="Change table colour and card back" onClick={() => { nextTheme(); sfx('tap'); }}>{'\u25d0'}</button>
          <button className="iconbtn" aria-pressed={sound} aria-label={sound ? 'Sound on. Tap to mute' : 'Sound off. Tap to turn on'} onClick={() => { const v = !sound; setSound(v); setSoundState(v); if (v) sfx('tap'); }}>{sound ? '\u266a' : '\u00d7'}</button>
          <div className="roomtag">{room.code === 'OFFLINE' ? 'Offline vs bots' : `Room ${room.code}`}</div>
        </div>
      </header>

      <SayBubble room={room} />
      <EmoteBar api={api} />
      <section className="opps" aria-label="Opponents">
        {opponents.map((id) => {
          const p = room.players.find((x) => x.id === id)!;
          const turn = game.turn === id;
          const accused = lp?.playerId === id && game.phase === 'challenge';
          return (
            <div key={id} className={`opp ${turn ? 'turn' : ''} ${accused ? 'accused' : ''} ${p.connected ? '' : 'away'}`}>
              <Avatar p={p} size={46} />
              <span className="oname">{p.name}</span>
              <span className="ocount"><span className="mini-back" aria-hidden /> {game.counts[id]}</span>
              {!p.connected && <span className="tiny">away</span>}
              {game.counts[id] <= 2 && <span className="tiny warn">{game.counts[id] === 1 ? 'last card!' : '2 left'}</span>}
              {game.phase === 'challenge' && game.passes.includes(id) && <span className="tiny ok">let it go</span>}
              {game.phase === 'challenge' && game.challenger === id && <span className="tiny warn">deciding...</span>}
            </div>
          );
        })}
      </section>

      <section className="felt" aria-label="Table">
        <div className="rank-medal" aria-live="polite">
          <span className="rm-label">{game.phase === 'challenge' ? 'Claimed' : free ? 'Free claim' : 'Next rank'}</span>
          <AnimatePresence mode="popLayout">
            <m.span key={shownRank} className="rm-rank" initial={reduce ? false : { y: 18, opacity: 0, scale: 0.8 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={reduce ? undefined : { y: -18, opacity: 0 }} transition={{ duration: 0.3 }}>
              {free && game.phase !== 'challenge' ? '?' : RANK_LABELS[shownRank - 1]}
            </m.span>
          </AnimatePresence>
        </div>
        <PileStack count={game.pile} lastCount={lp?.count ?? 0} fresh={game.phase === 'challenge'} />
        <div className="pilelabel">{game.pile === 0 ? 'Empty pile' : `${plural(game.pile, 'card')} in the pile`}</div>
        {frac != null && (
          <div className="ring" aria-label="Time left to call LIAR">
            <div className="ring-fill" style={{ transform: `scaleX(${frac})` }} />
          </div>
        )}
      </section>

      <p className="status" aria-live="polite">{status}</p>
      {evText && <p className="evtext">{evText}</p>}

      <section className="actions">
        {inGame && game.phase === 'turn' && (
          <>
            {free && myTurn && (
              <div className="rankpick" role="group" aria-label="Rank to claim">
                {RANK_LABELS.map((l, i) => <button key={l} className={`chip ${claimRank === i + 1 ? 'on' : ''}`} aria-pressed={claimRank === i + 1} onClick={() => setClaim(i + 1)}>{l}</button>)}
              </div>
            )}
            <button className="btn gold big" disabled={!myTurn || sel.length === 0 || (free && claimRank == null)} onClick={() => act(api.play(sel, claimRank ?? undefined))}>
              {myTurn ? (sel.length ? (claimRank != null ? `Place ${plural(sel.length, 'card')} as ${rankPlural(claimRank)}` : 'Pick a rank to claim') : 'Select 1 to ' + game.config.maxCardsPerPlay + ' cards') : 'Wait for your turn'}
            </button>
            {turnFrac != null && <div className="turnbar"><div style={{ transform: `scaleX(${turnFrac})` }} /></div>}
          </>
        )}
        {canChallenge && (
          <div className="challenge-row">
            <button className="btn liar" onClick={() => act(api.challenge())}>LIAR!</button>
            <button className="btn ghost" disabled={passed} onClick={() => act(api.pass())}>{passed ? 'Letting it go' : 'Let it go'}</button>
          </div>
        )}
        {inGame && game.phase === 'challenge' && !canChallenge && <button className="btn ghost" disabled>{iAmAccused ? `Waiting for ${nameOf(game.challenger!)} to decide...` : `${nameOf(game.challenger!)} may call LIAR...`}</button>}
      </section>

      {inGame && (
        <section className={`hand ${pickup ? 'pickup' : ''}`} aria-label="Your hand">
          {(() => {
            const sorted = sortHand(game.hand!);
            const two = sorted.length > 7;
            const rows = two ? [sorted.slice(0, Math.ceil(sorted.length / 2)), sorted.slice(Math.ceil(sorted.length / 2))] : [sorted];
            let k = 0;
            return rows.map((row, ri) => (
              <div key={ri} className={`handrow ${two ? 'two' : ''}`} style={{ ["--rn" as string]: Math.max(2, row.length), ["--ang" as string]: two ? '0deg' : `${Math.min(2.2, 16 / row.length).toFixed(2)}deg` }}>
                <AnimatePresence initial>
                  {row.map((c, i) => (
                    <HandCard key={c.id} card={c} index={k++} i={i} n={row.length} selected={sel.includes(c.id)} disabled={!myTurn} onClick={() => toggle(c.id)} />
                  ))}
                </AnimatePresence>
              </div>
            ));
          })()}
          <div className="handinfo">{myTurn ? `Selected ${sel.length} of ${game.config.maxCardsPerPlay} \u00b7 ` : ''}{game.hand!.length} cards {'\u00b7'} you are {nameOf(me)}</div>
        </section>
      )}

      <AnimatePresence>{game.phase === 'reveal' && game.reveal && <RevealOverlay key={game.seq} game={game} room={room} />}</AnimatePresence>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}

function PileStack({ count, lastCount, fresh }: { count: number; lastCount: number; fresh: boolean }) {
  const reduce = useReducedMotion();
  const shown = Math.min(count, 9);
  return (
    <div className="pile" aria-hidden>
      <AnimatePresence>
        {Array.from({ length: shown }, (_, i) => {
          const isNewest = i >= shown - Math.min(lastCount, shown) && fresh;
          const rot = ((i * 53) % 31) - 15;
          return (
            <m.div
              key={i}
              className="card pilecard"
              style={{ zIndex: i }}
              initial={reduce ? false : { y: 220, scale: 1.25, rotate: rot * 3, opacity: 0 }}
              animate={{ y: -i * 1.5, x: ((i * 17) % 13) - 6, scale: 1, rotate: rot, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0, scale: 0.8 }}
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 240, damping: 20, delay: isNewest ? (i - (shown - lastCount)) * 0.08 : 0 }}
            >
              <CardBack />
            </m.div>
          );
        })}
      </AnimatePresence>
      {count === 0 && <div className="pile-empty" />}
      {count > 0 && <span className="pile-count">{count}</span>}
    </div>
  );
}

// ---- Screen 5: challenge reveal --------------------------------------------

function recap(r: NonNullable<GameView['reveal']>, you: string, nameOf: (id: string) => string): string {
  const n = r.cards.length;
  const wrong = r.cards.filter((c) => c.rank !== r.claimRank);
  const names = wrong.map((c) => `${RANK_LABELS[c.rank - 1]}${SUIT_SYMBOL[c.suit]}`).join(', ');
  const who = (id: string) => (id === you ? 'You' : nameOf(id));
  if (!r.truthful) {
    if (r.accusedId === you) return `You said ${plural(n, 'card')} of ${rankPlural(r.claimRank)}, but ${wrong.length === 1 ? 'one was' : `${wrong.length} were`} ${names}. ${nameOf(r.challengerId)} was right.`;
    if (r.challengerId === you) return `Good call. ${wrong.length} of ${n} cards were not ${rankPlural(r.claimRank)} (${names}).`;
    return `${who(r.accusedId)} lied: ${names} ${wrong.length === 1 ? 'was' : 'were'} not ${rankPlural(r.claimRank)}.`;
  }
  if (r.challengerId === you) return `Bad call. Every card really was ${rankPlural(r.claimRank)}.`;
  if (r.accusedId === you) return `Honest play. ${nameOf(r.challengerId)} guessed wrong.`;
  return `${who(r.accusedId)} told the truth. ${who(r.challengerId)} picks up the pile.`;
}

function RevealOverlay({ game, room }: { game: GameView; room: RoomView }) {
  const r = game.reveal!;
  const reduce = useReducedMotion();
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.name ?? 'Someone';
  const [flipped, setFlipped] = useState(!!reduce);
  useEffect(() => { if (!reduce) haptic([60, 40, 120]); }, []);
  useEffect(() => {
    const t = setTimeout(() => { sfx(r.truthful ? 'safe' : 'caught'); haptic(r.truthful ? 40 : [80, 40, 80]); }, reduce ? 0 : 1300 + 450 * r.cards.length + 500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (r.challengerId === room.you) bump(r.truthful ? { wrongCalls: 1 } : { catches: 1, xp: 10 });
    else if (r.accusedId === room.you && !r.truthful) bump({ caughtLying: 1 });
  }, []);
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setFlipped(true), 1300);
    return () => clearTimeout(t);
  }, []);
  const n = r.cards.length;
  const flipEnd = reduce ? 0 : 1.3 + 0.45 * n + 0.5;
  const fade = { duration: reduce ? 0 : 0.25 };
  const you = room.you;
  return (
    <m.div className={`reveal ${r.truthful ? 'truth' : 'lie'}`} ref={(el) => el?.focus()} tabIndex={-1} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} role="dialog" aria-label="Challenge reveal">
      <m.div className="liar-stamp" initial={reduce ? false : { scale: 3.2, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 18 }}>
        LIAR!
      </m.div>
      <p className="who">{r.challengerId === you ? 'You call' : `${nameOf(r.challengerId)} calls`} {r.accusedId === you ? 'you out' : `${nameOf(r.accusedId)} out`}</p>
      <p className="claim">Claimed: {plural(n, 'card')} of {rankPlural(r.claimRank)}</p>
      <div className="reveal-cards">
        {r.cards.map((c, i) => (
          <FlipCard key={c.id} card={c} flipped={flipped} delay={i * 0.45} size={!reduce && flipped && c.rank !== r.claimRank ? 'wrong' : ''} />
        ))}
      </div>
      <p className="recap">{recap(r, you, nameOf)}</p>
      <m.div aria-live="assertive" className={`verdict ${r.truthful ? 'honest' : 'caught'}`} initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: flipEnd, duration: reduce ? 0 : 0.35 }}>
        <strong>{r.truthful ? 'It was the truth.' : 'Caught lying!'}</strong>
        <span>
          {r.collectorId === you ? 'You pick up' : `${nameOf(r.collectorId)} picks up`} {plural(r.pileSize, 'card')}.
          {r.winnerId ? ` ${r.winnerId === you ? 'That was your last card!' : `${nameOf(r.winnerId)} is out of cards and wins!`}` : ''}
        </span>
      </m.div>
    </m.div>
  );
}

// ---- Screen 6: winner / rematch --------------------------------------------

function Finale({ api, room, game }: { api: Api; room: RoomView; game: GameView }) {
  const win = room.players.find((p) => p.id === game.winner);
  const youWon = game.winner === room.you;
  const reduce = useReducedMotion();
  useEffect(() => { sfx(youWon ? 'win' : 'lose'); recordGame(youWon); }, []);
  const standings = room.players.filter((p) => !p.out).slice().sort((a, b) => (game.counts[a.id] ?? 99) - (game.counts[b.id] ?? 99));
  return (
    <main className={`panel-screen finale ${youWon ? 'won' : 'lost'}`}>
      {!reduce && youWon && <Confetti />}
      <m.div className="trophy" initial={reduce ? false : { scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 12 }}>{'\u265b'}</m.div>
      <h2 className="h2">{youWon ? 'You win!' : `${win?.name ?? 'Nobody'} wins`}</h2>
      <p className="muted">{game.endReason === 'forfeit' ? 'Everyone else left the table.' : youWon ? 'Straight face. Empty hand.' : 'Emptied their hand and survived the challenge.'}</p>
      <ul className="standings">
        {standings.map((p, i) => (
          <li key={p.id} className={p.id === game.winner ? 'first' : ''}>
            <span className="place">{i + 1}</span><Avatar p={p} size={32} /><span className="pname">{p.name}{p.id === room.you ? ' (you)' : ''}</span>
            <span className="left">{game.counts[p.id] === 0 ? 'out' : plural(game.counts[p.id] ?? 0, 'card')}</span>
          </li>
        ))}
      </ul>
      <button className="btn gold big" onClick={() => api.rematch()}>Rematch</button>
      <button className="link" onClick={api.leave}>Leave room</button>
    </main>
  );
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37) % 100, delay: (i % 12) * 0.18, dur: 2.8 + (i % 7) * 0.35, rot: (i * 47) % 360, c: ['#c9a45c', '#f4ecd8', '#2f8f6b', '#b3202a'][i % 4], w: 6 + (i % 4) * 3,
  })), []);
  return (
    <div className="confetti" aria-hidden>
      {bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: b.c, width: b.w, height: b.w * 1.6, transform: `rotate(${b.rot}deg)` }} />)}
    </div>
  );
}

// suppress unused warning for SUIT_SYMBOL import in some builds
void SUIT_SYMBOL;

function ServerSetup({ onBack, onSave }: { onBack: () => void; onSave: () => void }) {
  const [v, setV] = useState(localStorage.getItem('liar.server') || 'https://');
  const [err, setErr] = useState('');
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/.test(v.trim())) return setErr('Enter the full address, e.g. https://liar.onrender.com');
    setServerUrl(v);
    window.location.reload();
  };
  return (
    <main className="panel-screen">
      <button className="link back" onClick={onBack}>{'\u2190'} Back</button>
      <h2 className="h2">Game server</h2>
      <p className="muted">Online play needs the address of the LIAR server (where it was deployed). You only enter it once.</p>
      <form onSubmit={go} className="form">
        <label>Server address
          <input value={v} onChange={(e) => setV(e.target.value)} autoCapitalize="off" autoCorrect="off" inputMode="url" />
        </label>
        {err && <p role="alert" className="err">{err}</p>}
        <button className="btn big" type="submit">Save and continue</button>
      </form>
    </main>
  );
}
