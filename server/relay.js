/* eslint-disable */
/**
 * Majlis Cards internet relay.
 *
 * The relay never runs game logic: the host device stays authoritative. It only
 * pairs a host with up to N clients by a short room code and forwards frames.
 *
 *   host   → ws://relay/?role=host            ← {t:'room', code}
 *   client → ws://relay/?room=CODE            (host receives {t:'peer-open', peer})
 *   client frames → host as {t:'peer-msg', peer, data}
 *   host {t:'to-peer', peer, data} → client receives `data` verbatim
 *   client close → host gets {t:'peer-close', peer}; host close → room closed
 */
const http = require('http');
const { WebSocketServer } = require('ws');

const MAX_FRAME = 64 * 1024;
const MAX_PEERS = 12;
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 5000);
/** Token bucket per socket: sustained msgs/sec and burst. Card games are slow; this is generous. */
const RATE_PER_SEC = 20;
const RATE_BURST = 60;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function makeCode(rooms) {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
}

function rateLimiter(perSec, burst) {
  let tokens = burst;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSec);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

function createRelayServer({ port = 8787, host } = {}) {
  const rooms = new Map(); // code -> { host, peers: Map<id, ws>, nextId }
  // Plain HTTP for health checks (load balancers, Fly/Render/Railway); WebSocket upgrades on any path.
  const server = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: wss.clients.size }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const wss = new WebSocketServer({ server, maxPayload: MAX_FRAME });
  server.listen(port, host);

  const sendJson = (ws, obj) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(obj));
  };

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://relay');
    const role = url.searchParams.get('role');
    const code = (url.searchParams.get('room') || '').toUpperCase();

    // Keep NAT mappings alive.
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));
    // The host relays for every peer in its room, so it gets a proportionally larger budget.
    const scale = role === 'host' ? MAX_PEERS : 1;
    const allow = rateLimiter(RATE_PER_SEC * scale, RATE_BURST * scale);
    const guard = (fn) => (buf) => {
      if (!allow()) return ws.close(4008, 'rate limited');
      fn(buf);
    };

    if (role === 'host') {
      if (rooms.size >= MAX_ROOMS) {
        ws.close(4003, 'server busy');
        return;
      }
      const room = { host: ws, peers: new Map(), nextId: 1, code: makeCode(rooms) };
      rooms.set(room.code, room);
      sendJson(ws, { t: 'room', code: room.code });
      ws.on('message', guard((buf) => {
        let m;
        try {
          m = JSON.parse(buf.toString());
        } catch {
          return;
        }
        if (m && m.t === 'to-peer') {
          const peer = room.peers.get(m.peer);
          if (peer && peer.readyState === 1) peer.send(typeof m.data === 'string' ? m.data : JSON.stringify(m.data));
        } else if (m && m.t === 'kick') {
          room.peers.get(m.peer)?.close(4000, 'kicked');
        }
      }));
      ws.on('close', () => {
        rooms.delete(room.code);
        room.peers.forEach((p) => p.close(4001, 'host left'));
      });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      ws.close(4004, 'room not found');
      return;
    }
    if (room.peers.size >= MAX_PEERS) {
      ws.close(4005, 'room full');
      return;
    }
    const id = room.nextId++;
    room.peers.set(id, ws);
    sendJson(room.host, { t: 'peer-open', peer: id });
    ws.on('message', guard((buf) => {
      sendJson(room.host, { t: 'peer-msg', peer: id, data: buf.toString() });
    }));
    ws.on('close', () => {
      room.peers.delete(id);
      sendJson(room.host, { t: 'peer-close', peer: id });
    });
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 20000);
  wss.on('close', () => clearInterval(heartbeat));

  const close = () =>
    new Promise((r) => {
      clearInterval(heartbeat);
      wss.clients.forEach((c) => c.terminate());
      wss.close(() => server.close(() => r()));
    });
  return { wss, server, rooms, close };
}

module.exports = { createRelayServer };

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  const relay = createRelayServer({ port, host: process.env.HOST || '0.0.0.0' });
  console.log(`Majlis Cards relay listening on :${port}`);
  const shutdown = () => relay.close().then(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
