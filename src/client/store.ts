// On-device profile: stats, XP, settings. Nothing leaves the phone.
import { useSyncExternalStore } from 'react';

export interface Stats {
  games: number; wins: number; losses: number; streak: number; bestStreak: number;
  catches: number; wrongCalls: number; caughtLying: number; bluffsSurvived: number; xp: number;
}
export interface Settings { haptics: boolean; tutorialSeen: boolean }

const SK = 'liar.stats.v1';
const PK = 'liar.settings.v1';
const ZERO: Stats = { games: 0, wins: 0, losses: 0, streak: 0, bestStreak: 0, catches: 0, wrongCalls: 0, caughtLying: 0, bluffsSurvived: 0, xp: 0 };
const DEF: Settings = { haptics: true, tutorialSeen: false };

function read<T>(key: string, d: T): T {
  try { return { ...d, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return d; }
}
let stats: Stats = read(SK, ZERO);
let settings: Settings = read(PK, DEF);
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const persist = () => { try { localStorage.setItem(SK, JSON.stringify(stats)); localStorage.setItem(PK, JSON.stringify(settings)); } catch { /* storage blocked */ } };

export const useStats = () => useSyncExternalStore(subscribe, () => stats);
export const useSettings = () => useSyncExternalStore(subscribe, () => settings);
export const getSettings = () => settings;

export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  settings = { ...settings, [k]: v }; persist(); emit();
}
export function bump(delta: Partial<Stats>) {
  if (ctx.hot) return;
  const n = { ...stats };
  for (const k of Object.keys(delta) as (keyof Stats)[]) n[k] += delta[k] ?? 0;
  stats = n; persist(); emit();
}
// ---- meta: achievements and the daily challenge ----
export interface Meta { ach: Record<string, string>; dailyDone: string; dailyStreak: number; bestDaily: number; dailyPlayed: string }
const MK = 'liar.meta.v1';
const MZERO: Meta = { ach: {}, dailyDone: '', dailyStreak: 0, bestDaily: 0, dailyPlayed: '' };
let meta: Meta = read(MK, MZERO);
export const getMeta = () => meta;
export const getStats = () => stats;
export const useMeta = () => useSyncExternalStore(subscribe, () => meta);
const persistMeta = () => { try { localStorage.setItem(MK, JSON.stringify(meta)); } catch { /* storage blocked */ } };

export interface GameCtx { level?: string; preset?: string; daily?: boolean; hot?: boolean }
let ctx: GameCtx = {};
export const setGameCtx = (c: GameCtx) => { ctx = c; };
export const todayKey = (d = new Date()) => d.toLocaleDateString('en-CA');
const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return todayKey(d); };
export const dailySeed = (key = todayKey()) => [...key].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);

export interface Achievement { id: string; title: string; desc: string; test: (s: Stats, m: Meta) => boolean }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_game', title: 'Dealt in', desc: 'Finish your first game', test: (s) => s.games >= 1 },
  { id: 'first_win', title: 'Straight face', desc: 'Win a game', test: (s) => s.wins >= 1 },
  { id: 'streak3', title: 'Hat trick', desc: 'Win 3 games in a row', test: (s) => s.bestStreak >= 3 },
  { id: 'catch5', title: 'Sharp eye', desc: 'Catch 5 liars', test: (s) => s.catches >= 5 },
  { id: 'catch25', title: 'Bloodhound', desc: 'Catch 25 liars', test: (s) => s.catches >= 25 },
  { id: 'games25', title: 'Regular', desc: 'Play 25 games', test: (s) => s.games >= 25 },
  { id: 'level5', title: 'High roller', desc: 'Reach level 5', test: (s) => levelOf(s.xp) >= 5 },
  { id: 'daily1', title: 'Daily driver', desc: 'Win a daily challenge', test: (_s, m) => m.bestDaily >= 1 },
  { id: 'daily3', title: 'Creature of habit', desc: '3 day challenge streak', test: (_s, m) => m.bestDaily >= 3 },
  { id: 'hardwin', title: 'Against the odds', desc: 'Beat Hard bots', test: (_s, m) => !!m.ach.__hardwin },
];
let toasts: string[] = [];
export const takeToasts = () => { const t = toasts; toasts = []; return t; };
function evalAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (!meta.ach[a.id] && a.test(stats, meta)) { meta = { ...meta, ach: { ...meta.ach, [a.id]: todayKey() } }; toasts.push(a.title); }
  }
}

export const isHot = () => !!ctx.hot;
export function recordGame(won: boolean) {
  if (ctx.hot) return; // pass-and-play does not count toward one person's stats
  if (won && ctx.level === 'hard') meta = { ...meta, ach: { ...meta.ach, __hardwin: '1' } };
  if (ctx.daily) {
    const key = todayKey();
    meta = { ...meta, dailyPlayed: key };
    if (won && meta.dailyDone !== key) {
      const streak = meta.dailyDone === yesterdayKey() ? meta.dailyStreak + 1 : 1;
      meta = { ...meta, dailyDone: key, dailyStreak: streak, bestDaily: Math.max(meta.bestDaily, streak) };
    }
  }

  const streak = won ? stats.streak + 1 : 0;
  stats = { ...stats, games: stats.games + 1, wins: stats.wins + (won ? 1 : 0), losses: stats.losses + (won ? 0 : 1), streak, bestStreak: Math.max(stats.bestStreak, streak), xp: stats.xp + 20 + (won ? 50 : 0) };
  evalAchievements(); persist(); persistMeta(); emit();
}
export function resetStats() { stats = { ...ZERO }; meta = { ...MZERO }; persist(); persistMeta(); emit(); }

/** Level n needs 100 * (n-1)^2 xp in total. */
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 100)) + 1;
export const levelSpan = (xp: number) => { const l = levelOf(xp); const lo = 100 * (l - 1) ** 2; const hi = 100 * l ** 2; return { level: l, into: xp - lo, need: hi - lo }; };

/** Vibrate if the player allows it. */
export function haptic(p: number | number[]) {
  if (!settings.haptics) return;
  try { navigator.vibrate?.(p); } catch { /* unsupported */ }
}
