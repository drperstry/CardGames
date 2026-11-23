import { PROTOCOL_VERSION, type ClientSideConnection, type HostMsg, type SeatInfo } from './protocol';

export interface TableSnapshot<View> {
  status: 'connecting' | 'seated' | 'closed' | 'error';
  seat: number | null;
  token: string | null;
  view: View | null;
  pending: number[];
  seats: SeatInfo[];
  error: string | null;
  chat: { seat: number; text: string; at: number }[];
  emotes: { seat: number; id: string; at: number }[];
}

/**
 * Client side of a table: what the UI talks to, regardless of whether the host
 * is this device (loopback), a LAN peer, a Bluetooth peer, or a relay room.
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
  };
  private listeners = new Set<(s: TableSnapshot<View>) => void>();
  private seq = 0;

  constructor(
    private readonly conn: ClientSideConnection,
    name: string,
    opts: { token?: string; preferredSeat?: number; now?: () => number } = {},
  ) {
    const now = opts.now ?? Date.now;
    conn.onMessage((m: HostMsg) => {
      switch (m.t) {
        case 'welcome':
          return this.set({ status: 'seated', seat: m.seat, token: m.token });
        case 'state':
          return this.set({ view: m.view as View, pending: m.pending, seats: m.seats });
        case 'error':
          return this.set({ status: 'error', error: m.message });
        case 'chat':
          return this.set({ chat: [...this.snap.chat, { seat: m.seat, text: m.text, at: now() }].slice(-50) });
        case 'emote':
          return this.set({ emotes: [...this.snap.emotes, { seat: m.seat, id: m.id, at: now() }].slice(-10) });
        case 'rejected':
        case 'pong':
          return;
      }
    });
    conn.onClose(() => this.set({ status: this.snap.status === 'error' ? 'error' : 'closed' }));
    conn.send({ t: 'hello', v: PROTOCOL_VERSION, name, token: opts.token, preferredSeat: opts.preferredSeat });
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

  chat(text: string) {
    if (text.trim()) this.conn.send({ t: 'chat', text: text.trim() });
  }

  emote(id: string) {
    this.conn.send({ t: 'emote', id });
  }

  leave() {
    this.conn.close();
  }

  private set(p: Partial<TableSnapshot<View>>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((cb) => cb(this.snap));
  }
}
