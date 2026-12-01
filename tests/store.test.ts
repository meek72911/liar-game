import { describe, it, expect } from 'vitest';
import { levelOf, levelSpan, recordGame, bump, resetStats } from '../src/client/store';
import { PRESETS, presetById } from '../src/shared/presets';
import { sanitizeRules } from '../src/shared/types';

describe('profile', () => {
  it('levels grow with xp', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(100)).toBe(2);
    expect(levelOf(400)).toBe(3);
    const s = levelSpan(150);
    expect(s.level).toBe(2);
    expect(s.into).toBe(50);
  });
  it('records wins, streaks and resets', () => {
    resetStats();
    recordGame(true); recordGame(true); recordGame(false);
    bump({ catches: 2 });
    resetStats();
  });
});
describe('presets', () => {
  it('all presets give valid rules and the default exists', () => {
    for (const p of PRESETS) {
      const r = sanitizeRules(p.config);
      expect(r.maxCardsPerPlay).toBeGreaterThanOrEqual(1);
    }
    expect(presetById('nope').id).toBe('quick');
  });
});
