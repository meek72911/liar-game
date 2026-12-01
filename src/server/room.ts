import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Server } from 'socket.io';
import { Game, Rng } from '../shared/engine';
import {
  MAX_PLAYERS, MIN_PLAYERS, RoomView, RuleConfig, DEFAULT_RULES, sanitizeRules, EMOTES,
} from '../shared/types';

export type Reply = { ok: true; [k: string]: unknown } | { ok: false; error: string; message: string };
const err = (error: string, message: string): Reply => ({ ok: false, error, message });
const good = (extra: Record<string, unknown> = {}): Reply => ({ ok: true, ...extra });

export const cryptoRng: Rng = (n) => randomInt(0, n);

interface PlayerRec {
  id: string;
  name: string;
  token: string;
  socketId: string | null;
  connected: boolean;
  out: boolean; // removed from the running game
  discTimer?: NodeJS.Timeout;
}

const ACTION_MEMORY = 64;

export class Room {
  players: PlayerRec[] = [];
  hostId = '';
  config: RuleConfig;
  game: Game | null = null;
  status: 'lobby' | 'playing' | 'finished' = 'lobby';
  lastActive = Date.now();
  private timer: NodeJS.Timeout | null = null;
  private deadlineAt: number | null = null;
  private seen = new Map<string, string[]>();
  private say: { from: string; text: string; n: number } | undefined;
  private sayN = 0;
  private lastEmote = new Map<string, number>();

  constructor(
    readonly code: string,
    private io: Server,
    private rng: Rng,
    config?: Partial<RuleConfig>,
    private onEmpty?: (code: string) => void,
  ) {
    this.config = sanitizeRules({ ...DEFAULT_RULES, ...config });
  }

  // ---- membership -----------------------------------------------------------

  static cleanName(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const n = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return n.length >= 1 ? n : null;
  }

  private find(id: string) {
    return this.players.find((p) => p.id === id);
  }

  join(rawName: unknown, socketId: string): Reply {
    const name = Room.cleanName(rawName);
    if (!name) return err('bad-name', 'Pick a nickname (1-16 characters).');
    if (this.status !== 'lobby') return err('in-progress', 'This game has already started.');
    if (this.players.length >= MAX_PLAYERS) return err('full', 'This room is full (5 players).');
    if (this.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return err('name-taken', 'That nickname is taken in this room.');
    const p: PlayerRec = { id: randomBytes(6).toString('hex'), name, token: randomBytes(16).toString('hex'), socketId, connected: true, out: false };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    this.touch();
    return good({ playerId: p.id, token: p.token });
  }

  resume(playerId: unknown, token: unknown, socketId: string): { reply: Reply; replaced?: string | null } {
    const p = typeof playerId === 'string' ? this.find(playerId) : undefined;
    if (!p || typeof token !== 'string') return { reply: err('no-seat', 'Your seat was not found in this room.') };
    const a = Buffer.from(p.token);
    const b = Buffer.from(token);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { reply: err('no-seat', 'Your seat was not found in this room.') };
    const replaced = p.socketId && p.socketId !== socketId ? p.socketId : null;
    p.socketId = socketId;
    p.connected = true;
    if (p.discTimer) clearTimeout(p.discTimer);
    p.discTimer = undefined;
    this.touch();
    return { reply: good({ playerId: p.id, token: p.token }), replaced };
  }

  disconnect(playerId: string, socketId: string) {
    const p = this.find(playerId);
    if (!p || p.socketId !== socketId) return; // a newer socket already took over
    p.connected = false;
    p.socketId = null;
    this.touch();
    this.transferHostIfNeeded();
    if (p.discTimer) clearTimeout(p.discTimer);
    const inGame = this.status === 'playing' && !p.out;
    const grace = inGame ? this.config.disconnectGraceMs : 30000;
    p.discTimer = setTimeout(() => {
      if (p.connected) return;
      this.dropPlayer(p.id);
    }, grace);
    this.broadcast();
  }

  leave(playerId: string): Reply {
    if (!this.find(playerId)) return err('no-seat', 'Not in this room.');
    this.dropPlayer(playerId);
    return good();
  }

  /** Remove a seat for good (leave, or disconnect grace ran out). */
  private dropPlayer(id: string) {
    const p = this.find(id);
    if (!p) return;
    if (p.discTimer) clearTimeout(p.discTimer);
    if (this.status === 'playing' && this.game && !p.out) {
      p.out = true;
      this.game.removePlayer(id);
      this.afterGameChange();
      // keep the record so the name stays on the scoreboard; they cannot resume
      p.token = randomBytes(16).toString('hex');
      p.connected = false;
      p.socketId = null;
    } else if (this.status === 'playing' || this.status === 'finished') {
      // already out or game over: just forget them unless the final screen needs them
      if (this.status === 'finished') {
        this.players = this.players.filter((x) => x.id !== id);
      } else {
        p.connected = false;
        p.socketId = null;
      }
    } else {
      this.players = this.players.filter((x) => x.id !== id);
    }
    this.transferHostIfNeeded();
    if (this.players.every((x) => !x.connected)) {
      // nobody is here; the manager's sweeper will delete the room after a while
      this.clearTimer();
    }
    this.broadcast();
  }

  private transferHostIfNeeded() {
    const host = this.find(this.hostId);
    if (host && host.connected && !host.out) return;
    const next = this.players.find((p) => p.connected && !p.out);
    if (next) this.hostId = next.id;
  }

  // ---- lobby ----------------------------------------------------------------

  setConfig(playerId: string, cfg: Partial<RuleConfig>): Reply {
    if (playerId !== this.hostId) return err('not-host', 'Only the host can change the rules.');
    if (this.status !== 'lobby') return err('in-progress', 'Rules are locked once the game starts.');
    this.config = sanitizeRules({ ...this.config, ...cfg });
    this.touch();
    this.broadcast();
    return good();
  }

  start(playerId: string): Reply {
    if (playerId !== this.hostId) return err('not-host', 'Only the host can start the game.');
    if (this.status !== 'lobby') return err('in-progress', 'The game has already started.');
    // players who are not connected are dropped from the lobby first
    this.players = this.players.filter((p) => {
      if (p.connected) return true;
      if (p.discTimer) clearTimeout(p.discTimer);
      return false;
    });
    this.transferHostIfNeeded();
    if (this.players.length < MIN_PLAYERS) return err('too-few', `Need at least ${MIN_PLAYERS} players to start.`);
    if (this.players.length > MAX_PLAYERS) return err('too-many', 'Too many players.');
    for (const p of this.players) p.out = false;
    this.seen.clear();
    this.game = new Game(this.players.map((p) => p.id), this.config, this.rng, this.hostId);
    this.status = 'playing';
    this.touch();
    this.afterGameChange();
    return good();
  }

  rematch(playerId: string): Reply {
    if (!this.find(playerId)) return err('no-seat', 'Not in this room.');
    if (this.status === 'lobby') return good(); // already reset by someone else
    if (this.status !== 'finished') return err('in-progress', 'The game is still running.');
    this.clearTimer();
    this.players = this.players.filter((p) => p.connected);
    for (const p of this.players) p.out = false;
    this.game = null;
    this.status = 'lobby';
    this.transferHostIfNeeded();
    this.touch();
    this.broadcast();
    return good();
  }

  // ---- gameplay -------------------------------------------------------------

  private dedupe(playerId: string, actionId: unknown): boolean {
    if (typeof actionId !== 'string' || actionId.length === 0 || actionId.length > 64) return false;
    const list = this.seen.get(playerId) ?? [];
    if (list.includes(actionId)) return true;
    list.push(actionId);
    if (list.length > ACTION_MEMORY) list.shift();
    this.seen.set(playerId, list);
    return false;
  }

  act(playerId: string, kind: 'play' | 'challenge' | 'pass', payload: { cardIds?: unknown; seq?: unknown; actionId?: unknown; claimRank?: unknown }): Reply {
    const p = this.find(playerId);
    if (!p || p.out) return err('not-in-game', 'You are not in this game.');
    if (this.status !== 'playing' || !this.game) return err('no-game', 'There is no game running.');
    if (typeof payload.seq !== 'number' || !Number.isInteger(payload.seq)) return err('bad-request', 'Bad request.');
    if (this.dedupe(playerId, payload.actionId)) return good({ duplicate: true });
    let res;
    if (kind === 'play') {
      const ids = Array.isArray(payload.cardIds) && payload.cardIds.length <= 4 && payload.cardIds.every((x) => typeof x === 'string') ? (payload.cardIds as string[]) : null;
      if (!ids) return err('bad-request', 'Bad request.');
      res = this.game.play(playerId, ids, payload.seq, typeof payload.claimRank === 'number' ? payload.claimRank : undefined);
    } else if (kind === 'challenge') {
      res = this.game.challenge(playerId, payload.seq);
    } else {
      res = this.game.pass(playerId, payload.seq);
    }
    if (!res.ok) return err(res.error, res.message);
    this.touch();
    this.afterGameChange();
    return good();
  }

  /** Called after every accepted game transition: reschedule timers, tell everyone. */
  private afterGameChange() {
    const g = this.game;
    this.clearTimer();
    if (!g) return this.broadcast();
    if (g.phase === 'finished') {
      this.status = 'finished';
      this.broadcast();
      return;
    }
    const seq = g.seq;
    let ms = 0;
    let fire: (() => void) | null = null;
    if (g.phase === 'turn' && g.config.turnTimerMs > 0) {
      ms = g.config.turnTimerMs;
      fire = () => g.autoPlay(seq);
    } else if (g.phase === 'challenge') {
      ms = g.config.challengeWindowMs;
      fire = () => g.closeWindow(seq);
    } else if (g.phase === 'reveal') {
      ms = g.config.revealMs;
      fire = () => g.finishReveal(seq);
    }
    if (fire) {
      const f = fire;
      this.deadlineAt = Date.now() + ms;
      this.timer = setTimeout(() => {
        this.timer = null;
        f();
        this.afterGameChange();
      }, ms);
    }
    this.broadcast();
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadlineAt = null;
  }

  emote(playerId: string, id: unknown): Reply {
    const p = this.find(playerId);
    if (!p) return err('no-seat', 'Not in this room.');
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(EMOTES, id)) return err('bad-request', 'Bad request.');
    const now = Date.now();
    if (now - (this.lastEmote.get(playerId) ?? 0) < 2000) return err('rate-limit', 'Easy there.');
    this.lastEmote.set(playerId, now);
    this.say = { from: playerId, text: EMOTES[id], n: ++this.sayN };
    this.broadcast();
    return good();
  }

  // ---- views ----------------------------------------------------------------

  viewFor(pid: string): RoomView {
    return {
      code: this.code,
      status: this.status,
      hostId: this.hostId,
      you: pid,
      config: this.config,
      players: this.players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, isHost: p.id === this.hostId, out: p.out })),
      game: this.game ? this.game.view(pid) : null,
      deadlineIn: this.deadlineAt ? Math.max(0, this.deadlineAt - Date.now()) : null,
      serverNow: Date.now(),
      say: this.say,
    };
  }

  broadcast() {
    for (const p of this.players) {
      if (p.socketId) this.io.to(p.socketId).emit('room:state', this.viewFor(p.id));
    }
  }

  touch() {
    this.lastActive = Date.now();
  }

  hasConnected() {
    return this.players.some((p) => p.connected);
  }

  destroy() {
    this.clearTimer();
    for (const p of this.players) if (p.discTimer) clearTimeout(p.discTimer);
    this.onEmpty?.(this.code);
  }
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class RoomManager {
  rooms = new Map<string, Room>();
  private sweeper: NodeJS.Timeout;
  constructor(private io: Server, private rng: Rng = cryptoRng, private maxRooms = 500) {
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref?.();
  }
  newCode(): string | null {
    for (let i = 0; i < 50; i++) {
      let c = '';
      for (let k = 0; k < 4; k++) c += CODE_CHARS[randomInt(0, CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
    return null;
  }
  create(config?: Partial<RuleConfig>): Room | null {
    if (this.rooms.size >= this.maxRooms) return null;
    const code = this.newCode();
    if (!code) return null;
    const room = new Room(code, this.io, this.rng, config);
    this.rooms.set(code, room);
    return room;
  }
  get(code: unknown): Room | undefined {
    if (typeof code !== 'string') return undefined;
    return this.rooms.get(code.trim().toUpperCase());
  }
  sweep(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      const idle = now - room.lastActive;
      if ((!room.hasConnected() && idle > 10 * 60_000) || idle > 6 * 3600_000) {
        room.destroy();
        this.rooms.delete(code);
      }
    }
  }
  close() {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) r.destroy();
    this.rooms.clear();
  }
}
