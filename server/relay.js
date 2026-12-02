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
 *   client close → host gets {t:'peer-close', peer}
 *
 * Host link recovery: the `room` message also carries a secret `token`. If the
 * host's socket drops without first sending {t:'close-room'}, the room stays open
 * for `hostGraceMs`: clients stay connected and get {t:'link', host:'away'}, and
 * their frames are buffered. The host resumes with ?role=host&room=CODE&token=T,
 * gets {t:'room', code, token, resumed:true, peers:[ids]} followed by the
 * buffered frames, and clients get {t:'link', host:'back'}. When the grace
 * period runs out the room closes (clients: 4001 'host left').
 */
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

/** Largest frame from a host (full table state with the match history: ~11 KB in a long Baloot match). */
const MAX_FRAME = 256 * 1024;
/** Players only send small messages (actions, chat); anything bigger closes their socket. */
const MAX_CLIENT_FRAME = 8 * 1024;
const MAX_PEERS = 12;
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 5000);
/** Token bucket per socket: sustained msgs/sec and burst. Card games are slow; this is generous. */
const RATE_PER_SEC = 20;
const RATE_BURST = 60;
/** How long a room waits for its host to come back after an unexpected drop. */
const HOST_GRACE_MS = Number(process.env.HOST_GRACE_MS || 90000);
/** Client frames kept per room while the host is away (older ones are dropped). */
const MAX_BUFFERED = 200;
/** ...and at most this many bytes of them, so a quiet room can't pin megabytes of memory. */
const MAX_BUFFERED_BYTES = 256 * 1024;
/** Per client address: open sockets at once, and new sockets per minute (stops room-code guessing and room floods). */
const MAX_CONN_PER_IP = Number(process.env.MAX_CONN_PER_IP || 32);
const CONN_PER_MIN_PER_IP = Number(process.env.CONN_PER_MIN_PER_IP || 60);
/** Behind a proxy (Fly.io, a load balancer) the client address comes from this header; off by default (spoofable). */
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function makeCode(rooms) {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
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

/** Constant-time comparison of two strings of any content (never throws on length/encoding mismatch). */
function sameSecret(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function clientAddress(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers['fly-client-ip'] || String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    if (fwd) return String(fwd);
  }
  return req.socket.remoteAddress || 'unknown';
}

function createRelayServer({
  port = 8787,
  host,
  hostGraceMs = HOST_GRACE_MS,
  maxConnPerIp = MAX_CONN_PER_IP,
  connPerMinPerIp = CONN_PER_MIN_PER_IP,
  trustProxy = TRUST_PROXY,
} = {}) {
  /** address -> { open, recent: timestamps of the last minute's connections } */
  const perIp = new Map();
  // code -> { host: ws | null, token, peers: Map<id, ws>, nextId, buffer: frames while host away, awayTimer }
  const rooms = new Map();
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
  const wss = new WebSocketServer({ server, maxPayload: MAX_FRAME, perMessageDeflate: false });
  // Socket-level errors (bad handshakes, resets) must never take the process down.
  server.on('clientError', (_err, socket) => socket.destroy());
  wss.on('error', () => {});
  server.listen(port, host);

  const sendJson = (ws, obj) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(obj));
  };

  wss.on('connection', (ws, req) => {
    // A protocol error (oversized frame, invalid UTF-8, …) closes that socket only.
    ws.on('error', () => ws.terminate());
    const ip = clientAddress(req, trustProxy);
    const now = Date.now();
    const seen = perIp.get(ip) || { open: 0, recent: [] };
    seen.recent = seen.recent.filter((t) => now - t < 60000);
    if (seen.open >= maxConnPerIp || seen.recent.length >= connPerMinPerIp) {
      ws.close(4029, 'too many connections');
      return;
    }
    seen.open++;
    seen.recent.push(now);
    perIp.set(ip, seen);
    ws.on('close', () => {
      seen.open--;
      if (seen.open <= 0 && !seen.recent.some((t) => Date.now() - t < 60000)) perIp.delete(ip);
    });

    let url;
    try {
      url = new URL(req.url || '/', 'http://relay');
    } catch {
      ws.close(4004, 'bad request');
      return;
    }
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

    const closeRoom = (room) => {
      if (rooms.get(room.code) !== room) return;
      rooms.delete(room.code);
      if (room.awayTimer) clearTimeout(room.awayTimer);
      room.peers.forEach((p) => p.close(4001, 'host left'));
    };
    const toPeers = (room, obj) => room.peers.forEach((p) => sendJson(p, obj));
    /** Frames for the host go straight through, or wait in the buffer while it is away. */
    const toHost = (room, obj) => {
      if (room.host) return sendJson(room.host, obj);
      room.buffer.push(obj);
      room.bufferBytes += obj.data ? Buffer.byteLength(obj.data) : 0; // bytes, not UTF-16 units (Arabic text is 2 bytes a character)
      while (room.buffer.length > MAX_BUFFERED || room.bufferBytes > MAX_BUFFERED_BYTES) {
        const old = room.buffer.shift();
        room.bufferBytes -= old && old.data ? Buffer.byteLength(old.data) : 0;
      }
    };

    if (role === 'host') {
      let room;
      if (code) {
        // Resume: the host's link dropped and it is coming back with its secret.
        room = rooms.get(code);
        const token = url.searchParams.get('token') || '';
        if (!room || !room.token || !sameSecret(token, room.token)) {
          ws.close(4004, 'room not found');
          return;
        }
        if (room.host) room.host.terminate(); // half-open old link
        room.host = ws;
        if (room.awayTimer) clearTimeout(room.awayTimer);
        room.awayTimer = null;
        sendJson(ws, { t: 'room', code: room.code, token: room.token, resumed: true, peers: [...room.peers.keys()] });
        room.bufferBytes = 0;
        room.buffer.splice(0).forEach((m) => {
          // Drop frames from clients that left while the host was away.
          if (m.t !== 'peer-msg' || room.peers.has(m.peer)) sendJson(ws, m);
        });
        toPeers(room, { t: 'link', host: 'back' });
      } else {
        if (rooms.size >= MAX_ROOMS) {
          ws.close(4003, 'server busy');
          return;
        }
        room = { host: ws, peers: new Map(), nextId: 1, code: makeCode(rooms), token: crypto.randomBytes(18).toString('base64url'), buffer: [], bufferBytes: 0, awayTimer: null };
        rooms.set(room.code, room);
        sendJson(ws, { t: 'room', code: room.code, token: room.token });
      }
      let leaving = false;
      ws.on('message', guard((buf) => {
        let m;
        try {
          m = JSON.parse(buf.toString());
        } catch {
          return;
        }
        if (!m || typeof m !== 'object') return;
        if (m.t === 'to-peer') {
          const peer = room.peers.get(m.peer);
          if (peer && peer.readyState === 1) peer.send(typeof m.data === 'string' ? m.data : JSON.stringify(m.data));
        } else if (m.t === 'kick') {
          room.peers.get(m.peer)?.close(4000, 'kicked');
        } else if (m.t === 'close-room') {
          leaving = true;
          closeRoom(room);
        }
      }));
      ws.on('close', () => {
        if (room.host !== ws) return; // replaced by a resumed link
        if (leaving || !hostGraceMs) return closeRoom(room);
        // Unexpected drop: hold the room for the host to come back.
        room.host = null;
        toPeers(room, { t: 'link', host: 'away' });
        room.awayTimer = setTimeout(() => closeRoom(room), hostGraceMs);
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
    // While the host is away a new peer is announced in the resume message's peer list.
    if (room.host) sendJson(room.host, { t: 'peer-open', peer: id });
    else sendJson(ws, { t: 'link', host: 'away' });
    ws.on('message', guard((buf) => {
      if (buf.length > MAX_CLIENT_FRAME) return ws.close(1009, 'message too big');
      toHost(room, { t: 'peer-msg', peer: id, data: buf.toString() });
    }));
    ws.on('close', () => {
      room.peers.delete(id);
      if (room.host) sendJson(room.host, { t: 'peer-close', peer: id });
    });
  });

  const heartbeat = setInterval(() => {
    // Forget addresses with nothing open and no connection in the last minute.
    const now = Date.now();
    perIp.forEach((v, k) => {
      v.recent = v.recent.filter((t) => now - t < 60000);
      if (v.open <= 0 && !v.recent.length) perIp.delete(k);
    });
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
      rooms.forEach((r) => r.awayTimer && clearTimeout(r.awayTimer));
      wss.clients.forEach((c) => c.terminate());
      wss.close(() => server.close(() => r()));
    });
  return { wss, server, rooms, perIp, close };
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
