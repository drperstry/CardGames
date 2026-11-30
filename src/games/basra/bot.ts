import { buildDeck, rankOf, type Card } from '../../engine/cards';
import { basraEngine, basraFor, captureFor, cardPoints, isSweeper, numeralValue, playerCount, type BasraAction, type BasraConfig, type BasraState } from './engine';

/** Value of capturing these cards: their points plus a little for each card towards the 27-card majority. */
const haulValue = (cards: readonly Card[]) => cards.reduce((a, c) => a + cardPoints(c) + 0.35, 0);

/** Cards this seat has not seen (not in its hand, not on the floor, not captured). */
function unseenCards(s: BasraState, seat: number): Card[] {
  const seen = new Set<Card>([...s.hands[seat], ...s.floor, ...s.piles[0], ...s.piles[1]]);
  return buildDeck().filter((c) => !seen.has(c));
}

/** Chance that a player holding `handSize` unknown cards has at least one of `good` among `unseen`. */
function chanceHolds(good: number, unseen: number, handSize: number): number {
  if (good <= 0 || handSize <= 0 || unseen <= 0) return 0;
  let miss = 1;
  for (let i = 0; i < handSize; i++) miss *= Math.max(0, unseen - good - i) / Math.max(1, unseen - i);
  return 1 - miss;
}

/**
 * Expected basra points the next player (an opponent) can make on `floor`.
 * Only counts sweeps that are basras (a numeral/court clearing the floor, or the komi on ≤ 10).
 */
export function basraRisk(floor: readonly Card[], unseen: readonly Card[], handSize: number, cfg: BasraConfig): number {
  if (!floor.length) return 0;
  const pts = unseen.map((c) => basraFor(c, floor, cfg)).filter((p) => p > 0);
  if (!pts.length) return 0;
  return Math.max(...pts) * chanceHolds(pts.length, unseen.length, handSize);
}

function scorePlay(s: BasraState, seat: number, card: Card, unseen: Card[]): number {
  const cfg = s.config;
  const take = captureFor(card, s.floor, cfg);
  const basra = basraFor(card, s.floor, cfg);
  const nextSeat = (seat + 1) % playerCount(cfg);
  const nextHand = s.hands[nextSeat].length;
  if (take.length) {
    const rest = s.floor.filter((c) => !take.includes(c));
    let v = haulValue([...take, card]) + basra;
    // Sweepers are precious: don't spend one on a small haul.
    if (isSweeper(card, cfg) && !basra) v -= 2.2;
    v -= 0.8 * basraRisk(rest, unseen, nextHand, cfg);
    return v;
  }
  // Dropping a card: it becomes the opponents' to take.
  const floor = [...s.floor, card];
  let v = -(cardPoints(card) + 0.35);
  if (isSweeper(card, cfg)) v -= 3; // a jack on an empty floor is wasted
  v -= 0.8 * basraRisk(floor, unseen, nextHand, cfg);
  // Prefer dropping cards whose matches are mostly gone, and court cards (they can only be matched).
  const left = unseen.filter((c) => rankOf(c) === rankOf(card)).length;
  v -= 0.15 * left;
  if (numeralValue(card) === null) v += 0.1;
  return v;
}

export function basraBot(s: BasraState, seat: number): BasraAction {
  const legal = basraEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  if (s.phase !== 'playing') return legal[0];
  const unseen = unseenCards(s, seat);
  let best = legal[0];
  let bestV = -Infinity;
  for (const a of legal) {
    if (a.type !== 'play') continue;
    const v = scorePlay(s, seat, a.card, unseen);
    if (v > bestV + 1e-9) {
      best = a;
      bestV = v;
    }
  }
  return best;
}

export function basraBotDelay(s: BasraState): number {
  if (s.phase === 'roundOver') return 2500;
  return 750;
}

