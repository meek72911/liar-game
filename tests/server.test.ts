import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as ioc, Socket } from 'socket.io-client';
import { createGameServer, ServerHandle } from '../src/server/index';
import type { RoomView, Card } from '../src/shared/types';

process.env.MAX_CONN_PER_IP = '1000';
process.env.MAX_ROOM_CREATES = '1000';
let srv: ServerHandle;
const url = () => `http://localhost:${srv.port}`;
const sockets: Socket[] = [];

beforeAll(async () => {
  srv = await createGameServer({ port: 0, staticDir: '/nonexistent' });
});
afterAll(async () => {
  sockets.forEach((s) => s.close());
  await srv.close();
});

class Client {
  s: Socket;
  state: RoomView | null = null;
  playerId = '';
  token = '';
  code = '';
  constructor(public name: string) {
    this.s = ioc(url(), { transports: ['websocket'], forceNew: true });
    sockets.push(this.s);
    this.s.on('room:state', (st: RoomView) => (this.state = st));
  }
  ready() {
    return new Promise<void>((r) => (this.s.connected ? r() : this.s.on('connect', () => r())));
  }
  emit(ev: string, payload: object = {}): Promise<any> {
    return new Promise((r) => this.s.emit(ev, payload, r));
  }
  async create(config = {}) {
    await this.ready();
    const r = await this.emit('room:create', { name: this.name, config });
    this.playerId = r.playerId; this.token = r.token; this.code = r.code;
    return r;
  }
  async join(code: string) {
    await this.ready();
    const r = await this.emit('room:join', { name: this.name, code });
    if (r.ok) { this.playerId = r.playerId; this.token = r.token; this.code = r.code; }
    return r;
  }
  get g() { return this.state!.game!; }
  async waitFor(pred: (s: RoomView) => boolean, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (this.state && pred(this.state)) return this.state;
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error(`${this.name}: timed out waiting; state=${JSON.stringify(this.state?.game ? { ...this.state.game, hand: undefined } : this.state)}`);
  }
}

async function room(n: number, config: object = {}) {
  const cs = Array.from({ length: n }, (_, i) => new Client(`P${i + 1}`));
  await cs[0].create(config);
  for (let i = 1; i < n; i++) expect((await cs[i].join(cs[0].code)).ok).toBe(true);
  await cs[n - 1].waitFor((s) => s.players.length === n);
  return cs;
}
const fast = { challengeWindowMs: 600, revealMs: 100, turnTimerMs: 0, disconnectGraceMs: 800 };

describe('rooms', () => {
  it('create, join with short code, rejects bad names, duplicates, 6th player, late join', async () => {
    const cs = await room(5, fast);
    expect(cs[0].code).toMatch(/^[A-Z]{4}$/);
    expect(cs[0].state!.hostId).toBe(cs[0].playerId);
    const x = new Client('P6');
    expect(await x.join(cs[0].code)).toMatchObject({ ok: false, error: 'full' });
    const y = new Client('P1');
    const z = new Client('Zed');
    expect(await z.join('ZZZZ')).toMatchObject({ ok: false, error: 'no-room' });
    expect(await y.join(cs[0].code)).toMatchObject({ ok: false });
    const bad = new Client('   ');
    await bad.ready();
    expect(await bad.emit('room:join', { name: '   ', code: cs[0].code })).toMatchObject({ ok: false, error: 'bad-name' });
  });

  it('emotes: preset ids only, shown to everyone, rate limited', async () => {
    const [a, b, c] = await room(3);
    expect((await a.emit('room:emote', { id: 'gg' })).ok).toBe(true);
    await b.waitFor((st) => st.say?.text === 'Good game');
    expect(c.state!.say?.from).toBe(a.playerId);
    expect((await a.emit('room:emote', { id: 'nice' })).ok).toBe(false); // too fast
    expect((await b.emit('room:emote', { id: '<script>' })).ok).toBe(false);
    expect((await b.emit('room:emote', { id: '__proto__' })).ok).toBe(false);
  });

  it('host only can start; needs 3 players', async () => {
    const two = await room(2, fast);
    expect(await two[0].emit('room:start')).toMatchObject({ ok: false, error: 'too-few' });
    const cs = await room(3, fast);
    expect(await cs[1].emit('room:start')).toMatchObject({ ok: false, error: 'not-host' });
    expect((await cs[0].emit('room:start')).ok).toBe(true);
    const late = new Client('Late');
    expect(await late.join(cs[0].code)).toMatchObject({ ok: false, error: 'in-progress' });
  });

  it('actions without a seat are refused', async () => {
    const c = new Client('Nobody');
    await c.ready();
    expect(await c.emit('game:play', { cardIds: ['AS'], seq: 0, actionId: 'a' })).toMatchObject({ ok: false });
  });
});

describe('five clients, private hands, full game', () => {
  it('everyone gets only their own hand; game plays to a verified winner', async () => {
    const cs = await room(5, fast);
    await cs[0].emit('room:start');
    await Promise.all(cs.map((c) => c.waitFor((s) => s.status === 'playing' && !!s.game)));
    // private hands + hidden info
    const allIds = new Map<string, string>();
    for (const c of cs) {
      expect(c.g.hand!.length).toBe(c.g.counts[c.playerId]);
      c.g.hand!.forEach((card) => allIds.set(card.id, c.playerId));
    }
    expect(allIds.size).toBe(52);
    for (const c of cs) {
      const raw = JSON.stringify(c.state);
      for (const [cardId, owner] of allIds) if (owner !== c.playerId) expect(raw.includes(`"${cardId}"`)).toBe(false);
    }
    const starter = cs.find((c) => c.g.hand!.some((h) => h.id === 'AS'))!;
    expect(starter.g.turn).toBe(starter.playerId);

    let rounds = 0;
    const byId = new Map(cs.map((c) => [c.playerId, c]));
    while (cs[0].state!.status !== 'finished' && rounds++ < 3000) {
      const g = cs[0].g;
      if (g.phase === 'turn') {
        const p = byId.get(g.turn!)!;
        const hand = p.g.hand as Card[];
        const match = hand.filter((c) => c.rank === g.rank);
        const pick = (match.length && rounds % 4 ? match : hand).slice(0, 1 + (rounds % 3)).map((c) => c.id);
        const r = await p.emit('game:play', { cardIds: pick, seq: g.seq, actionId: `a${rounds}` });
        expect(r.ok).toBe(true);
        await Promise.all(cs.map((c) => c.waitFor((s) => s.game!.seq > g.seq)));
      } else if (g.phase === 'challenge') {
        const accused = g.lastPlay!.playerId;
        const challenger = cs.find((c) => c.playerId === g.challenger)!;
        if (rounds % 9 === 0) {
          const self = byId.get(accused)!;
          expect(await self.emit('game:challenge', { seq: g.seq, actionId: `s${rounds}` })).toMatchObject({ ok: false, error: 'self-challenge' });
          const [r1, r2] = await Promise.all([
            challenger.emit('game:challenge', { seq: g.seq, actionId: `c${rounds}` }),
            cs.filter((c) => c.playerId !== accused && c.playerId !== g.challenger)[0].emit('game:challenge', { seq: g.seq, actionId: `d${rounds}` }),
          ]);
          expect([r1.ok, r2.ok].filter(Boolean).length).toBe(1); // only the player whose call it is wins
          await cs[0].waitFor((s) => s.game!.phase === 'reveal');
          const rv = cs[0].g.reveal!;
          expect(rv.cards.length).toBeGreaterThan(0);
        } else {
          if (rounds % 9 === 4) await cs[0].waitFor((s) => s.game!.seq > g.seq || s.game!.phase !== 'challenge', 3000); // their timer runs out
          else {
            // each player in line lets it go, one after another
            while (cs[0].g.phase === 'challenge') {
              const cur = cs.find((c) => c.playerId === cs[0].g.challenger)!;
              const sq = cs[0].g.seq;
              expect((await cur.emit('game:pass', { seq: sq, actionId: `p${rounds}-${sq}` })).ok).toBe(true);
              await Promise.all(cs.map((c) => c.waitFor((s) => s.game!.seq > sq)));
            }
          }
          await cs[0].waitFor((s) => s.game!.seq > g.seq || s.game!.phase !== 'challenge', 3000);
        }
      } else {
        await cs[0].waitFor((s) => s.game!.seq > g.seq, 3000);
      }
    }
    await Promise.all(cs.map((c) => c.waitFor((s) => s.status === 'finished')));
    const winner = cs[0].g.winner!;
    expect(winner).toBeTruthy();
    expect(cs[0].g.counts[winner]).toBe(0);
    // rematch returns everybody to the lobby with the same people
    await cs[1].emit('room:rematch');
    await cs[0].waitFor((s) => s.status === 'lobby');
    expect(cs[0].state!.players.length).toBe(5);
    expect((await cs[0].emit('room:start')).ok).toBe(true);
    await cs[4].waitFor((s) => s.status === 'playing');
  }, 60000);
});

describe('robustness', () => {
  it('replayed action id is ignored; stale seq rejected; invalid turn rejected', async () => {
    const cs = await room(3, fast);
    await cs[0].emit('room:start');
    await cs[2].waitFor((s) => s.status === 'playing');
    const byId = new Map(cs.map((c) => [c.playerId, c]));
    const t = byId.get(cs[0].g.turn!)!;
    const other = cs.find((c) => c !== t)!;
    expect(await other.emit('game:play', { cardIds: [other.g.hand![0].id], seq: other.g.seq, actionId: 'x1' })).toMatchObject({ ok: false, error: 'not-your-turn' });
    const seq = t.g.seq;
    const card = t.g.hand![0].id;
    expect((await t.emit('game:play', { cardIds: [card], seq, actionId: 'dup' })).ok).toBe(true);
    expect(await t.emit('game:play', { cardIds: [card], seq, actionId: 'dup' })).toMatchObject({ ok: true, duplicate: true });
    await t.waitFor((s) => s.game!.phase === 'challenge');
    expect(t.g.pile).toBe(1);
    expect(await other.emit('game:challenge', { seq, actionId: 'late' })).toMatchObject({ ok: false, error: 'stale' });
    expect(await other.emit('game:play', { cardIds: 'AS', seq: 1, actionId: 'junk' })).toMatchObject({ ok: false });
    expect(await other.emit('game:play', null as any)).toMatchObject({ ok: false });
  });

  it('refresh: reconnecting with the seat token restores the same hand', async () => {
    const cs = await room(3, fast);
    await cs[0].emit('room:start');
    await cs[1].waitFor((s) => s.status === 'playing');
    const hand = cs[1].g.hand!.map((c) => c.id);
    cs[1].s.close();
    await cs[0].waitFor((s) => s.players.find((p) => p.id === cs[1].playerId)!.connected === false);
    const back = new Client('P2');
    await back.ready();
    const bad = await back.emit('room:resume', { code: cs[0].code, playerId: cs[1].playerId, token: 'nope' });
    expect(bad.ok).toBe(false);
    const r = await back.emit('room:resume', { code: cs[0].code, playerId: cs[1].playerId, token: cs[1].token });
    expect(r.ok).toBe(true);
    await back.waitFor((s) => !!s.game);
    expect(back.g.hand!.map((c) => c.id)).toEqual(hand);
    await cs[0].waitFor((s) => s.players.find((p) => p.id === cs[1].playerId)!.connected === true);
  });

  it('a second tab taking over the seat kicks the first', async () => {
    const cs = await room(3, fast);
    await cs[0].emit('room:start');
    const second = new Client('P2');
    await second.ready();
    let replaced = false;
    cs[1].s.on('session:replaced', () => (replaced = true));
    expect((await second.emit('room:resume', { code: cs[0].code, playerId: cs[1].playerId, token: cs[1].token })).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    expect(replaced).toBe(true);
    expect(await cs[1].emit('game:pass', { seq: 0, actionId: 'zz' })).toMatchObject({ ok: false });
  });

  it('host disconnect in lobby moves host to the next connected player', async () => {
    const cs = await room(3, fast);
    cs[0].s.close();
    await cs[1].waitFor((s) => s.hostId === cs[1].playerId);
    expect((await cs[1].emit('room:config', { config: { maxCardsPerPlay: 2 } })).ok).toBe(true);
    expect(await cs[2].emit('room:config', { config: { maxCardsPerPlay: 3 } })).toMatchObject({ ok: false, error: 'not-host' });
  });

  it('player who never comes back is removed after the grace period; game goes on', async () => {
    const cs = await room(4, fast);
    await cs[0].emit('room:start');
    await cs[0].waitFor((s) => s.status === 'playing');
    cs[3].s.close();
    await cs[0].waitFor((s) => s.game!.order.length === 3, 5000);
    const total = Object.values(cs[0].g.counts).reduce((a, b) => a + b, 0) + cs[0].g.pile;
    expect(total).toBe(52);
    expect(cs[0].state!.players.find((p) => p.id === cs[3].playerId)!.out).toBe(true);
  });

  it('turn timer auto-plays when the player stalls', async () => {
    const cs = await room(3, { ...fast, turnTimerMs: 600 });
    await cs[0].emit('room:start');
    await cs[0].waitFor((s) => s.status === 'playing');
    const seq = cs[0].g.seq;
    await cs[0].waitFor((s) => s.game!.seq > seq && s.game!.phase === 'challenge', 3000);
    expect(cs[0].g.event?.type).toBe('timeout');
  });

  it('everyone leaving down to one player ends the game with a forfeit win', async () => {
    const cs = await room(3, fast);
    await cs[0].emit('room:start');
    await cs[2].waitFor((s) => s.status === 'playing');
    await cs[0].emit('room:leave');
    await cs[1].emit('room:leave');
    await cs[2].waitFor((s) => s.status === 'finished');
    expect(cs[2].g.winner).toBe(cs[2].playerId);
    expect(cs[2].g.endReason).toBe('forfeit');
  });

  it('config is sanitised', async () => {
    const cs = await room(3, { maxCardsPerPlay: 99, challengeWindowMs: -5, afterChallenge: 'bogus' });
    expect(cs[0].state!.config.maxCardsPerPlay).toBe(4);
    expect(cs[0].state!.config.challengeWindowMs).toBeGreaterThanOrEqual(300);
    expect(cs[0].state!.config.afterChallenge).toBe('nextSeat');
  });
});

describe('abuse limits', () => {
  it('caps connections per IP, room creation per IP, and rejects foreign browser origins', async () => {
    process.env.MAX_CONN_PER_IP = '3';
    process.env.MAX_ROOM_CREATES = '2';
    const s2 = await createGameServer({ port: 0, staticDir: '/nonexistent' });
    process.env.MAX_CONN_PER_IP = '1000';
    process.env.MAX_ROOM_CREATES = '1000';
    const open: Socket[] = [];
    const mk = () => { const x = ioc(`http://localhost:${s2.port}`, { transports: ['websocket'], forceNew: true, reconnection: false }); open.push(x); return x; };
    const a = mk(), b = mk(), c = mk();
    await Promise.all([a, b, c].map((x) => new Promise<void>((r) => x.on('connect', () => r()))));
    const d = mk();
    await new Promise<void>((r) => d.on('disconnect', () => r()));
    expect(d.connected).toBe(false);
    const create = (x: Socket) => new Promise<any>((r) => x.emit('room:create', { name: 'A' }, r));
    expect((await create(a)).ok).toBe(true);
    expect((await create(b)).ok).toBe(true);
    expect(await create(c)).toMatchObject({ ok: false, error: 'rate-limit' });
    const bad = ioc(`http://localhost:${s2.port}`, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { Origin: 'https://evil.example' } });
    open.push(bad);
    const err = await new Promise<string>((r) => { bad.on('connect', () => r('connected')); bad.on('connect_error', () => r('refused')); });
    expect(err).toBe('refused');
    open.forEach((x) => x.close());
    await s2.close();
  });
});
