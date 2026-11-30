/**
 * Wire protocol between a table host and its clients. Transport-agnostic JSON.
 * Bump PROTOCOL_VERSION on any breaking change.
 */
export const PROTOCOL_VERSION = 1;

export type SeatKind = 'human' | 'bot' | 'open';

/** Flat, JSON-safe description of a match's settings. */
export type MatchRules = Record<string, string | number | boolean>;

export interface SeatInfo {
  seat: number;
  name: string;
  kind: SeatKind;
  connected: boolean;
}

export type ClientMsg =
  | { t: 'hello'; v: number; name: string; token?: string; preferredSeat?: number }
  | { t: 'action'; action: unknown; seq: number }
  /** Before the game starts: move to another seat (an open or bot seat). */
  | { t: 'sit'; seat: number }
  | { t: 'chat'; text: string }
  | { t: 'emote'; id: string }
  | { t: 'ping'; at: number };

export type HostMsg =
  /** `rules`: the match settings chosen by the host, shown read-only to everyone at the table. */
  | { t: 'welcome'; seat: number; token: string; gameId: string; rules?: MatchRules }
  /** `turnMs`: time left (ms) before the host auto-plays for the pending human seat(s); absent = no timer. */
  /** `started`: false while the host is still in the waiting room (absent from older hosts = started). */
  | { t: 'state'; seq: number; view: unknown; pending: number[]; seats: SeatInfo[]; turnMs?: number; turnTotalMs?: number; timedOut?: number; started?: boolean }
  | { t: 'rejected'; seq: number; reason: string }
  | { t: 'error'; code: 'version' | 'full' | 'bad-message' | 'kicked'; message: string }
  | { t: 'chat'; seat: number; text: string }
  | { t: 'emote'; seat: number; id: string }
  | { t: 'pong'; at: number }
  /** Sent by the internet relay (not the host): the host's link dropped / came back. */
  | { t: 'link'; host: 'away' | 'back' };

/** A bidirectional message pipe to one peer. Implemented by every transport. */
export interface Connection<Out, In> {
  send(msg: Out): void;
  onMessage(cb: (msg: In) => void): () => void;
  onClose(cb: () => void): () => void;
  close(): void;
}

export type HostSideConnection = Connection<HostMsg, ClientMsg>;
export type ClientSideConnection = Connection<ClientMsg, HostMsg>;

const MAX_CHAT = 200;

/** Validate untrusted input from the network; returns null if malformed. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  let m: unknown = raw;
  if (typeof raw === 'string') {
    try {
      m = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello':
      if (typeof o.v !== 'number' || typeof o.name !== 'string') return null;
      return {
        t: 'hello',
        v: o.v,
        name: o.name.trim().slice(0, 24) || 'Player',
        token: typeof o.token === 'string' ? o.token : undefined,
        preferredSeat: typeof o.preferredSeat === 'number' ? o.preferredSeat : undefined,
      };
    case 'action':
      if (typeof o.seq !== 'number' || o.action === undefined) return null;
      return { t: 'action', action: o.action, seq: o.seq };
    case 'sit':
      if (typeof o.seat !== 'number' || !Number.isInteger(o.seat)) return null;
      return { t: 'sit', seat: o.seat };
    case 'chat':
      if (typeof o.text !== 'string') return null;
      return { t: 'chat', text: o.text.slice(0, MAX_CHAT) };
    case 'emote':
      if (typeof o.id !== 'string') return null;
      return { t: 'emote', id: o.id.slice(0, 32) };
    case 'ping':
      return { t: 'ping', at: typeof o.at === 'number' ? o.at : 0 };
    default:
      return null;
  }
}
