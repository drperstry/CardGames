import { createRng, mixSeed } from '../../engine/rng';
import { shayebEngine, type ShayebAction, type ShayebState } from './engine';

/** Small deterministic hash so a bot's "random" pick is reproducible from the game state. */
function mix(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h = Math.imul(h ^ (x >>> 0), 0x01000193);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/**
 * Shayeb bot. Drawing is blind (the giver's fan is face down and in an order only they know), so the
 * pick is random; pairs are always thrown (keeping them only helps the next player).
 */
export function shayebBot(s: ShayebState, seat: number): ShayebAction {
  const legal = shayebEngine.legalActions(s, seat).filter((a) => a.type !== 'shuffle');
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  const thr = legal.find((a) => a.type === 'throwPairs');
  if (thr) return thr;
  const draws = legal.filter((a) => a.type === 'draw');
  if (draws.length) {
    const pick =
      typeof s.seed === 'number'
        ? mix(s.seed, s.round, s.draws, seat)
        : Math.floor(createRng(mixSeed(s.seed, s.round, s.draws, seat))() * 4294967296);
    return draws[pick % draws.length];
  }
  return legal[0];
}

export function shayebBotDelay(s: ShayebState): number {
  if (s.phase === 'roundOver') return 2600;
  if (s.phase === 'opening') return 900;
  if (s.phase === 'pairs') return 650;
  return 850;
}
