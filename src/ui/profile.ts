import { useSyncExternalStore } from 'react';

/** Tiny in-memory player profile. TODO(backlog): persist with expo-secure-store / AsyncStorage. */
let name = '';
const subs = new Set<() => void>();

export function setPlayerName(n: string) {
  name = n.slice(0, 24);
  subs.forEach((f) => f());
}

export function getPlayerName(fallback: string) {
  return name.trim() || fallback;
}

export function usePlayerName() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => name,
  );
}
