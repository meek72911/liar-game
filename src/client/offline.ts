// Offline mode: the same rules engine as the server, run in the browser, with computer opponents.
import { Game, Rng } from '../shared/engine';
import { decideChallenge, decidePlay, reactMs, thinkMs, Level } from '../shared/bot';
import { presetById, PresetId } from '../shared/presets';
import { DEFAULT_RULES, RoomView, RuleConfig, sanitizeRules } from '../shared/types';

export const BOT_NAMES = ['Vinnie', 'Mona', 'Sal', 'Dolly', 'Rico'];
export const HUMAN = 'you';
const defaultRng: Rng = (n) => Math.floor(Math.random() * n);

export interface OfflineOptions {
  name: string;
  bots: number; // 2-4
  level: Level;
  preset?: PresetId;
  rng?: Rng;
  /** Multiplies bot think time (tests use 0). */
  thinkScale?: number;
  config?: Partial<RuleConfig>;
  onChange: (v: RoomView) => void;
}

export class OfflineRoom {
  private game: Game | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private deadlineAt: number | null = null;
  private dead = false;
  readonly config: RuleConfig;
  readonly names: Record<string, string> = {};
  readonly ids: string[] = [];
  private rng: Rng;
  private think = 1;

  constructor(private o: OfflineOptions) {
    this.rng = o.rng ?? defaultRng;
    const bots = Math.min(4, Math.max(2, Math.round(o.bots)));
    this.ids = [HUMAN, ...Array.from({ length: bots }, (_, i) => `bot${i + 1}`)];
    this.names[HUMAN] = o.name.trim().slice(0, 16) || 'You';
    // shuffle bot names so each game feels different
    const pool = BOT_NAMES.filter((n) => n.toLowerCase() !== this.names[HUMAN].toLowerCase());
    for (let i = pool.length - 1; i > 0; i--) { const j = this.rng(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    this.ids.slice(1).forEach((id, i) => { this.names[id] = pool[i]; });
    const pre = presetById(o.preset ?? 'quick');
    this.think = pre.think;
    this.config = sanitizeRules({ ...DEFAULT_RULES, firstPlayer: 'random', ...pre.config, ...o.config });
    this.start();
  }

  private isBot = (id: string) => id !== HUMAN;

  start() {
    this.clear();
    this.game = new Game(this.ids, this.config, this.rng, HUMAN);
    this.after();
  }

  rematch() { this.start(); }
  destroy() { this.dead = true; this.clear(); }

  // ---- human actions (same shape as the online API) ----
  play(cardIds: string[]) { return this.act(() => this.game!.play(HUMAN, cardIds, this.game!.seq)); }
  challenge() { return this.act(() => this.game!.challenge(HUMAN, this.game!.seq)); }
  pass() { return this.act(() => this.game!.pass(HUMAN, this.game!.seq)); }
  private act(fn: () => { ok: boolean; message?: string; error?: string }) {
    if (!this.game) return { ok: false as const, error: 'no-game', message: 'No game running.' };
    const r = fn();
    if (r.ok) this.after();
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? 'error', message: r.message ?? 'Not allowed.' };
  }

  // ---- scheduling ----
  private clear() { this.timers.forEach(clearTimeout); this.timers = []; this.deadlineAt = null; }
  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(() => { if (!this.dead) fn(); }, ms));
  }
  private scale() { return (this.o.thinkScale ?? 1) * this.think; }

  private after() {
    const g = this.game!;
    this.clear();
    if (g.phase !== 'finished') {
      const seq = g.seq;
      if (g.phase === 'turn' && g.turn && this.isBot(g.turn)) {
        const bot = g.turn;
        this.later(thinkMs(this.o.level, this.rng, this.scale()), () => {
          const m = decidePlay(g.view(bot), this.o.level, this.rng);
          if (m.kind === 'play') g.play(bot, m.cardIds, seq);
          this.after();
        });
      } else if (g.phase === 'turn' && g.turn === HUMAN && this.config.turnTimerMs > 0) {
        const ms = this.config.turnTimerMs;
        this.deadlineAt = Date.now() + ms;
        this.later(ms, () => { g.autoPlay(seq); this.after(); });
      } else if (g.phase === 'challenge') {
        const ms = this.config.challengeWindowMs;
        this.deadlineAt = Date.now() + ms;
        this.later(ms, () => { g.closeWindow(seq); this.after(); });
        for (const bot of g.order.filter((p) => this.isBot(p) && p !== g.lastPlay?.playerId)) {
          this.later(Math.min(ms - 500, reactMs(this.rng, this.scale())), () => {
            if (g.seq !== seq || g.phase !== 'challenge') return;
            const m = decideChallenge(g.view(bot), this.o.level, this.rng, bot);
            const r = m.kind === 'challenge' ? g.challenge(bot, seq) : g.pass(bot, seq);
            if (r.ok) this.after();
          });
        }
      } else if (g.phase === 'reveal') {
        const ms = this.config.revealMs;
        this.deadlineAt = Date.now() + ms;
        this.later(ms, () => { g.finishReveal(seq); this.after(); });
      }
    }
    this.o.onChange(this.view());
  }

  view(): RoomView {
    const g = this.game!;
    return {
      code: 'OFFLINE',
      status: g.phase === 'finished' ? 'finished' : 'playing',
      hostId: HUMAN,
      you: HUMAN,
      config: this.config,
      players: this.ids.map((id) => ({ id, name: this.names[id], connected: true, isHost: id === HUMAN, out: !g.isActive(id) })),
      game: g.view(HUMAN),
      deadlineIn: this.deadlineAt ? Math.max(0, this.deadlineAt - Date.now()) : null,
      serverNow: Date.now(),
    };
  }
}
