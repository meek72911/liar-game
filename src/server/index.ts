import express from 'express';
import compression from 'compression';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server, Socket } from 'socket.io';
import { Room, RoomManager, Reply } from './room';
import type { Rng } from '../shared/engine';

export interface ServerHandle {
  httpServer: http.Server;
  io: Server;
  rooms: RoomManager;
  port: number;
  close: () => Promise<void>;
}

interface Bucket { tokens: number; at: number }

export function createGameServer(opts: { port?: number; rng?: Rng; staticDir?: string } = {}): Promise<ServerHandle> {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: 10_000,
    pingInterval: 8000,
    pingTimeout: 8000,
    cors: { origin: ['https://localhost', 'capacitor://localhost'] },
    // Only accept browser connections that come from this site (or non-browser clients with no Origin, e.g. tests).
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      if (!origin) return cb(null, true);
      // The Android app (Capacitor) loads from this fixed local origin.
      if (origin === 'https://localhost' || origin === 'capacitor://localhost') return cb(null, true);
      const allowed = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      if (allowed.length) return cb(null, allowed.includes(origin));
      try { cb(null, new URL(origin).host === req.headers.host); } catch { cb(null, false); }
    },
  });
  const rooms = new RoomManager(io, opts.rng);

  const ipOf = (headers: Record<string, any>, addr: string) =>
    process.env.TRUST_PROXY ? String(headers['x-forwarded-for'] ?? addr).split(',')[0].trim() : addr;
  const conns = new Map<string, number>();
  const creates = new Map<string, number[]>();
  const MAX_CONN_PER_IP = Number(process.env.MAX_CONN_PER_IP ?? 10);
  const MAX_CREATES = Number(process.env.MAX_ROOM_CREATES ?? 5);

  app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: rooms.rooms.size }));

  const here = path.dirname(fileURLToPath(import.meta.url));
  const staticDir = opts.staticDir ?? [path.resolve(here, '../dist'), path.resolve(here, '../../dist')].find((d) => fs.existsSync(path.join(d, 'index.html'))) ?? path.resolve(here, '../dist');
  if (fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use('/assets', express.static(path.join(staticDir, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(staticDir, { maxAge: '5m', index: false }));
    app.get('*', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(staticDir, 'index.html')); });
  }

  io.on('connection', (socket: Socket) => {
    const ip = ipOf(socket.handshake.headers, socket.handshake.address);
    const n = (conns.get(ip) ?? 0) + 1;
    if (n > MAX_CONN_PER_IP) { socket.disconnect(true); return; }
    conns.set(ip, n);
    socket.on('disconnect', () => { const c = (conns.get(ip) ?? 1) - 1; if (c <= 0) conns.delete(ip); else conns.set(ip, c); });
    let bucket: Bucket = { tokens: 20, at: Date.now() };
    const allow = () => {
      const now = Date.now();
      bucket.tokens = Math.min(20, bucket.tokens + ((now - bucket.at) / 1000) * 10);
      bucket.at = now;
      if (bucket.tokens < 1) return false;
      bucket.tokens -= 1;
      return true;
    };
    const seat = () => {
      const code = socket.data.code as string | undefined;
      const pid = socket.data.playerId as string | undefined;
      const room = code ? rooms.get(code) : undefined;
      return room && pid ? { room, pid } : null;
    };
    const handle = (event: string, fn: (payload: any) => Reply) => {
      socket.on(event, (payload: unknown, ack?: (r: Reply) => void) => {
        let reply: Reply;
        try {
          if (!allow()) reply = { ok: false, error: 'rate-limit', message: 'Slow down a little.' };
          else reply = fn((payload && typeof payload === 'object' ? payload : {}) as any);
        } catch (e) {
          console.error('handler error', event, e);
          reply = { ok: false, error: 'server', message: 'Something went wrong.' };
        }
        if (typeof ack === 'function') ack(reply);
      });
    };
    const bind = (room: Room, playerId: string) => {
      socket.data.code = room.code;
      socket.data.playerId = playerId;
      socket.join(room.code);
    };

    handle('room:create', (p) => {
      const now = Date.now();
      const recent = (creates.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
      if (recent.length >= MAX_CREATES) return { ok: false, error: 'rate-limit', message: 'Too many rooms created. Try again in a few minutes.' };
      recent.push(now); creates.set(ip, recent);
      const room = rooms.create(p.config);
      if (!room) return { ok: false, error: 'busy', message: 'The server is full. Try again in a moment.' };
      const r = room.join(p.name, socket.id);
      if (!r.ok) {
        room.destroy();
        rooms.rooms.delete(room.code);
        return r;
      }
      bind(room, r.playerId as string);
      room.broadcast();
      return { ...r, code: room.code };
    });

    handle('room:join', (p) => {
      const room = rooms.get(p.code);
      if (!room) return { ok: false, error: 'no-room', message: 'No room with that code.' };
      const r = room.join(p.name, socket.id);
      if (!r.ok) return r;
      bind(room, r.playerId as string);
      room.broadcast();
      return { ...r, code: room.code };
    });

    handle('room:resume', (p) => {
      const room = rooms.get(p.code);
      if (!room) return { ok: false, error: 'no-room', message: 'That room no longer exists.' };
      const { reply, replaced } = room.resume(p.playerId, p.token, socket.id);
      if (!reply.ok) return reply;
      if (replaced) {
        const old = io.sockets.sockets.get(replaced);
        if (old) {
          old.data.playerId = undefined;
          old.emit('session:replaced');
        }
      }
      bind(room, reply.playerId as string);
      room.broadcast();
      return { ...reply, code: room.code };
    });

    const needSeat = (fn: (s: { room: Room; pid: string }, p: any) => Reply) => (p: any): Reply => {
      const s = seat();
      if (!s) return { ok: false, error: 'no-seat', message: 'Join a room first.' };
      return fn(s, p);
    };
    handle('room:start', needSeat(({ room, pid }) => room.start(pid)));
    handle('room:config', needSeat(({ room, pid }, p) => room.setConfig(pid, p.config ?? {})));
    handle('room:emote', needSeat(({ room, pid }, p) => room.emote(pid, p.id)));
    handle('room:rematch', needSeat(({ room, pid }) => room.rematch(pid)));
    handle('room:leave', needSeat(({ room, pid }) => {
      const r = room.leave(pid);
      socket.leave(room.code);
      socket.data.code = undefined;
      socket.data.playerId = undefined;
      if (room.players.length === 0) {
        room.destroy();
        rooms.rooms.delete(room.code);
      }
      return r;
    }));
    handle('game:play', needSeat(({ room, pid }, p) => room.act(pid, 'play', p)));
    handle('game:challenge', needSeat(({ room, pid }, p) => room.act(pid, 'challenge', p)));
    handle('game:pass', needSeat(({ room, pid }, p) => room.act(pid, 'pass', p)));
    handle('sync', needSeat(({ room, pid }) => {
      io.to(socket.id).emit('room:state', room.viewFor(pid));
      return { ok: true };
    }));

    socket.on('disconnect', () => {
      const s = seat();
      if (s) s.room.disconnect(s.pid, socket.id);
    });
  });

  return new Promise((resolve) => {
    httpServer.listen(opts.port ?? 0, () => {
      const addr = httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        httpServer, io, rooms, port,
        close: () =>
          new Promise<void>((r) => {
            rooms.close();
            io.close(() => r());
          }),
      });
    });
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  createGameServer({ port }).then((h) => console.log(`LIAR server listening on http://localhost:${h.port}`));
}
