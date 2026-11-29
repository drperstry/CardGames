import type { Connection } from './protocol';

/**
 * In-memory connection pair. Used for the local player at the host device and in tests.
 * Delivery is asynchronous (microtask) to mimic a real transport and avoid re-entrancy.
 */
export function createLoopbackPair<A, B>(): [Connection<A, B>, Connection<B, A>] {
  type End<O, I> = Connection<O, I> & { _deliver(msg: I): void; _closed(): void };

  function makeEnd<O, I>(): End<O, I> {
    const msgCbs = new Set<(m: I) => void>();
    const closeCbs = new Set<() => void>();
    let peer: End<I, O> | null = null;
    let open = true;
    const end: End<O, I> & { _link(p: End<I, O>): void } = {
      send(msg) {
        if (!open || !peer) return;
        const p = peer;
        const copy = JSON.parse(JSON.stringify(msg)) as O; // enforce serializability
        queueMicrotask(() => p._deliver(copy));
      },
      onMessage(cb) {
        msgCbs.add(cb);
        return () => msgCbs.delete(cb);
      },
      onClose(cb) {
        closeCbs.add(cb);
        return () => closeCbs.delete(cb);
      },
      close() {
        if (!open) return;
        open = false;
        closeCbs.forEach((cb) => cb());
        // After messages already in flight, like a socket's close frame.
        const p = peer;
        if (p) queueMicrotask(() => p._closed());
      },
      _deliver(msg) {
        if (open) msgCbs.forEach((cb) => cb(msg));
      },
      _closed() {
        if (!open) return;
        open = false;
        closeCbs.forEach((cb) => cb());
      },
      _link(p) {
        peer = p;
      },
    };
    return end;
  }

  const a = makeEnd<A, B>() as End<A, B> & { _link(p: End<B, A>): void };
  const b = makeEnd<B, A>() as End<B, A> & { _link(p: End<A, B>): void };
  a._link(b);
  b._link(a);
  return [a, b];
}
