import { useSyncExternalStore } from 'react';
import type { BalootConfig } from '../games/baloot/engine';
import type { TarneebConfig } from '../games/tarneeb/engine';
import type { TrixConfig } from '../games/trix/engine';
import type { FourHundredConfig } from '../games/fourhundred/engine';
import type { BasraConfig } from '../games/basra/engine';
import type { SpadesConfig } from '../games/spades/engine';
import type { HeartsConfig } from '../games/hearts/engine';
import type { HandConfig } from '../games/hand/engine';
import type { ShayebConfig } from '../games/shayeb/engine';
import type { HokmConfig } from '../games/hokm/engine';
import { kv } from './storage';

/** Relay URL baked in at build time (see docs/DEPLOYMENT.md); falls back to a local dev relay. */
export const DEFAULT_RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL || 'ws://localhost:8787';

export type BalootHouseRules = Pick<BalootConfig, 'allowCheating' | 'allowDoubling' | 'firstLead' | 'targetScore' | 'kawesh' | 'ashkalRound2'>;

export type TarneebHouseRules = Pick<
  TarneebConfig,
  'targetScore' | 'dealerMustBid' | 'doubleOnFailedThirteen' | 'variant' | 'auction' | 'noTrump' | 'redouble' | 'throwIns'
>;

export type TrixHouseRules = Pick<TrixConfig, 'partners' | 'allowDoubling' | 'restrictHeartLead' | 'kingdoms' | 'complex' | 'fourTwosThrowIn' | 'forcedDiscard'>;

export type FourHundredHouseRules = Pick<FourHundredConfig, 'targetScore' | 'highBids' | 'reduceFiveSix' | 'risingMinBid' | 'risingTotal'>;

export type BasraHouseRules = Pick<BasraConfig, 'players' | 'targetScore' | 'sevenDiamonds' | 'jackDoubleBasra'>;

export type SpadesHouseRules = Pick<SpadesConfig, 'targetScore' | 'allowNil' | 'bagPenalty' | 'blindNil'>;

export type HeartsHouseRules = Pick<HeartsConfig, 'targetScore' | 'noPointsFirstTrick' | 'queenBreaksHearts' | 'moon'>;

export type HandHouseRules = Pick<HandConfig, 'players' | 'rounds' | 'openMin' | 'wilds' | 'escalate' | 'aceLowOne' | 'dealerRule'>;

export type ShayebHouseRules = Pick<ShayebConfig, 'scoring' | 'rounds' | 'penaltyLimit' | 'autoPairs'>;

export type HokmHouseRules = Pick<HokmConfig, 'targetScore' | 'players'>;

export type BotSpeed = 'fast' | 'normal' | 'slow';
/** Bot skill for games with more than one bot level: 'easy' = basic play, 'normal' = card counting. */
export type BotLevel = 'easy' | 'normal';
export const BOT_SPEED_FACTOR: Record<BotSpeed, number> = { fast: 0.5, normal: 1, slow: 1.7 };

export interface Settings {
  name: string;
  lang: 'en' | 'ar' | null; // null = follow the device
  relayUrl: string;
  /** Seconds per turn for human players on tables you start (0 = no limit). */
  turnSeconds: number;
  botSpeed: BotSpeed;
  botLevel: BotLevel;
  sound: boolean;
  baloot: BalootHouseRules;
  tarneeb: TarneebHouseRules;
  trix: TrixHouseRules;
  fourhundred: FourHundredHouseRules;
  basra: BasraHouseRules;
  spades: SpadesHouseRules;
  hearts: HeartsHouseRules;
  hand: HandHouseRules;
  shayeb: ShayebHouseRules;
  hokm: HokmHouseRules;
}

const DEFAULTS: Settings = {
  name: '',
  lang: null,
  relayUrl: DEFAULT_RELAY_URL,
  turnSeconds: 30,
  botSpeed: 'normal',
  botLevel: 'normal',
  sound: true,
  baloot: { allowCheating: true, allowDoubling: true, firstLead: 'dealerRight', targetScore: 152, kawesh: false, ashkalRound2: false },
  tarneeb: {
    targetScore: 31,
    dealerMustBid: false,
    doubleOnFailedThirteen: false,
    variant: 'classic',
    auction: 'open',
    noTrump: false,
    redouble: false,
    throwIns: false,
  },
  trix: { partners: false, allowDoubling: true, restrictHeartLead: true, kingdoms: 4, complex: false, fourTwosThrowIn: false, forcedDiscard: false },
  fourhundred: { targetScore: 41, highBids: 'jawaker', reduceFiveSix: true, risingMinBid: true, risingTotal: false },
  basra: { players: 4, targetScore: 101, sevenDiamonds: true, jackDoubleBasra: false },
  spades: { targetScore: 500, allowNil: true, bagPenalty: true, blindNil: false },
  hearts: { targetScore: 100, noPointsFirstTrick: true, queenBreaksHearts: false, moon: 'addOthers' },
  hand: { players: 4, rounds: 7, openMin: 51, wilds: 'indicator', escalate: false, aceLowOne: false, dealerRule: 'loser' },
  shayeb: { scoring: 'placement', rounds: 5, penaltyLimit: 5, autoPairs: false },
  hokm: { targetScore: 7, players: 4 },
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
      fourhundred: { ...DEFAULTS.fourhundred, ...(parsed.fourhundred ?? {}) },
      basra: { ...DEFAULTS.basra, ...(parsed.basra ?? {}) },
      spades: { ...DEFAULTS.spades, ...(parsed.spades ?? {}) },
      hearts: { ...DEFAULTS.hearts, ...(parsed.hearts ?? {}) },
      hand: { ...DEFAULTS.hand, ...(parsed.hand ?? {}) },
      shayeb: { ...DEFAULTS.shayeb, ...(parsed.shayeb ?? {}) },
      hokm: { ...DEFAULTS.hokm, ...(parsed.hokm ?? {}) },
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
    // Static web rendering (and hydration) uses the defaults; the stored settings apply right after.
    () => DEFAULTS,
  );
}
