import type { ClientMsg, ClientSideConnection, HostMsg, HostSideConnection } from './protocol';

/**
 * Transports over the internet relay (server/relay.js). Uses the global WebSocket,
 * available in React Native, browsers and Node ≥ 22.
 */

type Listener<T> = (v: T) => void;

function emitter<T>() {
  const set = new Set<Listener<T>>();
  return {
    on(cb: Listener<T>) {
      set.add(cb);
      return () => set.delete(cb);
    },
    emit(v: T) {
      set.forEach((cb) => cb(v));
    },
  };
}

export interface RelayHost {
  /** Resolves with the room code once the relay assigns it. */
  code: Promise<string>;
  close(): void;
}

/** Open a room on the relay; each joining peer is surfaced as a HostSideConnection. */
export function hostOnRelay(relayUrl: string, onPeer: (conn: HostSideConnection) => void): RelayHost {
  const ws = new WebSocket(`${relayUrl.replace(/\/$/, '')}/?role=host`);
  const peers = new Map<number, { msg: ReturnType<typeof emitter<ClientMsg>>; close: ReturnType<typeof emitter<void>>; open: boolean }>();
  let resolveCode!: (c: string) => void;
  let rejectCode!: (e: Error) => void;
  const code = new Promise<string>((res, rej) => {
    resolveCode = res;
    rejectCode = rej;
  });

  ws.onmessage = (ev) => {
    let m: { t: string; code?: string; peer?: number; data?: string };
    try {
      m = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (m.t === 'room' && m.code) resolveCode(m.code);
    else if (m.t === 'peer-open' && m.peer !== undefined) {
      const id = m.peer;
      const p = { msg: emitter<ClientMsg>(), close: emitter<void>(), open: true };
      peers.set(id, p);
      const conn: HostSideConnection = {
        send: (msg: HostMsg) => {
          if (p.open && ws.readyState === 1) ws.send(JSON.stringify({ t: 'to-peer', peer: id, data: JSON.stringify(msg) }));
        },
        onMessage: (cb) => p.msg.on(cb),
        onClose: (cb) => p.close.on(cb),
        close: () => {
          if (!p.open) return;
          p.open = false;
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'kick', peer: id }));
          p.close.emit();
        },
      };
      onPeer(conn);
    } else if (m.t === 'peer-msg' && m.peer !== undefined) {
      const p = peers.get(m.peer);
      // Raw string is forwarded; HostSession validates it with parseClientMsg.
      if (p?.open) p.msg.emit(m.data as unknown as ClientMsg);
    } else if (m.t === 'peer-close' && m.peer !== undefined) {
      const p = peers.get(m.peer);
      if (p?.open) {
        p.open = false;
        p.close.emit();
      }
      peers.delete(m.peer);
    }
  };
  ws.onerror = () => rejectCode(new Error('Could not reach relay'));
  ws.onclose = () => {
    rejectCode(new Error('Relay closed'));
    peers.forEach((p) => {
      if (p.open) {
        p.open = false;
        p.close.emit();
      }
    });
    peers.clear();
  };
  return { code, close: () => ws.close() };
}

/** Join a room by code. */
export function joinOnRelay(relayUrl: string, code: string): ClientSideConnection {
  const ws = new WebSocket(`${relayUrl.replace(/\/$/, '')}/?room=${encodeURIComponent(code.trim().toUpperCase())}`);
  const msg = emitter<HostMsg>();
  const closed = emitter<void>();
  const outbox: string[] = [];
  ws.onopen = () => {
    outbox.splice(0).forEach((f) => ws.send(f));
  };
  ws.onmessage = (ev) => {
    try {
      msg.emit(JSON.parse(String(ev.data)) as HostMsg);
    } catch {
      /* ignore malformed */
    }
  };
  ws.onclose = () => closed.emit();
  return {
    send: (m) => {
      const f = JSON.stringify(m);
      if (ws.readyState === 1) ws.send(f);
      else if (ws.readyState === 0) outbox.push(f);
    },
    onMessage: (cb) => msg.on(cb),
    onClose: (cb) => closed.on(cb),
    close: () => ws.close(),
  };
}
