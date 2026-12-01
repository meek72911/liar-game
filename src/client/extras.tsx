import { useEffect, useRef, useState } from 'react';
import { getServerUrl, isNativeApp, setServerUrl } from './net';
import { ACHIEVEMENTS, levelSpan, resetStats, setSetting, todayKey, useMeta, useSettings, useStats } from './store';
import { setSound, soundOn } from './sound';
import { getTheme, setTheme, THEME_IDS } from './theme';

export type SheetId = 'help' | 'stats' | 'settings';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button ref={ref} className="iconbtn" aria-label="Close" onClick={onClose}>{'\u00d7'}</button></header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

const STEPS = [
  { h: 'Get rid of your cards', p: 'Everyone is dealt part of a 52 card deck. The first player to empty their hand wins.' },
  { h: 'Play face down, name the rank', p: 'On your turn, put 1 to 4 cards face down and say they are the required rank. The rank goes up by one every turn: Ace, 2, 3... King, then Ace again.' },
  { h: 'Lying is allowed', p: 'You do not have to hold that rank. Bluff, or tell the truth. Nobody sees your cards.' },
  { h: 'Call LIAR!', p: 'Only the player after the one who played may call it. Think they lied? Tap LIAR! before your timer ends, or let it go and the right moves to the next player. The cards flip. If they lied, they pick up the whole pile. If they told the truth, you do.' },
  { h: 'Free claim (optional rule)', p: 'When the host turns on Free claim, you pick any 1 to 4 cards and say any rank you like each turn, for example two 4s called as two 6s. The rank does not have to rise. A call checks the cards against the rank you said.' },
  { h: 'Tips', p: 'Four of a kind exists, so if you hold three Kings and someone claims two, they are lying. Keep a straight face.' },
];

export function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const last = i === STEPS.length - 1;
  const s = STEPS[i];
  return (
    <Sheet title="How to play" onClose={onClose}>
      <div className="tut">
        <div className="tut-n">{i + 1} / {STEPS.length}</div>
        <h3>{s.h}</h3>
        <p>{s.p}</p>
        <div className="tut-dots" aria-hidden>{STEPS.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        <div className="row">
          <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          <button className="btn gold" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? 'Got it' : 'Next'}</button>
        </div>
      </div>
    </Sheet>
  );
}

export function StatsStrip({ onOpen }: { onOpen: () => void }) {
  const st = useStats();
  const { level, into, need } = levelSpan(st.xp);
  return (
    <button className="statstrip" onClick={onOpen} aria-label={`Level ${level}. ${st.wins} wins, ${st.losses} losses. Open stats`}>
      <span className="lvl">LV {level}</span>
      <span className="xpbar"><i style={{ width: `${Math.round((into / need) * 100)}%` }} /></span>
      <span className="rec">{st.wins}W {st.losses}L{st.streak > 1 ? ` \u00b7 ${st.streak} streak` : ''}</span>
    </button>
  );
}

export function DailyButton({ onPlay }: { onPlay: () => void }) {
  const m = useMeta();
  const done = m.dailyDone === todayKey();
  return (
    <button className="btn ghost big daily" onClick={onPlay}>
      <span>Daily challenge</span>
      <small>{done ? `Done today \u00b7 ${m.dailyStreak} day streak` : m.dailyStreak > 0 ? `Win to keep your ${m.dailyStreak} day streak` : 'Same deal for everyone today. Win it.'}</small>
    </button>
  );
}

export function Toasts({ items, onDone }: { items: string[]; onDone: () => void }) {
  useEffect(() => { if (!items.length) return; const t = setTimeout(onDone, 3800); return () => clearTimeout(t); }, [items, onDone]);
  if (!items.length) return null;
  return <div className="toasts" role="status">{items.map((t) => <div key={t} className="toast">{'\u2605'} Achievement: <b>{t}</b></div>)}</div>;
}

export function StatsSheet({ onClose }: { onClose: () => void }) {
  const st = useStats();
  const meta = useMeta();
  const { level, into, need } = levelSpan(st.xp);
  const rows: [string, string | number][] = [
    ['Games played', st.games], ['Wins', st.wins], ['Win rate', st.games ? `${Math.round((st.wins / st.games) * 100)}%` : '-'],
    ['Current streak', st.streak], ['Best streak', st.bestStreak], ['Liars caught', st.catches],
    ['Wrong calls', st.wrongCalls], ['Times you were caught', st.caughtLying],
  ];
  return (
    <Sheet title="Your stats" onClose={onClose}>
      <p className="muted small">Saved on this device only.</p>
      <div className="lvlbig"><strong>Level {level}</strong><span className="xpbar"><i style={{ width: `${Math.round((into / need) * 100)}%` }} /></span><span className="small muted">{into} / {need} XP to next level</span></div>
      <dl className="statgrid">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h3 className="subh">Achievements</h3>
      <ul className="achs">{ACHIEVEMENTS.map((a) => <li key={a.id} className={meta.ach[a.id] ? 'got' : ''}><span className="medal" aria-hidden>{meta.ach[a.id] ? '\u2605' : '\u2606'}</span><span><b>{a.title}</b><small>{a.desc}</small></span></li>)}</ul>
    </Sheet>
  );
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [theme, setT] = useState(getTheme());
  const [snd, setSnd] = useState(soundOn());
  const [server, setServer] = useState(getServerUrl() ?? '');
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="setrow"><span>Sound</span><button className={`chip ${snd ? 'on' : ''}`} aria-pressed={snd} onClick={() => { setSound(!snd); setSnd(!snd); }}>{snd ? 'On' : 'Off'}</button></div>
      <div className="setrow"><span>Vibration</span><button className={`chip ${s.haptics ? 'on' : ''}`} aria-pressed={s.haptics} onClick={() => setSetting('haptics', !s.haptics)}>{s.haptics ? 'On' : 'Off'}</button></div>
      <div className="opt"><span className="optl">Look</span>
        <div className="chips">{THEME_IDS.map((t) => <button key={t} className={`chip ${theme === t ? 'on' : ''}`} aria-pressed={theme === t} onClick={() => { setTheme(t); setT(t); }}>{t}</button>)}</div>
      </div>
      {isNativeApp() && (
        <div className="opt"><span className="optl">Game server address</span>
          <input value={server} placeholder="https://" onChange={(e) => { setServer(e.target.value); setSaved(false); }} autoCapitalize="off" autoCorrect="off" inputMode="url" />
          <button className="btn ghost" onClick={() => { if (/^https?:\/\/[^\s/]+\.[^\s/]+/.test(server.trim())) { setServerUrl(server); setSaved(true); setTimeout(() => location.reload(), 600); } }}>{saved ? 'Saved' : 'Save address'}</button>
        </div>
      )}
      <div className="opt"><span className="optl">Data</span>
        {confirm
          ? <div className="row"><button className="btn ghost" onClick={() => setConfirm(false)}>Keep my stats</button><button className="btn liar" onClick={() => { resetStats(); setConfirm(false); }}>Yes, reset</button></div>
          : <button className="btn ghost" onClick={() => setConfirm(true)}>Reset stats</button>}
      </div>
    </Sheet>
  );
}

export function HotseatSetup({ onBack, onStart }: { onBack: () => void; onStart: (names: string[], freeClaim: boolean) => void }) {
  const [n, setN] = useState(3);
  const [free, setFree] = useState(false);
  const [names, setNames] = useState(['', '', '', '', '']);
  const go = (ev: React.FormEvent) => {
    ev.preventDefault();
    const list = names.slice(0, n).map((x, i) => x.trim() || `Player ${i + 1}`);
    if (new Set(list.map((x) => x.toLowerCase())).size !== list.length) return;
    onStart(list, free);
  };
  return (
    <main className="panel-screen">
      <button className="link back" onClick={onBack}>{'\u2190'} Back</button>
      <h2 className="h2">Pass and play</h2>
      <p className="muted">One phone, 3 to 5 people. The screen is hidden between turns so nobody sees your cards.</p>
      <form onSubmit={go} className="form">
        <div className="opt"><span className="optl">Players</span>
          <div className="chips">{[3, 4, 5].map((k) => <button type="button" key={k} className={`chip ${n === k ? 'on' : ''}`} aria-pressed={n === k} onClick={() => setN(k)}>{k}</button>)}</div>
        </div>
        <div className="opt"><span className="optl">Claims</span>
          <div className="chips">{[[false, 'rank rises'], [true, 'free claim']].map(([v, t]) => <button type="button" key={String(t)} className={`chip ${free === v ? 'on' : ''}`} aria-pressed={free === v} onClick={() => setFree(v as boolean)}>{t as string}</button>)}</div>
        </div>
        {Array.from({ length: n }, (_, i) => (
          <label key={i}>Player {i + 1}
            <input value={names[i]} maxLength={16} placeholder={`Player ${i + 1}`} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
          </label>
        ))}
        <button className="btn gold big">Deal</button>
      </form>
    </main>
  );
}

export function HandOff({ name, onReady }: { name: string; onReady: () => void }) {
  return (
    <main className="panel-screen handoff" role="dialog" aria-label={`Pass the phone to ${name}`}>
      <p className="muted">Pass the phone to</p>
      <h2 className="h2 big-name">{name}</h2>
      <button className="btn gold big" onClick={onReady} autoFocus>I am {name}. Show my cards</button>
    </main>
  );
}
