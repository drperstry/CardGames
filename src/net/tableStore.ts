import { useSyncExternalStore } from 'react';
import { balootBot, balootBotDelay, balootBotInterrupt } from '../games/baloot/bot';
import { balootEngine, type BalootAction, type BalootView } from '../games/baloot/engine';
import { randomSeed } from '../engine/rng';
import { DEFAULT_RELAY_URL, getSettings, updateSettings } from '../settings';
import { HostSession } from './hostSession';
import { createLoopbackPair } from './loopback';
import type { ClientMsg, HostMsg } from './protocol';
import { hostOnRelay, joinOnRelay, type RelayHost } from './relayTransport';
import { TableClient, type TableSnapshot } from './tableClient';

/**
 * The one active table on this device. The UI only ever talks to `client`;
 * `session` exists when this device is the host.
 */
interface ActiveTable {
  kind: 'bots' | 'host' | 'join';
  client: TableClient<BalootView, BalootAction>;
  session?: HostSession<any, BalootAction, BalootView, any>;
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
export const setRelayUrl = (u: string) => updateSettings({ relayUrl: u.trim() || DEFAULT_RELAY_URL });

function newHostSession() {
  return new HostSession(balootEngine, { ...getSettings().baloot }, randomSeed(), {
    seatCount: 4,
    bot: balootBot,
    botDelayMs: balootBotDelay,
    botInterrupt: balootBotInterrupt,
  });
}

function attachLocalPlayer(session: HostSession<any, BalootAction, BalootView, any>, name: string) {
  const [clientEnd, hostEnd] = createLoopbackPair<ClientMsg, HostMsg>();
  session.attach(hostEnd);
  const client = new TableClient<BalootView, BalootAction>(clientEnd, name, { preferredSeat: 0 });
  client.subscribe(bump);
  return client;
}

export function leaveTable() {
  if (!active) return;
  active.client.leave();
  active.relay?.close();
  active.session?.dispose();
  active = null;
  bump();
}

export function startBotTable(name: string) {
  leaveTable();
  const session = newHostSession();
  const client = attachLocalPlayer(session, name);
  active = { kind: 'bots', client, session, started: true };
  // Start after the hello is processed so the human gets seat 0.
  setTimeout(() => session.start(), 0);
  bump();
}

export async function hostOnlineTable(name: string): Promise<string> {
  leaveTable();
  const session = newHostSession();
  const client = attachLocalPlayer(session, name);
  const relay = hostOnRelay(getRelayUrl(), (conn) => session.attach(conn));
  active = { kind: 'host', client, session, relay, started: false };
  bump();
  try {
    const code = await relay.code;
    if (active?.relay === relay) {
      active = { ...active, roomCode: code };
      bump();
    }
    return code;
  } catch (e) {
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

export function joinOnlineTable(name: string, code: string) {
  leaveTable();
  const url = getRelayUrl();
  // A factory (not a single socket) so the client can reconnect and reclaim its seat after a drop.
  const client = new TableClient<BalootView, BalootAction>(() => joinOnRelay(url, code), name);
  client.subscribe(bump);
  active = { kind: 'join', client, roomCode: code.toUpperCase(), started: true };
  bump();
}

export interface TableState {
  table: ActiveTable | null;
  snap: TableSnapshot<BalootView> | null;
}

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
  );
}
