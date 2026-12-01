import type { GameEngine } from '../engine/types';
import { getSettings } from '../settings';
import { balootBot, balootBotDelay, balootBotInterrupt } from './baloot/bot';
import { balootEngine } from './baloot/engine';
import { tarneebBot, tarneebBotDelay } from './tarneeb/bot';
import { tarneebEngine } from './tarneeb/engine';
import { fourHundredBot, fourHundredBotDelay } from './fourhundred/bot';
import { fourHundredEngine } from './fourhundred/engine';
import { basraBot, basraBotDelay } from './basra/bot';
import { basraEngine } from './basra/engine';
import { heartsBot, heartsBotDelay } from './hearts/bot';
import { heartsEngine } from './hearts/engine';
import { spadesBot, spadesBotDelay } from './spades/bot';
import { spadesEngine } from './spades/engine';
import { handBot, handBotDelay } from './hand/bot';
import { handEngine } from './hand/engine';
import { shayebBot, shayebBotDelay } from './shayeb/bot';
import { shayebEngine } from './shayeb/engine';
import { hokmBot, hokmBotDelay } from './hokm/bot';
import { hokmEngine } from './hokm/engine';
import { trixBot, trixBotDelay } from './trix/bot';
import { trixEngine } from './trix/engine';

/** Everything the host needs to run a game. UI lives separately in src/ui/tables.tsx. */
export interface GameDef {
  id: string;
  /** Chairs at the table (the most the game takes). */
  seatCount: number;
  /** Chairs for a given table config, when the game supports other player counts. */
  seatsFor?: (config: any) => number;
  /** Whether the players form partnerships (team = seat % 2) for this config; default true. */
  teamsFor?: (config: any) => boolean;
  engine: GameEngine<any, any, any, any>;
  /** `level` is passed only to games with `botLevels`. */
  bot: (state: any, seat: number, level?: 'easy' | 'normal') => any;
  /** The bot has an easy (basic) and a normal (card-counting) level. */
  botLevels?: boolean;
  botDelayMs?: (state: any, seat: number) => number;
  botInterrupt?: (state: any, seat: number) => any | null;
  /** Engine config for a new table (house rules from settings). */
  config: () => object;
}

export const GAME_DEFS: Record<string, GameDef> = {
  baloot: {
    id: 'baloot',
    seatCount: 4,
    engine: balootEngine,
    bot: balootBot,
    botLevels: true,
    botDelayMs: balootBotDelay,
    botInterrupt: balootBotInterrupt,
    config: () => ({ ...getSettings().baloot }),
  },
  tarneeb: {
    id: 'tarneeb',
    seatCount: 4,
    engine: tarneebEngine,
    bot: tarneebBot,
    botLevels: true,
    botDelayMs: tarneebBotDelay,
    config: () => {
      // Only send the rules that apply to the chosen variant (they are shown to everyone at the table).
      const { auction, noTrump, redouble, ...rest } = getSettings().tarneeb;
      return rest.variant === 'egyptian' ? { ...rest, redouble } : { ...rest, auction, noTrump };
    },
  },
  trix: {
    id: 'trix',
    seatCount: 4,
    engine: trixEngine,
    bot: trixBot,
    botDelayMs: trixBotDelay,
    teamsFor: (c: { partners?: boolean }) => c.partners === true,
    config: () => ({ ...getSettings().trix }),
  },
  fourhundred: {
    id: 'fourhundred',
    seatCount: 4,
    engine: fourHundredEngine,
    bot: fourHundredBot,
    botLevels: true,
    botDelayMs: fourHundredBotDelay,
    config: () => ({ ...getSettings().fourhundred }),
  },
  basra: {
    id: 'basra',
    seatCount: 4,
    engine: basraEngine,
    bot: basraBot,
    botDelayMs: basraBotDelay,
    seatsFor: (c: { players?: number }) => (c.players === 2 ? 2 : 4),
    teamsFor: (c: { players?: number }) => c.players !== 2,
    config: () => ({ ...getSettings().basra }),
  },
  spades: {
    id: 'spades',
    seatCount: 4,
    engine: spadesEngine,
    bot: spadesBot,
    botDelayMs: spadesBotDelay,
    config: () => ({ ...getSettings().spades }),
  },
  hearts: {
    id: 'hearts',
    seatCount: 4,
    engine: heartsEngine,
    bot: heartsBot,
    botDelayMs: heartsBotDelay,
    teamsFor: () => false,
    config: () => ({ ...getSettings().hearts }),
  },
  hand: {
    id: 'hand',
    seatCount: 4,
    engine: handEngine,
    bot: handBot,
    botDelayMs: handBotDelay,
    seatsFor: (c: { players?: number }) => (c.players === 2 || c.players === 3 ? c.players : 4),
    teamsFor: () => false,
    config: () => ({ ...getSettings().hand }),
  },
  shayeb: {
    id: 'shayeb',
    seatCount: 4,
    engine: shayebEngine,
    bot: shayebBot,
    botDelayMs: shayebBotDelay,
    teamsFor: () => false,
    config: () => {
      // Only the limit that applies to the chosen scoring is shown at the table.
      const { scoring, rounds, penaltyLimit, autoPairs } = getSettings().shayeb;
      return scoring === 'penalty' ? { scoring, penaltyLimit, autoPairs } : { scoring, rounds, autoPairs };
    },
  },
  hokm: {
    id: 'hokm',
    seatCount: 4,
    engine: hokmEngine,
    bot: hokmBot,
    botDelayMs: hokmBotDelay,
    seatsFor: (c: { players?: number }) => (c.players === 2 ? 2 : 4),
    teamsFor: (c: { players?: number }) => c.players !== 2,
    config: () => ({ ...getSettings().hokm }),
  },
};

/** Chairs at a table of this game with this config. */
export const seatsFor = (def: GameDef, config: object) => def.seatsFor?.(config) ?? def.seatCount;

/** Whether seats play in partnerships (shown as Us/Them tags) with these rules. */
export const hasTeams = (id: string, rules: object | null | undefined) => {
  const def = GAME_DEFS[id];
  return !def?.teamsFor || def.teamsFor(rules ?? {});
};

export function getGameDef(id: string): GameDef {
  const def = GAME_DEFS[id];
  if (!def) throw new Error(`Unknown game ${id}`);
  return def;
}
