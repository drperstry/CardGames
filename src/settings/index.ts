import { useSyncExternalStore } from 'react';
import type { BalootConfig } from '../games/baloot/engine';
import type { TarneebConfig } from '../games/tarneeb/engine';
import type { TrixConfig } from '../games/trix/engine';
import { kv } from './storage';

/** Relay URL baked in at build time (see docs/DEPLOYMENT.md); falls back to a local dev relay. */
export const DEFAULT_RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL || 'ws://localhost:8787';

export type BalootHouseRules = Pick<BalootConfig, 'allowCheating' | 'allowDoubling' | 'firstLead' | 'targetScore'>;

export type TarneebHouseRules = Pick<TarneebConfig, 'targetScore' | 'dealerMustBid' | 'doubleOnFailedThirteen'>;

export type TrixHouseRules = Pick<TrixConfig, 'partners' | 'allowDoubling' | 'restrictHeartLead'>;

export interface Settings {
  name: string;
  lang: 'en' | 'ar' | null; // null = follow the device
  relayUrl: string;
  /** Seconds per turn on online tables you host (0 = no limit). */
  turnSeconds: number;
  sound: boolean;
  baloot: BalootHouseRules;
  tarneeb: TarneebHouseRules;
  trix: TrixHouseRules;
}

const DEFAULTS: Settings = {
  name: '',
  lang: null,
  relayUrl: DEFAULT_RELAY_URL,
  turnSeconds: 30,
  sound: true,
  baloot: { allowCheating: true, allowDoubling: true, firstLead: 'dealerRight', targetScore: 152 },
  tarneeb: { targetScore: 31, dealerMustBid: false, doubleOnFailedThirteen: false },
  trix: { partners: false, allowDoubling: true, restrictHeartLead: true },
};

const KEY = 'majlis.settings.v1';

function load(): Settings {
  const raw = kv.get(KEY);
  if (!raw) return DEFAULTS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      ...DEFAULTS,
      ...parsed,
      baloot: { ...DEFAULTS.baloot, ...(parsed.baloot ?? {}) },
      tarneeb: { ...DEFAULTS.tarneeb, ...(parsed.tarneeb ?? {}) },
      trix: { ...DEFAULTS.trix, ...(parsed.trix ?? {}) },
    };
  } catch {
    return DEFAULTS;
  }
}

let current: Settings = load();
const subs = new Set<() => void>();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) {
  const p = typeof patch === 'function' ? patch(current) : patch;
  current = { ...current, ...p };
  kv.set(KEY, JSON.stringify(current));
  subs.forEach((f) => f());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
  );
}
