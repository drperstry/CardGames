import { balootBot } from '../../games/baloot/bot';
import { balootEngine } from '../../games/baloot/engine';
import { HostSession } from '../hostSession';
import { createLoopbackPair } from '../loopback';
import { cleanText, parseClientMsg, type ClientMsg, type HostMsg } from '../protocol';
import { secureSeed, secureToken } from '../secrets';
import { cleanRelayUrl } from '../tableStore';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRelayServer } = require('../../../server/relay.js');

jest.mock('../../settings', () => ({ getSettings: () => ({}) }));

const settle = () => new Promise((r) => setImmediate(r));
const noTimers = { setTimeout: () => 0, clearTimeout: () => {} };

/** A raw peer: sends whatever we like, records what the host sends back. */
function rawPeer(session: HostSession<any, any, any, any>) {
  const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
  session.attach(hostEnd);
  const got: HostMsg[] = [];
  clientEnd.onMessage((m) => got.push(m));
  return { send: (m: unknown) => clientEnd.send(m as ClientMsg), got };
}

describe('protocol input hardening', () => {
  it('strips control and bidi-override characters from names and chat', () => {
    expect(cleanText('Ali‮nimda\u0000', 24)).toBe('Alinimda');
    expect(cleanText('⁦x⁩ ', 24)).toBe('x');
    expect(parseClientMsg({ t: 'hello', v: 1, name: '‮‮' })).toMatchObject({ name: 'Player' });
    expect(parseClientMsg({ t: 'chat', text: '\u0007' })).toBeNull();
    expect(parseClientMsg({ t: 'chat', text: 'x'.repeat(5000) })).toMatchObject({ text: 'x'.repeat(200) });
    expect(parseClientMsg({ t: 'chat', text: 'مرحبا' })).toEqual({ t: 'chat', text: 'مرحبا' });
  });

  it('rejects malformed fields instead of passing them on', () => {
    expect(parseClientMsg({ t: 'hello', v: 1, name: 'A', preferredSeat: 1.5 })).toMatchObject({ preferredSeat: undefined });
    expect(parseClientMsg({ t: 'hello', v: 1, name: 'A', token: 'x'.repeat(1000) })).toMatchObject({ token: undefined });
    expect(parseClientMsg({ t: 'action', seq: 1, action: 'play' })).toBeNull();
    expect(parseClientMsg({ t: 'action', seq: NaN, action: {} })).toBeNull();
    expect(parseClientMsg({ t: 'ping', at: Infinity })).toEqual({ t: 'ping', at: 0 });
    expect(parseClientMsg('{not json')).toBeNull();
  });

  it('secure tokens and seeds come from a CSPRNG and do not repeat', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => secureToken()));
    expect(tokens.size).toBe(500);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{36}$/);
    const seeds = new Set(Array.from({ length: 500 }, () => secureSeed()));
    expect(seeds.size).toBeGreaterThan(495);
  });
});

describe('relay URL setting', () => {
  it('keeps ws/wss URLs only', () => {
    expect(cleanRelayUrl(' wss://relay.example.com ')).toBe('wss://relay.example.com');
    expect(cleanRelayUrl('ws://192.168.1.5:8787')).toBe('ws://192.168.1.5:8787');
    const fallback = cleanRelayUrl('');
    for (const bad of ['http://x.com', 'javascript:alert(1)', 'wss://a b', 'wss://x.com/?room=EVIL']) expect(cleanRelayUrl(bad)).toBe(fallback);
    // Plain ws:// only on the local network (outside development builds).
    expect(cleanRelayUrl('ws://relay.example.com', false)).toBe(fallback);
    expect(cleanRelayUrl('ws://192.168.1.5:8787', false)).toBe('ws://192.168.1.5:8787');
    expect(cleanRelayUrl('ws://localhost:8787', false)).toBe('ws://localhost:8787');
    expect(cleanRelayUrl('ws://my-mac.local:8787', false)).toBe('ws://my-mac.local:8787');
    expect(cleanRelayUrl('ws://relay.example.com', true)).toBe('ws://relay.example.com');
  });
});

describe('HostSession hardening', () => {
  it('a second hello on the same connection does not take another seat (would show two hands)', async () => {
    const session = new HostSession(balootEngine, {}, 1, { seatCount: 4, bot: balootBot, scheduler: noTimers });
    const p = rawPeer(session);
    p.send({ t: 'hello', v: 1, name: 'A' });
    p.send({ t: 'hello', v: 1, name: 'A' });
    p.send({ t: 'hello', v: 1, name: 'A', preferredSeat: 2 });
    await settle();
    expect(session.seatInfo().filter((s) => s.kind === 'human')).toHaveLength(1);
    expect(new Set(p.got.flatMap((m) => (m.t === 'welcome' ? [m.seat] : [])))).toEqual(new Set([0]));
  });

  it('survives garbage and non-integer seats', async () => {
    const session = new HostSession(balootEngine, {}, 1, { seatCount: 4, bot: balootBot, scheduler: noTimers });
    const p = rawPeer(session);
    p.send({ t: 'hello', v: 1, name: 'A', preferredSeat: 0.5 });
    p.send({ t: 'sit', seat: 99 });
    p.send({ t: 'action', seq: 1, action: { type: 'play', card: { evil: true } } });
    p.send({ t: 'action', seq: 2, action: { type: '__proto__' } });
    p.send(null);
    p.send(42);
    await settle();
    expect(session.seatInfo()[0].kind).toBe('human');
    expect(p.got.some((m) => m.t === 'error' && m.code === 'bad-message')).toBe(true);
  });

  it('throttles chat floods per connection', async () => {
    let now = 0;
    const session = new HostSession(balootEngine, {}, 1, { seatCount: 4, bot: balootBot, scheduler: { ...noTimers, now: () => now } });
    const a = rawPeer(session);
    const b = rawPeer(session);
    a.send({ t: 'hello', v: 1, name: 'A' });
    b.send({ t: 'hello', v: 1, name: 'B' });
    for (let i = 0; i < 50; i++) a.send({ t: 'chat', text: `spam ${i}` });
    await settle();
    expect(b.got.filter((m) => m.t === 'chat')).toHaveLength(5);
    now += 2000;
    a.send({ t: 'chat', text: 'later' });
    await settle();
    expect(b.got.filter((m) => m.t === 'chat')).toHaveLength(6);
  });
});

describe('relay hardening', () => {
  const port = 19787 + Math.floor(Math.random() * 1000);
  const url = `ws://127.0.0.1:${port}`;
  let relay: any;
  beforeAll(() => {
    relay = createRelayServer({ port, host: '127.0.0.1', maxConnPerIp: 6, connPerMinPerIp: 1000 });
  });
  afterAll(async () => {
    await relay.close();
  });
  const open = (q: string) => new WebSocket(`${url}/${q}`);
  const closed = (ws: WebSocket) => new Promise<number>((r) => (ws.onclose = (e) => r(e.code)));
  const roomOf = (ws: WebSocket) => new Promise<{ code: string; token: string }>((r) => (ws.onmessage = (e) => r(JSON.parse(String(e.data)))));

  it('an oversized frame closes only that socket; the relay keeps serving', async () => {
    const host = open('?role=host');
    const { code } = await roomOf(host);
    const c = open(`?room=${code}`);
    await new Promise((r) => (c.onopen = r));
    c.send('x'.repeat(100 * 1024)); // over the player limit (8 KB)
    expect(await closed(c)).toBe(1009);
    const c1 = open(`?room=${code}`);
    await new Promise((r) => (c1.onopen = r));
    c1.send('x'.repeat(300 * 1024)); // over the frame limit for anyone (256 KB)
    expect(await closed(c1)).toBe(1009);
    const c2 = open(`?room=${code}`);
    await new Promise((r) => (c2.onopen = r));
    expect(relay.rooms.has(code)).toBe(true);
    c2.close();
    host.close();
  });

  it('a resume token of another length or encoding is refused without crashing', async () => {
    const host = open('?role=host');
    const { code, token } = await roomOf(host);
    for (const bad of ['é'.repeat(token.length), 'x', '']) {
      const ws = open(`?role=host&room=${code}&token=${encodeURIComponent(bad)}`);
      expect(await closed(ws)).toBe(4004);
    }
    expect(relay.rooms.has(code)).toBe(true);
    host.close();
  });

  it('limits sockets per address (room floods, code guessing)', async () => {
    await new Promise((r) => setTimeout(r, 50));
    const socks = Array.from({ length: 6 }, () => open('?room=ZZZZZ'));
    await Promise.all(socks.map(closed)); // unknown room: closed, but they counted while open
    const held = Array.from({ length: 6 }, () => open('?role=host'));
    await Promise.all(held.map(roomOf));
    const extra = open('?role=host');
    expect(await closed(extra)).toBe(4029);
    held.forEach((s) => s.close());
    await Promise.all(held.map(closed));
    await new Promise((r) => setTimeout(r, 50));
    const again = open('?role=host');
    await roomOf(again);
    again.close();
  });

  it('a host can send a big state frame (long match history) to a player', async () => {
    const host = open('?role=host');
    const { code } = await roomOf(host);
    const c = open(`?room=${code}`);
    const got = new Promise<string>((r) => (c.onmessage = (e) => r(String(e.data))));
    await new Promise((r) => (c.onopen = r));
    await new Promise((r) => setTimeout(r, 30));
    host.send(JSON.stringify({ t: 'to-peer', peer: 1, data: 'z'.repeat(150 * 1024) }));
    expect((await got).length).toBe(150 * 1024);
    c.close();
    host.close();
  });

  it('caps the bytes buffered for a host that is away', async () => {
    const r2 = createRelayServer({ port: port + 1, host: '127.0.0.1', hostGraceMs: 5000 });
    try {
      const h = new WebSocket(`ws://127.0.0.1:${port + 1}/?role=host`);
      const { code } = await roomOf(h);
      const c = new WebSocket(`ws://127.0.0.1:${port + 1}/?room=${code}`);
      await new Promise((r) => (c.onopen = r));
      h.close();
      await new Promise((r) => setTimeout(r, 50));
      for (let i = 0; i < 60; i++) c.send('y'.repeat(7 * 1024));
      await new Promise((r) => setTimeout(r, 100));
      const room = r2.rooms.get(code);
      expect(room.bufferBytes).toBeLessThanOrEqual(256 * 1024);
      expect(room.buffer.reduce((n: number, m: { data: string }) => n + Buffer.byteLength(m.data), 0)).toBe(room.bufferBytes);
      c.close();
    } finally {
      await r2.close();
    }
  });
});
