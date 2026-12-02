import { useSyncExternalStore } from 'react';
import { getGameDef, seatsFor } from '../games/registry';
import { secureGameSeed } from './secrets';
import { BOT_SPEED_FACTOR, DEFAULT_RELAY_URL, getSettings, updateSettings } from '../settings';
import { HostSession } from './hostSession';
import { createLoopbackPair } from './loopback';
import type { ClientMsg, HostMsg, MatchRules } from './protocol';
import { hostOnRelay, joinOnRelay, type RelayHost } from './relayTransport';
import { TableClient, type TableSnapshot } from './tableClient';

/**
 * The one active table on this device. The UI only ever talks to `client`;
 * `session` exists when this device is the host.
 */
interface ActiveTable {
  kind: 'bots' | 'host' | 'join';
  /** Game chosen in the lobby. When joining, the host's game (from `welcome`) wins. */
  gameId: string;
  client: TableClient<any, any>;
  session?: HostSession<any, any, any, any>;
  relay?: RelayHost;
  roomCode?: string;
  started: boolean;
}

let active: ActiveTable | null = null;
let version = 0;
const subs = new Set<() => void>();
const bump = () => {
  version++;
  subs.forEach((f) => f());
};

export const getRelayUrl = () => getSettings().relayUrl;
/** localhost, *.local and private (RFC 1918) addresses — a relay on your own network. */
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d+)?$/i;

/**
 * Only WebSocket URLs are kept; anything else (typo, http://, javascript:) falls back to the default
 * relay. Unencrypted `ws://` is accepted only for a relay on the local network (or in development):
 * game traffic and reconnect tokens must not cross the internet in the clear.
 */
export const cleanRelayUrl = (u: string, allowInsecure = typeof __DEV__ !== 'undefined' && __DEV__) => {
  const v = u.trim();
  const m = /^(wss?):\/\/([^\s/?#]+)(\/[^\s?#]*)?$/i.exec(v);
  if (!m) return DEFAULT_RELAY_URL;
  if (m[1].toLowerCase() === 'ws' && !allowInsecure && !LOCAL_HOST.test(m[2])) return DEFAULT_RELAY_URL;
  return v;
};
export const setRelayUrl = (u: string) => updateSettings({ relayUrl: cleanRelayUrl(u) });

function newHostSession(gameId: string) {
  const def = getGameDef(gameId);
  const st = getSettings();
  const config = def.config();
  return new HostSession(def.engine, config, secureGameSeed(), {
    seatCount: seatsFor(def, config),
    bot: def.botLevels ? (s: any, seat: number) => def.bot(s, seat, st.botLevel) : def.bot,
    botDelayMs: def.botDelayMs,
    botInterrupt: def.botInterrupt,
    turnTimeoutMs: st.turnSeconds * 1000,
    botSpeed: BOT_SPEED_FACTOR[st.botSpeed],
    rules: {
      ...(config as MatchRules),
      turnSeconds: st.turnSeconds,
      botSpeed: st.botSpeed,
      ...(def.botLevels ? { botLevel: st.botLevel } : {}),
    },
  });
}

function attachLocalPlayer(session: HostSession<any, any, any, any>, name: string) {
  const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
  session.attach(hostEnd);
  const client = new TableClient<any, any>(clientEnd, name, { preferredSeat: 0 });
  client.subscribe(bump);
  return client;
}

/** Whether a table (bots, hosted or joined) is open right now. */
export const hasActiveTable = () => active !== null;

export function leaveTable() {
  if (!active) return;
  active.client.leave();
  active.relay?.close();
  active.session?.dispose();
  active = null;
  bump();
}

export function startBotTable(gameId: string, name: string) {
  leaveTable();
  const session = newHostSession(gameId);
  const client = attachLocalPlayer(session, name);
  active = { kind: 'bots', gameId, client, session, started: true };
  // Start after the hello is processed so the human gets seat 0.
  setTimeout(() => session.start(), 0);
  bump();
}

/** Opens a hosted room; resolves to its code, or null if another table replaced it meanwhile. */
export async function hostOnlineTable(gameId: string, name: string): Promise<string | null> {
  leaveTable();
  const session = newHostSession(gameId);
  const client = attachLocalPlayer(session, name);
  const relay = hostOnRelay(getRelayUrl(), (conn) => session.attach(conn), {
    // Our link to the relay dropped: the room waits for us; pause turn clocks until we're back.
    onStatus: (status) => {
      session.setLinkDown(status === 'reconnecting');
      bump();
    },
    onResumed: () => session.resync(),
  });
  active = { kind: 'host', gameId, client, session, relay, started: false };
  bump();
  try {
    const code = await relay.code;
    if (active?.relay === relay) {
      active = { ...active, roomCode: code };
      bump();
    }
    return active?.relay === relay ? code : null;
  } catch (e) {
    // Only tear down (and report) if this room is still the open table: starting another table
    // while the code was pending closes this relay on purpose and must not close the new table.
    if (active?.relay !== relay) return null;
    leaveTable();
    throw e;
  }
}

export function startHostedGame() {
  if (!active?.session || active.started) return;
  active.session.start();
  active = { ...active, started: true };
  bump();
}

/** Waiting room: take another chair (open or bot). */
export function sitAt(seat: number) {
  active?.client.sit(seat);
}

/** Host only, before the start: exchange two chairs (arrange partnerships). */
export function swapSeats(a: number, b: number) {
  active?.session?.swapSeats(a, b);
}

/** Host only: remove a player from the table. */
export function kickSeat(seat: number) {
  active?.session?.kick(seat);
}

export function joinOnlineTable(gameId: string, name: string, code: string) {
  leaveTable();
  const url = getRelayUrl();
  // A factory (not a single socket) so the client can reconnect and reclaim its seat after a drop.
  const client = new TableClient<any, any>(() => joinOnRelay(url, code), name);
  client.subscribe(bump);
  active = { kind: 'join', gameId, client, roomCode: code.toUpperCase(), started: true };
  bump();
}

export interface TableState {
  table: ActiveTable | null;
  snap: TableSnapshot<any> | null;
}

const NO_TABLE: TableState = { table: null, snap: null };
let cached: { v: number; s: TableState } = { v: -1, s: { table: null, snap: null } };

export function useTable(): TableState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => {
      if (cached.v !== version) cached = { v: version, s: { table: active, snap: active?.client.snapshot ?? null } };
      return cached.s;
    },
    // Static web rendering (and hydration): no table is open.
    () => NO_TABLE,
  );
}
