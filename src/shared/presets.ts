import type { RuleConfig } from './types';

export type PresetId = 'quick' | 'classic' | 'hardcore' | 'chaos';
export interface Preset { id: PresetId; label: string; blurb: string; config: Partial<RuleConfig>; /** multiplies bot think time (offline) */ think: number }

export const PRESETS: Preset[] = [
  { id: 'quick', label: 'Quick', blurb: 'First to empty their hand wins. Fast bots, short reveals.', config: { winCondition: 'immediate', challengeWindowMs: 5000, revealMs: 3500, turnTimerMs: 0 }, think: 0.6 },
  { id: 'classic', label: 'Classic', blurb: 'Your last play must survive a challenge. No timers.', config: { winCondition: 'surviveChallenge', challengeWindowMs: 9000, revealMs: 5500, turnTimerMs: 0 }, think: 1 },
  { id: 'hardcore', label: 'Hardcore', blurb: 'Max 2 cards a play, 20 second turns, last play must survive.', config: { winCondition: 'surviveChallenge', maxCardsPerPlay: 2, turnTimerMs: 20000, challengeWindowMs: 6000, revealMs: 4000 }, think: 0.8 },
  { id: 'chaos', label: 'Chaos', blurb: 'Loser leads, quick calls, hand empty wins.', config: { winCondition: 'immediate', afterChallenge: 'loserLeads', challengeWindowMs: 4000, revealMs: 3000, turnTimerMs: 0 }, think: 0.5 },
];
export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
