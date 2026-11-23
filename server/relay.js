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
const { WebSocketServer } = require('ws');

const MAX_FRAME = 64 * 1024;
const MAX_PEERS = 12;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function makeCode(rooms) {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
}

function createRelayServer({ port = 8787, host } = {}) {
  const rooms = new Map(); // code -> { host, peers: Map<id, ws>, nextId }
  const wss = new WebSocketServer({ port, host, maxPayload: MAX_FRAME });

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

    if (role === 'host') {
      const room = { host: ws, peers: new Map(), nextId: 1, code: makeCode(rooms) };
      rooms.set(room.code, room);
      sendJson(ws, { t: 'room', code: room.code });
      ws.on('message', (buf) => {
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
      });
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
    ws.on('message', (buf) => {
      sendJson(room.host, { t: 'peer-msg', peer: id, data: buf.toString() });
    });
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

  return { wss, rooms, close: () => new Promise((r) => wss.close(() => r())) };
}

module.exports = { createRelayServer };

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  createRelayServer({ port });
  console.log(`Majlis Cards relay listening on :${port}`);
}
