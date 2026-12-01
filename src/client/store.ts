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
  const n = { ...stats };
  for (const k of Object.keys(delta) as (keyof Stats)[]) n[k] += delta[k] ?? 0;
  stats = n; persist(); emit();
}
export function recordGame(won: boolean) {
  const streak = won ? stats.streak + 1 : 0;
  stats = { ...stats, games: stats.games + 1, wins: stats.wins + (won ? 1 : 0), losses: stats.losses + (won ? 0 : 1), streak, bestStreak: Math.max(stats.bestStreak, streak), xp: stats.xp + 20 + (won ? 50 : 0) };
  persist(); emit();
}
export function resetStats() { stats = { ...ZERO }; persist(); emit(); }

/** Level n needs 100 * (n-1)^2 xp in total. */
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 100)) + 1;
export const levelSpan = (xp: number) => { const l = levelOf(xp); const lo = 100 * (l - 1) ** 2; const hi = 100 * l ** 2; return { level: l, into: xp - lo, need: hi - lo }; };

/** Vibrate if the player allows it. */
export function haptic(p: number | number[]) {
  if (!settings.haptics) return;
  try { navigator.vibrate?.(p); } catch { /* unsupported */ }
}
