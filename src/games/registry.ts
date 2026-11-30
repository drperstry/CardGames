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
import { trixBot, trixBotDelay } from './trix/bot';
import { trixEngine } from './trix/engine';

/** Everything the host needs to run a game. UI lives separately in src/ui/tables.tsx. */
export interface GameDef {
  id: string;
  seatCount: number;
  engine: GameEngine<any, any, any, any>;
  bot: (state: any, seat: number) => any;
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
    botDelayMs: balootBotDelay,
    botInterrupt: balootBotInterrupt,
    config: () => ({ ...getSettings().baloot }),
  },
  tarneeb: {
    id: 'tarneeb',
    seatCount: 4,
    engine: tarneebEngine,
    bot: tarneebBot,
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
    config: () => ({ ...getSettings().trix }),
  },
  fourhundred: {
    id: 'fourhundred',
    seatCount: 4,
    engine: fourHundredEngine,
    bot: fourHundredBot,
    botDelayMs: fourHundredBotDelay,
    config: () => ({ ...getSettings().fourhundred }),
  },
  basra: {
    id: 'basra',
    seatCount: 4,
    engine: basraEngine,
    bot: basraBot,
    botDelayMs: basraBotDelay,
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
    config: () => ({ ...getSettings().hearts }),
  },
  hand: {
    id: 'hand',
    seatCount: 4,
    engine: handEngine,
    bot: handBot,
    botDelayMs: handBotDelay,
    config: () => ({ ...getSettings().hand }),
  },
};

export function getGameDef(id: string): GameDef {
  const def = GAME_DEFS[id];
  if (!def) throw new Error(`Unknown game ${id}`);
  return def;
}
