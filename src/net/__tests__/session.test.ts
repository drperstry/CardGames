import { balootBot } from '../../games/baloot/bot';
import { balootEngine, strictPlays, type BalootAction, type BalootView } from '../../games/baloot/engine';
import { basraBot } from '../../games/basra/bot';
import { basraEngine, type BasraView } from '../../games/basra/engine';
import { getGameDef, hasTeams, seatsFor } from '../../games/registry';
import { heartsBot } from '../../games/hearts/bot';
import { shayebBot } from '../../games/shayeb/bot';
import { shayebEngine } from '../../games/shayeb/engine';
import { heartsEngine } from '../../games/hearts/engine';
import { HostSession, type Scheduler } from '../hostSession';
import { createLoopbackPair } from '../loopback';
import type { ClientMsg, HostMsg } from '../protocol';
import { hostOnRelay, joinOnRelay } from '../relayTransport';
import { TableClient } from '../tableClient';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRelayServer } = require('../../../server/relay.js');

// The registry reads house rules from settings (device storage); not needed here.
jest.mock('../../settings', () => ({ getSettings: () => ({}) }));

const settle = () => new Promise((r) => setImmediate(r));

function manualScheduler() {
  const q: { fn: () => void; id: number }[] = [];
  let n = 0;
  const s: Scheduler & { runAll(): number; runNext(): boolean } = {
    setTimeout(fn) {
      q.push({ fn, id: ++n });
      return n;
    },
    clearTimeout(h) {
      const i = q.findIndex((t) => t.id === h);
      if (i >= 0) q.splice(i, 1);
    },
    runNext() {
      const t = q.shift();
      t?.fn();
      return !!t;
    },
    runAll() {
      let ran = 0;
      while (q.length) {
        q.shift()!.fn();
        ran++;
      }
      return ran;
    },
  };
  return s;
}

function makeSession(seed = 5) {
  const scheduler = manualScheduler();
  const session = new HostSession(balootEngine, { targetScore: 152 }, seed, { seatCount: 4, bot: balootBot, scheduler });
  return { session, scheduler };
}

function connect(session: HostSession<any, any, any, any>, name: string, token?: string) {
  const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
  session.attach(hostEnd);
  return { client: new TableClient<BalootView, BalootAction>(clientEnd, name, { token }), clientEnd };
}

describe('HostSession', () => {
  it('seats players, hides other hands, and only accepts legal actions', async () => {
    const { session } = makeSession();
    const a = connect(session, 'Ali').client;
    const b = connect(session, 'Badr').client;
    await settle();
    expect(a.snapshot.seat).toBe(0);
    expect(b.snapshot.seat).toBe(1);
    session.start();
    await settle();
    const va = a.snapshot.view!;
    expect(va.hand).toHaveLength(5);
    expect(JSON.stringify(a.snapshot)).not.toContain(JSON.stringify(b.snapshot.view!.hand));
    expect(a.snapshot.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot', 'bot']);

    // Out of turn: seat 1 tries to bid while seat 0 is to act.
    b.act({ type: 'bid', call: 'sun' });
    await settle();
    expect(session.getState().bids).toHaveLength(0);
    a.act({ type: 'bid', call: 'pass' });
    await settle();
    expect(session.getState().bids).toHaveLength(1);
  });

  it('bots finish a full match when all seats are bots', async () => {
    const { session, scheduler } = makeSession(9);
    const watcher = connect(session, 'Watcher');
    await settle();
    // Free the human seat → it becomes bot-controlled after start because it disconnects.
    watcher.clientEnd.close();
    await settle();
    session.start();
    let guard = 0;
    while (!balootEngine.isOver(session.getState()) && guard++ < 20000) {
      if (scheduler.runAll() === 0) await settle();
    }
    expect(balootEngine.isOver(session.getState())).toBe(true);
  });

  it('a disconnected player reclaims their seat with the token', async () => {
    const { session } = makeSession();
    const first = connect(session, 'Ali');
    await settle();
    const token = first.client.snapshot.token!;
    first.clientEnd.close();
    await settle();
    connect(session, 'Other'); // takes the next open seat, not Ali's
    const back = connect(session, 'Ali', token);
    await settle();
    expect(back.client.snapshot.seat).toBe(0);
  });
});

describe('turn timer', () => {
  it('tells clients the time left and auto-plays for a stalling human', async () => {
    const scheduler = manualScheduler();
    let now = 1_000;
    const session = new HostSession(balootEngine, { firstDealer: 3 }, 5, {
      seatCount: 4,
      bot: balootBot,
      scheduler,
      turnTimeoutMs: 30_000,
      now: () => now,
    });
    const me = connect(session, 'Slow');
    await settle();
    session.start();
    await settle();
    // Seat 0 opens the bidding (dealer 3) and the clock is running.
    expect(session.getState().turn).toBe(0);
    expect(me.client.snapshot.turnEndsAt).not.toBeNull();
    now += 30_000;
    expect(scheduler.runNext()).toBe(true); // only the turn timer is pending → host plays for seat 0
    await settle();
    expect(session.getState().bids[0]?.seat).toBe(0);
    expect(me.client.snapshot.timedOutAt).not.toBeNull(); // the player is told a move was made for them
  });

  it('times out every stalling human at once in a simultaneous phase (Hearts pass)', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(heartsEngine, {}, 7, { seatCount: 4, bot: heartsBot, scheduler, turnTimeoutMs: 30_000 });
    connect(session, 'A');
    connect(session, 'B');
    await settle();
    session.start();
    await settle();
    expect(heartsEngine.pendingSeats(session.getState())).toEqual([0, 1, 2, 3]);
    // The turn timer was armed first; when it fires both stalling humans are passed for together.
    scheduler.runNext();
    await settle();
    expect(heartsEngine.pendingSeats(session.getState())).toEqual([2, 3]);
    scheduler.runNext();
    scheduler.runNext();
    expect(session.getState().phase).toBe('playing');
  });

  it('accepts a human Hearts pass with the cards in any order', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(heartsEngine, {}, 8, { seatCount: 4, bot: heartsBot, scheduler });
    const { client } = connect(session, 'A');
    await settle();
    session.start();
    await settle();
    const hand = session.getState().hands[0];
    client.act({ type: 'pass', cards: [hand[7], hand[2], hand[11]] } as never);
    await settle();
    expect(session.getState().passes[0]).toEqual([hand[7], hand[2], hand[11]]);
    client.act({ type: 'pass', cards: 'nonsense' } as never);
    await settle();
    expect(session.getState().passes[0]).toEqual([hand[7], hand[2], hand[11]]);
  });

  it('sends the full turn length and the match rules to players', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(balootEngine, { firstDealer: 3 }, 5, {
      seatCount: 4,
      bot: balootBot,
      scheduler,
      turnTimeoutMs: 20_000,
      rules: { turnSeconds: 20, allowCheating: true },
    });
    const me = connect(session, 'Me');
    await settle();
    expect(me.client.snapshot.rules).toEqual({ turnSeconds: 20, allowCheating: true });
    session.start();
    await settle();
    expect(me.client.snapshot.turnTotalMs).toBe(20_000);
  });

  it('bot speed scales bot think time', async () => {
    const delays: number[] = [];
    const scheduler: Scheduler = {
      setTimeout: (_fn, ms) => {
        delays.push(ms);
        return delays.length;
      },
      clearTimeout: () => {},
    };
    const session = new HostSession(balootEngine, { firstDealer: 0 }, 5, {
      seatCount: 4,
      bot: balootBot,
      scheduler,
      botDelayMs: () => 1000,
      botSpeed: 0.5,
    });
    session.start(); // all bots; seat 1 opens the bidding
    expect(delays[0]).toBe(500);
  });

  it('no timer when it is a bot’s turn or the option is off', async () => {
    const { session } = makeSession();
    const me = connect(session, 'Me');
    await settle();
    session.start();
    await settle();
    expect(me.client.snapshot.turnEndsAt).toBeNull();
  });
});

describe('TableClient reconnection', () => {
  it('reconnects after a drop and reclaims the same seat with its token', async () => {
    const { session } = makeSession();
    const timers: (() => void)[] = [];
    let current: { clientEnd: { close(): void } } | null = null;
    const factory = () => {
      const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
      session.attach(hostEnd);
      current = { clientEnd };
      return clientEnd;
    };
    const client = new TableClient<BalootView, BalootAction>(factory, 'Ali', {
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    });
    connect(session, 'Other');
    await settle();
    expect(client.snapshot.seat).toBe(0);
    session.start();
    await settle();

    current!.clientEnd.close(); // network drop
    await settle();
    expect(client.snapshot.status).toBe('reconnecting');
    expect(client.snapshot.attempts).toBe(1);
    timers.shift()!();
    await settle();
    expect(client.snapshot.status).toBe('seated');
    expect(client.snapshot.seat).toBe(0);
    expect(client.snapshot.attempts).toBe(0);
    expect(client.snapshot.view?.hand).toEqual(session.getState().hands[0]);
  });

  it('gives up after the backoff schedule and does not retry after leave()', async () => {
    const { session } = makeSession();
    const timers: (() => void)[] = [];
    let opened = 0;
    const factory = () => {
      opened++;
      const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
      if (opened === 1) session.attach(hostEnd);
      else queueMicrotask(() => clientEnd.close()); // host unreachable
      return clientEnd;
    };
    const client = new TableClient<BalootView, BalootAction>(factory, 'Ali', {
      backoffMs: [10, 20],
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    });
    await settle();
    // Simulate the first link dropping.
    (client as unknown as { conn: { close(): void } }).conn.close();
    await settle();
    while (timers.length) {
      timers.shift()!();
      await settle();
    }
    expect(opened).toBe(3);
    expect(client.snapshot.status).toBe('closed');

    const again = new TableClient<BalootView, BalootAction>(factory, 'B', { setTimeout: (fn) => timers.push(fn), clearTimeout: () => {} });
    again.leave();
    await settle();
    expect(timers).toHaveLength(0);
  });
});

describe('bot interrupts', () => {
  it('a bot can act out of turn (e.g. catch a cheat) through the session', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(balootEngine, { firstDealer: 3 }, 7, {
      seatCount: 4,
      bot: balootBot,
      scheduler,
      // Test double: bot 1 accuses as soon as anyone on the other team has cheated.
      botInterrupt: (st, seat) => {
        const v = st.violations.find((x) => x.seat % 2 !== seat % 2);
        return seat === 1 && v ? { type: 'accuse' as const, target: v.seat, trick: v.trick, card: v.card, kind: v.kind } : null;
      },
    });
    const me = connect(session, 'Me');
    await settle();
    session.start();
    await settle();
    // Drive: bots act; when it's my turn and I hold an illegal card, play it.
    for (let guard = 0; guard < 500 && !session.getState().lastRound?.cheat; guard++) {
      const st = session.getState();
      if (st.phase === 'bidding' && st.turn === 0) me.client.act({ type: 'bid', call: 'sun' });
      else if (st.phase === 'playing' && st.turn === 0) {
        const legal = strictPlays(st, 0);
        const bad = st.hands[0].find((c) => !legal.includes(c));
        me.client.act({ type: 'play', card: bad ?? legal[0] });
      } else if (st.phase === 'roundOver' && st.turn === 0) me.client.act({ type: 'nextRound' });
      else if (st.phase === 'doubling' && st.turn === 0) me.client.act({ type: 'double', call: 'pass' });
      await settle();
      scheduler.runAll();
      await settle();
    }
    const cheat = session.getState().lastRound!.cheat!;
    expect(cheat).toMatchObject({ accuser: 1, accused: 0, caught: true });
  });
});

describe('relay transport (integration)', () => {
  let relay: { close(): Promise<void> };
  const port = 18787 + Math.floor(Math.random() * 1000);
  beforeAll(() => {
    relay = createRelayServer({ port, host: '127.0.0.1' });
  });
  afterAll(async () => {
    await relay.close();
  });

  it('host opens a room and a remote client plays through it', async () => {
    const { session } = makeSession(3);
    const url = `ws://127.0.0.1:${port}`;
    const host = hostOnRelay(url, (conn) => session.attach(conn));
    const code = await host.code;
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    const remote = new TableClient<BalootView, BalootAction>(joinOnRelay(url, code), 'Remote');
    await waitFor(() => remote.snapshot.status === 'seated');
    session.start();
    await waitFor(() => remote.snapshot.view?.phase === 'bidding');
    expect(remote.snapshot.seat).toBe(0);
    remote.act({ type: 'bid', call: 'pass' });
    await waitFor(() => session.getState().bids.length === 1);
    remote.leave();
    host.close();
    session.dispose();
  });

  it('joining an unknown room closes the connection', async () => {
    const conn = joinOnRelay(`ws://127.0.0.1:${port}`, 'ZZZZZ');
    let closed = false;
    conn.onClose(() => (closed = true));
    await waitFor(() => closed);
  });
});

async function waitFor(pred: () => boolean, ms = 3000) {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('waiting room: seats, teams and kicking', () => {
  it('a player can move to an empty or bot seat before the start, keeping their token', async () => {
    const { session } = makeSession();
    session.setBot(3, 'Bot');
    const a = connect(session, 'Ali').client;
    const b = connect(session, 'Badr').client;
    await settle();
    expect([a.snapshot.seat, b.snapshot.seat]).toEqual([0, 1]);
    expect(a.snapshot.started).toBe(false);
    const token = b.snapshot.token;
    b.sit(2); // partner of Ali
    await settle();
    expect(b.snapshot.seat).toBe(2);
    expect(b.snapshot.token).toBe(token);
    expect(a.snapshot.seats.map((s) => s.kind)).toEqual(['human', 'open', 'human', 'bot']);
    b.sit(3); // onto the reserved bot: the bot moves to Badr's old chair
    await settle();
    expect(b.snapshot.seat).toBe(3);
    expect(a.snapshot.seats.map((s) => s.kind)).toEqual(['human', 'open', 'bot', 'human']);
    b.sit(0); // a human's seat: refused
    await settle();
    expect(b.snapshot.seat).toBe(3);
    expect(a.snapshot.seat).toBe(0);
  });

  it('the host can swap two players to arrange partnerships; no moves after the start', async () => {
    const { session } = makeSession();
    const a = connect(session, 'Ali').client;
    const b = connect(session, 'Badr').client;
    const c = connect(session, 'Camil').client;
    await settle();
    expect(session.swapSeats(1, 2)).toBe(true);
    await settle();
    expect([a.snapshot.seat, b.snapshot.seat, c.snapshot.seat]).toEqual([0, 2, 1]);
    expect(a.snapshot.seats.map((s) => s.name)).toEqual(['Ali', 'Camil', 'Badr', '']);
    session.start();
    await settle();
    expect(a.snapshot.started).toBe(true);
    expect(session.swapSeats(0, 1)).toBe(false);
    c.sit(3);
    await settle();
    expect(c.snapshot.seat).toBe(1);
    // Actions still go to the right seat after a move.
    const s = session.getState();
    expect(s.turn).toBe(0);
    a.act({ type: 'bid', call: 'pass' });
    await settle();
    expect(session.getState().bids[0].seat).toBe(0);
    c.act({ type: 'bid', call: 'pass' });
    await settle();
    expect(session.getState().bids[1].seat).toBe(1);
  });

  it('kick: empties the chair before the start; a bot takes over for good during play', async () => {
    const { session, scheduler } = makeSession();
    const a = connect(session, 'Ali').client;
    const b = connect(session, 'Badr').client;
    const c = connect(session, 'Camil');
    await settle();
    expect(session.kick(1)).toBe(true);
    await settle();
    expect(b.snapshot.status).toBe('error');
    expect(b.snapshot.errorCode).toBe('kicked');
    expect(a.snapshot.seats[1].kind).toBe('open');
    expect(session.kick(1)).toBe(false); // nobody there

    session.start();
    await settle();
    const token = c.client.snapshot.token!;
    expect(session.kick(2)).toBe(true);
    await settle();
    expect(a.snapshot.seats[2].kind).toBe('bot');
    // The old token no longer reclaims the seat.
    const again = connect(session, 'Camil', token).client;
    await settle();
    expect(again.snapshot.status).toBe('error');
    expect(a.snapshot.seats[2].kind).toBe('bot');
    // The game goes on with bots.
    for (let i = 0; i < 5 && scheduler.runNext(); i++) await settle();
  });

  it('rejects malformed sit messages', () => {
    const { parseClientMsg } = jest.requireActual('../protocol') as typeof import('../protocol');
    expect(parseClientMsg({ t: 'sit', seat: 1.5 })).toBeNull();
    expect(parseClientMsg({ t: 'sit' })).toBeNull();
    expect(parseClientMsg({ t: 'sit', seat: 2 })).toEqual({ t: 'sit', seat: 2 });
  });
});

describe('variable player counts (two-player Basra)', () => {
  it('the registry marks the games whose bots have an easy and a card-counting level', () => {
    expect(['baloot', 'tarneeb', 'fourhundred'].every((g) => getGameDef(g).botLevels)).toBe(true);
    expect(['basra', 'hearts', 'spades', 'trix', 'hand', 'shayeb'].some((g) => getGameDef(g).botLevels)).toBe(false);
    // Both levels give a legal move.
    for (const g of ['baloot', 'tarneeb', 'fourhundred']) {
      const def = getGameDef(g);
      let s = def.engine.init({ firstDealer: 3 }, 11);
      let plays = 0;
      while (!def.engine.isOver(s) && plays < 60) {
        const seat = def.engine.pendingSeats(s)[0];
        s = def.engine.apply(s, seat, def.bot(s, seat, plays % 2 ? 'easy' : 'normal'));
        plays++;
      }
      expect(plays).toBe(60);
    }
  });

  it('the registry gives Basra 2 or 4 chairs and teams only with four', () => {
    const def = getGameDef('basra');
    expect(seatsFor(def, { players: 2 })).toBe(2);
    expect(seatsFor(def, { players: 4 })).toBe(4);
    expect(seatsFor(def, {})).toBe(4);
    expect(seatsFor(getGameDef('baloot'), {})).toBe(4);
    expect(hasTeams('basra', { players: 2 })).toBe(false);
    expect(hasTeams('basra', { players: 4 })).toBe(true);
    expect(hasTeams('trix', { partners: false })).toBe(false);
    expect(hasTeams('trix', { partners: true })).toBe(true);
    expect(hasTeams('baloot', null)).toBe(true);
    expect(hasTeams('hearts', null)).toBe(false);
    expect(hasTeams('hand', { players: 4 })).toBe(false);
    expect(seatsFor(getGameDef('hand'), { players: 3 })).toBe(3);
    expect(seatsFor(getGameDef('hand'), { players: 2 })).toBe(2);
    expect(seatsFor(getGameDef('hand'), {})).toBe(4);
  });

  it('a two-chair table: second player is the only opponent, a third is turned away, bots finish the match', async () => {
    const scheduler = manualScheduler();
    const session = new HostSession(basraEngine, { players: 2 }, 3, { seatCount: 2, bot: basraBot, scheduler });
    const a = connect(session, 'Ali');
    const b = connect(session, 'Badr');
    const c = connect(session, 'Camel');
    await settle();
    expect(a.client.snapshot.seat).toBe(0);
    expect(b.client.snapshot.seat).toBe(1);
    expect(c.client.snapshot.seat).toBeNull();
    expect(a.client.snapshot.seats).toHaveLength(2);
    session.start();
    await settle();
    const v = a.client.snapshot.view as unknown as BasraView;
    expect(v.players).toBe(2);
    expect(v.handCounts).toEqual([4, 4]);
    a.clientEnd.close();
    b.clientEnd.close();
    await settle();
    let guard = 0;
    while (!basraEngine.isOver(session.getState()) && guard++ < 20000) {
      if (scheduler.runAll() === 0) await settle();
    }
    expect(basraEngine.isOver(session.getState())).toBe(true);
  });

  it('side actions (fanning your cards) never restart the turn clock; moves do', async () => {
    const scheduler = manualScheduler();
    let now = 1_000_000;
    const session = new HostSession(shayebEngine, { firstDealer: 3, autoPairs: true }, 21, {
      seatCount: 4,
      bot: shayebBot,
      scheduler,
      turnTimeoutMs: 30_000,
      now: () => now,
    });
    const a = connect(session, 'A');
    const b = connect(session, 'B');
    await settle();
    session.start();
    await settle();
    expect(session.getState().turn).toBe(0); // human A draws first
    const deadline = (session as any).turnDeadline;
    expect(deadline).toBe(1_030_000);
    now += 10_000;
    b.client.act({ type: 'shuffle' } as never); // B rearranges while A thinks
    await settle();
    b.client.act({ type: 'swap', i: 0, j: 1 } as never);
    await settle();
    expect(session.getState().nonce).toBe(1);
    expect((session as any).turnDeadline).toBe(deadline);
    a.client.act({ type: 'swap', i: 0, j: 2 } as never); // the player on turn can't stall by fanning either
    await settle();
    expect((session as any).turnDeadline).toBe(deadline);
    a.client.act({ type: 'draw', index: 0 } as never);
    await settle();
    expect(session.getState().draws).toBe(1);
    expect(shayebEngine.pendingSeats(session.getState())).toEqual([session.getState().turn]);
    expect([0, 1]).toContain(session.getState().turn); // A throws a pair, or B (human) draws next
    expect((session as any).turnDeadline).toBe(now + 30_000);
  });
});
