import { IllegalActionError, sameAction, type GameEngine, type Seed } from '../engine/types';
import { secureToken } from './secrets';
import {
  PROTOCOL_VERSION,
  parseClientMsg,
  type HostMsg,
  type HostSideConnection,
  type MatchRules,
  type SeatInfo,
} from './protocol';

export type BotPolicy<State, Action> = (state: State, seat: number) => Action;

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** Current time in ms (defaults to Date.now). */
  now?(): number;
}

/** Chat/emote flood control per connection: burst size, and ms to earn one more message. */
const CHAT_BURST = 5;
const CHAT_REFILL_MS = 1000;

const realScheduler: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

interface SeatSlot {
  name: string;
  kind: 'human' | 'bot' | 'open';
  token?: string;
  conn?: HostSideConnection;
}

export interface HostSessionOptions<State, Action> {
  seatCount: number;
  bot: BotPolicy<State, Action>;
  /** Delay before a bot acts, so play feels human. */
  botDelayMs?: (state: State, seat: number) => number;
  /**
   * Optional out-of-turn reaction for bot seats (e.g. calling out a cheat).
   * Checked before the normal turn action; return null to do nothing.
   */
  botInterrupt?: (state: State, seat: number) => Action | null;
  /**
   * Turn timer for connected humans (online tables). When it runs out, the host plays the
   * bot's move for that seat, like a real table moving on. Off when 0/undefined.
   */
  turnTimeoutMs?: number;
  /** Multiplies bot think time (0.5 = fast, 1 = normal, 1.6 = slow). */
  botSpeed?: number;
  /** Match settings to show every player (sent in `welcome`). */
  rules?: MatchRules;
  now?: () => number;
  /** Fill seats that are still open with bots when the game starts. */
  scheduler?: Scheduler;
  makeToken?: () => string;
  onStateChange?: (state: State) => void;
}

/**
 * Host-authoritative table. Owns the engine state, validates every action, and
 * sends each connected seat only its own view. Bots take over open seats and
 * seats whose human disconnected (they can reclaim the seat with their token).
 */
export class HostSession<State, Action, View, Config = unknown> {
  private state: State;
  private seq = 0;
  private seats: SeatSlot[];
  private botTimer: unknown = null;
  private turnTimer: unknown = null;
  private turnDeadline: number | null = null;
  private turnArmedSeq = -1;
  private turnGen = 0;
  /** Set by a side action (e.g. rearranging your own cards): keep the running turn clock. */
  private keepTurnTimer = false;
  /** Seat whose move the host just made on timeout (announced once, in the next state). */
  private timedOutSeat: number | null = null;
  private readonly scheduler: Scheduler;
  private started = false;
  /** After dispose(): no timers, no bots, no messages (closing seats must not restart play). */
  private disposed = false;
  /** The link to remote players is down (relay reconnecting): their clocks must not run. */
  private linkDown = false;
  private readonly makeToken: () => string;

  constructor(
    private readonly engine: GameEngine<State, Action, View, Config>,
    config: Config,
    seed: Seed,
    private readonly opts: HostSessionOptions<State, Action>,
  ) {
    this.state = engine.init(config, seed);
    this.seats = Array.from({ length: opts.seatCount }, () => ({ name: '', kind: 'open' as const }));
    this.scheduler = opts.scheduler ?? realScheduler;
    this.makeToken = opts.makeToken ?? (() => secureToken());
  }

  getState(): State {
    return this.state;
  }

  seatInfo(): SeatInfo[] {
    return this.seats.map((s, seat) => ({
      seat,
      name: s.kind === 'bot' ? s.name || `Bot ${seat + 1}` : s.name,
      kind: s.kind,
      connected: s.kind === 'bot' || !!s.conn,
    }));
  }

  /** Reserve a seat for a bot before starting. */
  setBot(seat: number, name: string) {
    this.seats[seat] = { name, kind: 'bot' };
    this.broadcast();
  }

  /** Attach a new peer (loopback, LAN socket, relay client, BLE link...). */
  attach(conn: HostSideConnection) {
    // Chat/emotes go to everyone: at most a short burst, then about one per second, per connection.
    let chatTokens = CHAT_BURST;
    let chatAt = this.scheduler.now?.() ?? Date.now();
    const chatAllowed = () => {
      const now = this.scheduler.now?.() ?? Date.now();
      chatTokens = Math.min(CHAT_BURST, chatTokens + (now - chatAt) / CHAT_REFILL_MS);
      chatAt = now;
      if (chatTokens < 1) return false;
      chatTokens -= 1;
      return true;
    };
    conn.onMessage((raw) => {
      if (this.disposed) return;
      // Looked up per message: a player can change seats in the waiting room.
      let seat = this.seatOf(conn);
      const msg = parseClientMsg(raw);
      if (!msg) return conn.send({ t: 'error', code: 'bad-message', message: 'Malformed message' });
      if (msg.t === 'hello') {
        if (msg.v !== PROTOCOL_VERSION) {
          conn.send({ t: 'error', code: 'version', message: `Host speaks protocol v${PROTOCOL_VERSION}` });
          return conn.close();
        }
        // Already seated on this connection: a second hello must not claim another chair
        // (one connection holding two seats would see two hands).
        if (seat >= 0) {
          this.welcome(seat);
          this.sendState(seat);
          return;
        }
        seat = this.claimSeat(conn, msg.name, msg.token, msg.preferredSeat);
        if (seat < 0) {
          conn.send({ t: 'error', code: 'full', message: 'Table is full' });
          return conn.close();
        }
        this.welcome(seat);
        this.broadcast();
        this.scheduleBots();
        return;
      }
      if (seat < 0) return;
      switch (msg.t) {
        case 'action':
          // No moves in the waiting room: the game starts when the host presses Start.
          if (!this.started) return conn.send({ t: 'rejected', seq: msg.seq, reason: 'Game not started' });
          return this.handleAction(seat, msg.action as Action, msg.seq, conn);
        case 'sit':
          if (msg.seat >= 0 && msg.seat < this.seats.length && this.seats[msg.seat].kind !== 'human') this.swapSeats(seat, msg.seat);
          return;
        case 'chat':
          return chatAllowed() ? this.broadcastRaw({ t: 'chat', seat, text: msg.text }) : undefined;
        case 'emote':
          return chatAllowed() ? this.broadcastRaw({ t: 'emote', seat, id: msg.id }) : undefined;
        case 'ping':
          return conn.send({ t: 'pong', at: msg.at });
      }
    });
    conn.onClose(() => {
      if (this.disposed) return;
      const seat = this.seatOf(conn);
      if (seat >= 0) {
        this.seats[seat].conn = undefined;
        this.broadcast();
        this.scheduleBots();
      }
    });
  }

  get isStarted() {
    return this.started;
  }

  private seatOf(conn: HostSideConnection) {
    return this.seats.findIndex((s) => s.conn === conn);
  }

  private welcome(seat: number) {
    const s = this.seats[seat];
    s.conn?.send({ t: 'welcome', seat, token: s.token!, gameId: this.engine.id, ...(this.opts.rules ? { rules: this.opts.rules } : {}) });
  }

  /**
   * Waiting room only: exchange two seats (players, bots or empty chairs) — how
   * the host arranges partnerships. Moved players are told their new seat.
   */
  swapSeats(a: number, b: number): boolean {
    const n = this.seats.length;
    if (this.started || a === b || a < 0 || b < 0 || a >= n || b >= n) return false;
    [this.seats[a], this.seats[b]] = [this.seats[b], this.seats[a]];
    for (const i of [a, b]) if (this.seats[i].conn) this.welcome(i);
    this.broadcast();
    return true;
  }

  /**
   * Remove a player. Before the game the chair becomes empty; during the game a
   * bot takes over for good (the player's token no longer reclaims the seat).
   */
  kick(seat: number): boolean {
    const s = this.seats[seat];
    if (!s || s.kind !== 'human') return false;
    const conn = s.conn;
    this.seats[seat] = this.started ? { name: s.name, kind: 'bot' } : { name: '', kind: 'open' };
    conn?.send({ t: 'error', code: 'kicked', message: 'Removed by the host' });
    conn?.close();
    this.broadcast();
    this.scheduleBots();
    return true;
  }

  /** Begin play: open seats become bots. */
  start() {
    this.started = true;
    this.seats.forEach((s, i) => {
      if (s.kind === 'open') this.seats[i] = { name: `Bot ${i + 1}`, kind: 'bot' };
    });
    this.broadcast();
    this.scheduleBots();
  }

  /**
   * The transport lost its link to remote players (e.g. the host's relay socket dropped).
   * Turn clocks stop so nobody is auto-played for a move they couldn't see; bots keep playing.
   * When the link is back, every player gets the full state again with a fresh clock.
   */
  setLinkDown(down: boolean) {
    if (this.linkDown === down) return;
    this.linkDown = down;
    if (down) {
      this.turnGen++;
      this.clearTurnTimer();
      this.broadcast(); // local players see the clock stop
    } else {
      this.resync();
    }
  }

  get isLinkDown() {
    return this.linkDown;
  }

  /** Resend welcome + state to every connected player (after a transport resumed). */
  resync() {
    this.seats.forEach((s, i) => {
      if (s.conn) this.welcome(i);
    });
    this.broadcast();
  }

  dispose() {
    this.disposed = true;
    if (this.botTimer !== null) this.scheduler.clearTimeout(this.botTimer);
    this.botTimer = null;
    this.clearTurnTimer();
    this.seats.forEach((s) => s.conn?.close());
  }

  private claimSeat(conn: HostSideConnection, name: string, token?: string, preferred?: number): number {
    // Reconnection: same token takes its seat back.
    if (token) {
      const i = this.seats.findIndex((s) => s.token === token);
      if (i >= 0) {
        this.seats[i].conn?.close();
        this.seats[i] = { ...this.seats[i], kind: 'human', name, conn };
        return i;
      }
    }
    const free = (i: number) => this.seats[i].kind === 'open' || (this.seats[i].kind === 'bot' && !this.started);
    let seat = preferred !== undefined && preferred >= 0 && preferred < this.seats.length && free(preferred) ? preferred : -1;
    if (seat < 0) seat = this.seats.findIndex((_, i) => this.seats[i].kind === 'open');
    if (seat < 0) return -1;
    this.seats[seat] = { name, kind: 'human', conn, token: this.makeToken() };
    return seat;
  }

  private handleAction(seat: number, action: Action, seq: number, conn: HostSideConnection) {
    const legal = this.engine.legalActions(this.state, seat);
    if (!legal.some((a) => sameAction(a, action)) && !this.engineAccepts(seat, action)) {
      conn.send({ t: 'rejected', seq, reason: 'Illegal action' });
      // Resend authoritative state so the client UI resyncs.
      this.sendState(seat);
      return;
    }
    this.applyAction(seat, action);
  }

  private applyAction(seat: number, action: Action) {
    const pendingBefore = this.engine.pendingSeats(this.state).join(',');
    try {
      this.state = this.engine.apply(this.state, seat, action);
    } catch (e) {
      if (e instanceof IllegalActionError) return;
      throw e;
    }
    this.seq++;
    // Side actions (not a move) never restart anyone's turn clock, so they can't be used to stall.
    this.keepTurnTimer = !!this.engine.isSideAction?.(action) && this.engine.pendingSeats(this.state).join(',') === pendingBefore;
    this.opts.onStateChange?.(this.state);
    this.broadcast();
    this.scheduleBots();
  }

  /**
   * Some actions aren't matched by structural equality (e.g. a Hearts pass lists its three cards in
   * any order), so let the engine judge. Network input may be malformed: any error counts as illegal.
   */
  private engineAccepts(seat: number, action: Action): boolean {
    try {
      this.engine.apply(this.state, seat, action);
      return true;
    } catch {
      return false;
    }
  }

  /** A seat is driven by a bot if it's a bot seat, or a human who is disconnected mid-game. */
  private isBotControlled(seat: number) {
    const s = this.seats[seat];
    return s.kind === 'bot' || (this.started && !s.conn);
  }

  private scheduleBots() {
    if (this.disposed || this.botTimer !== null || !this.started || this.engine.isOver(this.state)) return;
    if (this.opts.botInterrupt) {
      for (let seat = 0; seat < this.seats.length; seat++) {
        if (!this.isBotControlled(seat)) continue;
        const action = this.opts.botInterrupt(this.state, seat);
        if (action === null) continue;
        const stateAtDecision = this.state;
        this.botTimer = this.scheduler.setTimeout(() => {
          this.botTimer = null;
          // Only act if nothing changed in the meantime (a human may have acted first).
          if (this.state === stateAtDecision && this.isBotControlled(seat)) this.applyAction(seat, action);
          else this.scheduleBots();
        }, 900);
        return;
      }
    }
    const seat = this.engine.pendingSeats(this.state).find((s) => this.isBotControlled(s));
    if (seat === undefined) return;
    const delay = (this.opts.botDelayMs?.(this.state, seat) ?? 600) * (this.opts.botSpeed ?? 1);
    this.botTimer = this.scheduler.setTimeout(() => {
      this.botTimer = null;
      if (!this.isBotControlled(seat) || !this.engine.pendingSeats(this.state).includes(seat)) {
        this.scheduleBots();
        return;
      }
      this.applyAction(seat, this.opts.bot(this.state, seat));
    }, delay);
  }

  private sendState(seat: number) {
    const conn = this.seats[seat].conn;
    if (!conn) return;
    const now = (this.opts.now ?? Date.now)();
    conn.send({
      t: 'state',
      seq: this.seq,
      view: this.engine.view(this.state, seat),
      pending: this.engine.pendingSeats(this.state),
      seats: this.seatInfo(),
      ...(this.turnDeadline !== null ? { turnMs: Math.max(0, this.turnDeadline - now), turnTotalMs: this.opts.turnTimeoutMs } : {}),
      ...(this.timedOutSeat !== null ? { timedOut: this.timedOutSeat } : {}),
      started: this.started,
    });
  }

  private clearTurnTimer() {
    if (this.turnTimer !== null) this.scheduler.clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
  }

  /** (Re)start the turn clock once per state change, for pending seats played by connected humans. */
  private armTurnTimer() {
    if (this.disposed) return;
    const ms = this.opts.turnTimeoutMs ?? 0;
    if (this.keepTurnTimer && this.turnTimer !== null) {
      this.keepTurnTimer = false;
      this.turnArmedSeq = this.seq;
      return;
    }
    this.keepTurnTimer = false;
    if (this.turnArmedSeq === this.seq && this.turnTimer !== null) return;
    this.clearTurnTimer();
    this.turnArmedSeq = this.seq;
    if (!ms || !this.started || this.linkDown || this.engine.isOver(this.state)) return;
    const humans = this.engine.pendingSeats(this.state).filter((s) => !this.isBotControlled(s));
    if (!humans.length) return;
    const gen = ++this.turnGen;
    this.turnDeadline = (this.opts.now ?? Date.now)() + ms;
    this.turnTimer = this.scheduler.setTimeout(() => {
      this.turnTimer = null;
      this.turnDeadline = null;
      if (this.turnGen !== gen) return;
      // Auto-play every human still pending (several at once in simultaneous phases, e.g. the Hearts pass).
      const humansNow = this.engine.pendingSeats(this.state).filter((s) => !this.isBotControlled(s));
      for (const seat of humansNow) {
        if (!this.engine.pendingSeats(this.state).includes(seat)) continue;
        this.timedOutSeat = seat;
        this.applyAction(seat, this.opts.bot(this.state, seat));
        this.timedOutSeat = null;
      }
    }, ms);
  }

  private broadcast() {
    this.armTurnTimer();
    this.seats.forEach((_, i) => this.sendState(i));
  }

  private broadcastRaw(msg: HostMsg) {
    this.seats.forEach((s) => s.conn?.send(msg));
  }
}
