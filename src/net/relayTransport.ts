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

export type RelayHostStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';

export interface RelayHost {
  /** Resolves with the room code once the relay assigns it. */
  code: Promise<string>;
  /** Current link state; `reconnecting` while the room waits on the relay for us to come back. */
  readonly status: RelayHostStatus;
  /** Leave for good: the relay closes the room for everyone. */
  close(): void;
}

export interface RelayHostOptions {
  /** Called on every link state change. */
  onStatus?: (status: RelayHostStatus) => void;
  /** Called after the link came back and the room was resumed (resend state to everyone). */
  onResumed?: () => void;
  /** Delays (ms) between attempts to get the room back after a drop; gives up after the last. */
  backoffMs?: number[];
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

const HOST_BACKOFF = [500, 1000, 2000, 3000, 5000, 5000, 8000, 8000, 10000, 10000, 10000, 10000];

type Peer = { msg: ReturnType<typeof emitter<ClientMsg>>; close: ReturnType<typeof emitter<void>>; open: boolean };

/**
 * Open a room on the relay; each joining peer is surfaced as a HostSideConnection.
 * If the host's link drops (network change, app in background), it reconnects with
 * the room's secret and keeps every peer connection: the relay held the room and
 * buffered the clients' messages meanwhile.
 */
export function hostOnRelay(relayUrl: string, onPeer: (conn: HostSideConnection) => void, opts: RelayHostOptions = {}): RelayHost {
  const base = relayUrl.replace(/\/$/, '');
  const backoff = opts.backoffMs ?? HOST_BACKOFF;
  const setT = opts.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = opts.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const peers = new Map<number, Peer>();
  let ws!: WebSocket;
  let status: RelayHostStatus = 'connecting';
  let roomCode: string | null = null;
  let token: string | null = null;
  let attempts = 0;
  let retryTimer: unknown = null;
  let left = false;
  let resolveCode!: (c: string) => void;
  let rejectCode!: (e: Error) => void;
  const code = new Promise<string>((res, rej) => {
    resolveCode = res;
    rejectCode = rej;
  });
  code.catch(() => undefined); // callers may only watch `status`

  const setStatus = (s: RelayHostStatus) => {
    if (status === s) return;
    status = s;
    opts.onStatus?.(s);
  };

  const closePeer = (id: number) => {
    const p = peers.get(id);
    peers.delete(id);
    if (p?.open) {
      p.open = false;
      p.close.emit();
    }
  };

  const openPeer = (id: number) => {
    if (peers.has(id)) return;
    const p: Peer = { msg: emitter<ClientMsg>(), close: emitter<void>(), open: true };
    peers.set(id, p);
    const conn: HostSideConnection = {
      // Frames sent while the link is down are lost; the session resends full state on resume.
      send: (msg: HostMsg) => {
        if (p.open && ws.readyState === 1) ws.send(JSON.stringify({ t: 'to-peer', peer: id, data: JSON.stringify(msg) }));
      },
      onMessage: (cb) => p.msg.on(cb),
      onClose: (cb) => p.close.on(() => cb()),
      close: () => {
        if (!p.open) return;
        p.open = false;
        peers.delete(id);
        if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'kick', peer: id }));
        p.close.emit();
      },
    };
    onPeer(conn);
  };

  const giveUp = (why: string) => {
    rejectCode(new Error(why));
    [...peers.keys()].forEach(closePeer);
    setStatus('closed');
  };

  const connect = () => {
    const url = roomCode && token ? `${base}/?role=host&room=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(token)}` : `${base}/?role=host`;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onmessage = (ev) => {
      if (sock !== ws) return;
      let m: { t: string; code?: string; token?: string; resumed?: boolean; peers?: number[]; peer?: number; data?: string };
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (m.t === 'room' && m.code) {
        attempts = 0;
        if (m.resumed) {
          // Peers that left while we were away are gone; peers that joined meanwhile are new.
          const live = new Set(m.peers ?? []);
          [...peers.keys()].filter((id) => !live.has(id)).forEach(closePeer);
          live.forEach(openPeer);
          setStatus('online');
          opts.onResumed?.();
        } else {
          roomCode = m.code;
          token = m.token ?? null;
          setStatus('online');
          resolveCode(m.code);
        }
      } else if (m.t === 'peer-open' && m.peer !== undefined) {
        openPeer(m.peer);
      } else if (m.t === 'peer-msg' && m.peer !== undefined) {
        const p = peers.get(m.peer);
        // Raw string is forwarded; HostSession validates it with parseClientMsg.
        if (p?.open) p.msg.emit(m.data as unknown as ClientMsg);
      } else if (m.t === 'peer-close' && m.peer !== undefined) {
        closePeer(m.peer);
      }
    };
    sock.onclose = (ev) => {
      if (sock !== ws || left) return;
      // Never had a room (relay unreachable), or the relay has no secret for us: nothing to resume.
      if (!roomCode || !token) return giveUp('Could not reach relay');
      // The relay gave up on us (grace period over): the room is gone.
      if (ev?.code === 4004) return giveUp('Room closed');
      if (attempts >= backoff.length) return giveUp('Relay closed');
      setStatus('reconnecting');
      retryTimer = setT(() => {
        retryTimer = null;
        if (!left) connect();
      }, backoff[attempts++]);
    };
  };
  connect();

  return {
    code,
    get status() {
      return status;
    },
    close: () => {
      if (left) return;
      left = true;
      if (retryTimer !== null) clearT(retryTimer);
      retryTimer = null;
      if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'close-room' }));
      ws.close();
      rejectCode(new Error('Relay closed'));
      [...peers.keys()].forEach(closePeer);
      setStatus('closed');
    },
  };
}

/** Join a room by code. */
export function joinOnRelay(relayUrl: string, code: string): ClientSideConnection {
  const ws = new WebSocket(`${relayUrl.replace(/\/$/, '')}/?room=${encodeURIComponent(code.trim().toUpperCase())}`);
  const msg = emitter<HostMsg>();
  const closed = emitter<{ code?: number }>();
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
  ws.onclose = (ev) => closed.emit({ code: ev.code });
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
