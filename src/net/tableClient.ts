import { PROTOCOL_VERSION, type ClientSideConnection, type HostMsg, type MatchRules, type SeatInfo } from './protocol';

export interface TableSnapshot<View> {
  /** `reconnecting`: the link dropped and we are retrying with our seat token. */
  status: 'connecting' | 'seated' | 'reconnecting' | 'closed' | 'error';
  seat: number | null;
  token: string | null;
  view: View | null;
  pending: number[];
  seats: SeatInfo[];
  error: string | null;
  chat: { seat: number; text: string; at: number }[];
  emotes: { seat: number; id: string; at: number }[];
  /** Reconnect attempts made since the last drop. */
  attempts: number;
  /** Game the host is running (from `welcome`). */
  gameId: string | null;
  /** Local-clock time when the current turn auto-plays (online turn timer), or null. */
  turnEndsAt: number | null;
  /** Full length of the current turn (ms), for progress bars. */
  turnTotalMs: number | null;
  /** Match settings announced by the host. */
  rules: MatchRules | null;
  /** Local time when the host last played a move for us because our clock ran out. */
  timedOutAt: number | null;
  /** False while the host is still in the waiting room. */
  started: boolean;
  /** Machine-readable reason for `status: 'error'` (e.g. 'kicked'). */
  errorCode: string | null;
  /** The host's own link dropped; the relay holds the room while it reconnects. */
  hostAway: boolean;
}

/** Relay close codes that end the session (retrying cannot help). */
const FINAL_CLOSE: Record<number, string> = { 4000: 'kicked', 4001: 'host-left', 4004: 'not-found', 4005: 'full' };

export interface TableClientOptions {
  token?: string;
  preferredSeat?: number;
  now?: () => number;
  /** Retry delays in ms after a drop; the client gives up after the last one. */
  backoffMs?: number[];
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

/** Either a single connection (no reconnect), or a factory that can open a fresh one. */
export type ConnectionSource = ClientSideConnection | (() => ClientSideConnection);

const DEFAULT_BACKOFF = [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000];

/**
 * Client side of a table: what the UI talks to, regardless of whether the host
 * is this device (loopback), a LAN peer, a Bluetooth peer, or a relay room.
 * When given a connection factory it reconnects automatically after a drop and
 * reclaims its seat with the token the host issued.
 */
export class TableClient<View, Action> {
  private snap: TableSnapshot<View> = {
    status: 'connecting',
    seat: null,
    token: null,
    view: null,
    pending: [],
    seats: [],
    error: null,
    chat: [],
    emotes: [],
    attempts: 0,
    gameId: null,
    turnEndsAt: null,
    turnTotalMs: null,
    rules: null,
    timedOutAt: null,
    started: true,
    errorCode: null,
    hostAway: false,
  };
  private listeners = new Set<(s: TableSnapshot<View>) => void>();
  private seq = 0;
  private conn!: ClientSideConnection;
  private left = false;
  private retryTimer: unknown = null;
  private readonly factory: (() => ClientSideConnection) | null;
  private readonly backoff: number[];
  private readonly now: () => number;
  private readonly setT: (fn: () => void, ms: number) => unknown;
  private readonly clearT: (h: unknown) => void;

  constructor(
    source: ConnectionSource,
    private readonly name: string,
    private readonly opts: TableClientOptions = {},
  ) {
    this.factory = typeof source === 'function' ? source : null;
    this.backoff = opts.backoffMs ?? DEFAULT_BACKOFF;
    this.now = opts.now ?? Date.now;
    this.setT = opts.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearT = opts.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.snap.token = opts.token ?? null;
    this.open(typeof source === 'function' ? source() : source);
  }

  private open(conn: ClientSideConnection) {
    this.conn = conn;
    if (this.snap.hostAway) this.set({ hostAway: false }); // a new link: the relay re-announces if the host is still away
    conn.onMessage((m: HostMsg) => {
      if (conn !== this.conn) return; // stale link
      switch (m.t) {
        case 'welcome':
          return this.set({ status: 'seated', seat: m.seat, token: m.token, attempts: 0, error: null, gameId: m.gameId, rules: m.rules ?? null });
        case 'state':
          return this.set({
            view: m.view as View,
            pending: m.pending,
            seats: m.seats,
            turnEndsAt: m.turnMs !== undefined ? this.now() + m.turnMs : null,
            turnTotalMs: m.turnTotalMs ?? null,
            ...(m.timedOut !== undefined && m.timedOut === this.snap.seat ? { timedOutAt: this.now() } : {}),
            started: m.started ?? true,
          });
        case 'error':
          return this.set({ status: 'error', error: m.message, errorCode: m.code });
        case 'chat':
          return this.set({ chat: [...this.snap.chat, { seat: m.seat, text: m.text, at: this.now() }].slice(-50) });
        case 'emote':
          return this.set({ emotes: [...this.snap.emotes, { seat: m.seat, id: m.id, at: this.now() }].slice(-10) });
        case 'link':
          // The host's clock is paused while it is away; drop our local countdown too.
          return this.set(m.host === 'away' ? { hostAway: true, turnEndsAt: null } : { hostAway: false });
        case 'rejected':
        case 'pong':
          return;
      }
    });
    conn.onClose((info) => {
      if (conn !== this.conn) return;
      this.onDrop(info?.code);
    });
    conn.send({
      t: 'hello',
      v: PROTOCOL_VERSION,
      name: this.name,
      token: this.snap.token ?? undefined,
      preferredSeat: this.opts.preferredSeat,
    });
  }

  private onDrop(code?: number) {
    if (this.left || this.snap.status === 'error') {
      if (!this.left) return;
      return this.set({ status: 'closed' });
    }
    // The relay closed us for good (see server/relay.js): don't retry for ~40 s, say why.
    const final = FINAL_CLOSE[code ?? 0];
    if (final) return this.set({ status: 'error', error: null, errorCode: final });
    // Only reconnect if we can open new links and we once had a seat (or are mid-retry).
    const canRetry = this.factory && (this.snap.token || this.snap.status === 'reconnecting');
    if (!canRetry || this.snap.attempts >= this.backoff.length) return this.set({ status: 'closed' });
    const delay = this.backoff[this.snap.attempts];
    this.set({ status: 'reconnecting', attempts: this.snap.attempts + 1 });
    this.retryTimer = this.setT(() => {
      this.retryTimer = null;
      if (!this.left) this.open(this.factory!());
    }, delay);
  }

  get snapshot() {
    return this.snap;
  }

  subscribe(cb: (s: TableSnapshot<View>) => void) {
    this.listeners.add(cb);
    cb(this.snap);
    return () => {
      this.listeners.delete(cb);
    };
  }

  act(action: Action) {
    this.conn.send({ t: 'action', action, seq: ++this.seq });
  }

  /** Waiting room: move to another (open or bot) seat. */
  sit(seat: number) {
    this.conn.send({ t: 'sit', seat });
  }

  chat(text: string) {
    if (text.trim()) this.conn.send({ t: 'chat', text: text.trim() });
  }

  emote(id: string) {
    this.conn.send({ t: 'emote', id });
  }

  /** Retry immediately (e.g. from a "Reconnect" button). */
  reconnectNow() {
    if (!this.factory || this.left) return;
    if (this.retryTimer !== null) this.clearT(this.retryTimer);
    this.retryTimer = null;
    this.set({ status: 'reconnecting', attempts: 0 });
    this.open(this.factory());
  }

  leave() {
    this.left = true;
    if (this.retryTimer !== null) this.clearT(this.retryTimer);
    this.retryTimer = null;
    this.conn.close();
    this.set({ status: 'closed' });
  }

  private set(p: Partial<TableSnapshot<View>>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((cb) => cb(this.snap));
  }
}
