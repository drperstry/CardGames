/**
 * Regression tests for the 2026-12-02 code review (docs/SECURITY.md § Code review fixes).
 */
import { balootBot } from '../../games/baloot/bot';
import { balootEngine } from '../../games/baloot/engine';
import { GAME_DEFS } from '../../games/registry';
import { createRng, mixSeed, shuffle } from '../../engine/rng';
import { buildDeck } from '../../engine/cards';
import { HostSession, type Scheduler } from '../hostSession';
import { createLoopbackPair } from '../loopback';
import type { ClientMsg, HostMsg } from '../protocol';
import { joinOnRelay } from '../relayTransport';
import { secureGameSeed } from '../secrets';
import { TableClient } from '../tableClient';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRelayServer } = require('../../../server/relay.js');

const testSettings: Record<string, unknown> = { relayUrl: 'ws://127.0.0.1:1', turnSeconds: 0, botSpeed: 'fast', botLevel: 'normal' };
jest.mock('../../settings', () => ({
  getSettings: () => testSettings,
  updateSettings: (p: object) => Object.assign(testSettings, p),
  DEFAULT_RELAY_URL: 'ws://127.0.0.1:1',
  BOT_SPEED_FACTOR: { fast: 0.5, normal: 1, slow: 1.7 },
}));

const settle = () => new Promise((r) => setImmediate(r));
async function waitFor(pred: () => boolean, ms = 2000) {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

function manualScheduler() {
  const q: { fn: () => void; id: number }[] = [];
  let n = 0;
  const s: Scheduler & { pending(): number; runAll(): number } = {
    setTimeout(fn) {
      q.push({ fn, id: ++n });
      return n;
    },
    clearTimeout(h) {
      const i = q.findIndex((t) => t.id === h);
      if (i >= 0) q.splice(i, 1);
    },
    pending: () => q.length,
    runAll() {
      let ran = 0;
      while (q.length && ran < 10000) {
        q.shift()!.fn();
        ran++;
      }
      return ran;
    },
  };
  return s;
}

function rawPeer(session: HostSession<any, any, any, any>) {
  const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
  session.attach(hostEnd);
  const got: HostMsg[] = [];
  clientEnd.onMessage((m) => got.push(m));
  return { send: (m: unknown) => clientEnd.send(m as ClientMsg), got, end: clientEnd };
}

describe('HostSession lifecycle', () => {
  it('a disposed table stays quiet: closing its seats does not restart the bots', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(balootEngine, {}, 7, { seatCount: 4, bot: balootBot, scheduler });
    const a = rawPeer(session);
    a.send({ t: 'hello', v: 1, name: 'A' });
    await settle();
    session.start();
    await settle();
    const before = session.getState();
    // dispose() closes A's connection; before the fix that made seat A bot-controlled and re-armed the bots.
    session.dispose();
    await settle();
    expect(scheduler.pending()).toBe(0);
    expect(scheduler.runAll()).toBe(0);
    expect(session.getState()).toBe(before);
  });

  it('no moves in the waiting room: actions before Start are rejected', async () => {
    const session = new HostSession(balootEngine, {}, 7, { seatCount: 4, bot: balootBot, scheduler: manualScheduler() });
    const a = rawPeer(session);
    a.send({ t: 'hello', v: 1, name: 'A' });
    await settle();
    const legal = balootEngine.legalActions(session.getState(), 0);
    expect(legal.length).toBeGreaterThan(0); // seat 0 is "on turn" in the initial state
    const before = session.getState();
    a.send({ t: 'action', seq: 1, action: legal[0] });
    await settle();
    expect(session.getState()).toBe(before);
    expect(a.got.some((m) => m.t === 'rejected' && m.seq === 1)).toBe(true);
  });
});

describe('secret 128-bit seeds', () => {
  it('string seeds deal deterministically, differently per seed, and keep numeric seeds unchanged', () => {
    const deal = (seed: string | number) => shuffle(buildDeck(), createRng(seed));
    const s1 = secureGameSeed();
    expect(s1).toMatch(/^[0-9a-f]{32}$/);
    expect(deal(s1)).toEqual(deal(s1));
    expect(deal(s1)).not.toEqual(deal(secureGameSeed()));
    expect(deal(mixSeed(s1, 1))).not.toEqual(deal(mixSeed(s1, 2)));
    // Numeric seeds: the old derivation exactly.
    expect(mixSeed(5, Math.imul(1, 0x9e3779b1))).toBe((5 ^ Math.imul(1, 0x9e3779b1)) >>> 0);
  });

  it('string-seeded RNG is roughly uniform', () => {
    const rng = createRng(secureGameSeed());
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) buckets[Math.floor(rng() * 10)]++;
    for (const b of buckets) expect(Math.abs(b - 2000)).toBeLessThan(250);
  });

  it('every game plays a full bot match from a secret seed', () => {
    for (const def of Object.values(GAME_DEFS)) {
      let s = def.engine.init({}, secureGameSeed());
      expect(typeof s.seed).toBe('string');
      for (let i = 0; i < 20000 && !def.engine.isOver(s); i++) {
        const seat = def.engine.pendingSeats(s)[0];
        if (seat === undefined) break;
        s = def.engine.apply(s, seat, def.bot(s, seat));
      }
      expect(def.engine.isOver(s)).toBe(true);
      // The seed never reaches a player's view.
      expect(JSON.stringify(def.engine.view(s, 0))).not.toContain(s.seed);
    }
  });
});

describe('relay', () => {
  const port = 20787 + Math.floor(Math.random() * 1000);
  const url = `ws://127.0.0.1:${port}`;
  let relay: any;
  beforeAll(() => {
    relay = createRelayServer({ port, host: '127.0.0.1', hostGraceMs: 2000 });
    testSettings.relayUrl = url;
  });
  afterAll(async () => {
    await relay.close();
  });

  it('a wrong room code is reported at once (no 40 s of retries)', async () => {
    const client = new TableClient(() => joinOnRelay(url, 'ZZZZZ'), 'P', { token: 'old-token' });
    await waitFor(() => client.snapshot.status !== 'connecting' && client.snapshot.status !== 'reconnecting', 1500);
    expect(client.snapshot.status).toBe('error');
    expect(client.snapshot.errorCode).toBe('not-found');
    client.leave();
  });

  it('counts buffered Arabic text in bytes while the host is away', async () => {
    const h = new WebSocket(`${url}/?role=host`);
    const { code } = await new Promise<{ code: string }>((r) => (h.onmessage = (e) => r(JSON.parse(String(e.data)))));
    const c = new WebSocket(`${url}/?room=${code}`);
    await new Promise((r) => (c.onopen = r));
    h.close();
    await new Promise((r) => setTimeout(r, 50));
    const arabic = 'مرحبا'.repeat(700); // 3500 characters, 7000 bytes
    for (let i = 0; i < 50; i++) c.send(arabic);
    await new Promise((r) => setTimeout(r, 150));
    const room = relay.rooms.get(code);
    expect(room.bufferBytes).toBe(room.buffer.reduce((n: number, m: { data: string }) => n + Buffer.byteLength(m.data), 0));
    expect(room.bufferBytes).toBeLessThanOrEqual(256 * 1024);
    c.close();
  });

  it('starting another table while a hosted room waits for its code keeps the new table', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const store = require('../tableStore') as typeof import('../tableStore');
    const hosting = store.hostOnlineTable('baloot', 'Host'); // code still pending
    store.startBotTable('baloot', 'Me'); // the player changes their mind
    await expect(hosting).resolves.toBeNull();
    await settle();
    expect(store.hasActiveTable()).toBe(true);
    store.leaveTable();
  });
});
