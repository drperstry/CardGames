import { rankOf, RANKS, suitOf, SUITS, type Card } from '../../engine/cards';
import { isPenalty, KING_OF_HEARTS, legalTrickCards, legalTrixCards, POINTS, trickWinner, trixEngine, type Contract, type TrixAction, type TrixState } from './engine';

const r = (c: Card) => RANKS.indexOf(rankOf(c)); // 2=0 … A=12
const suitLen = (hand: readonly Card[], s: string) => hand.filter((c) => suitOf(c) === s).length;

/** Rough expected loss (positive = bad) of each contract for this hand; Trix is a gain. */
export function contractRisk(hand: readonly Card[], contract: Contract): number {
  switch (contract) {
    case 'king': {
      if (!hand.includes(KING_OF_HEARTS)) return 10 + hand.filter((c) => suitOf(c) === 'H' && r(c) > 10).length * 5;
      return suitLen(hand, 'H') >= 4 ? 15 : 60;
    }
    case 'queens':
      return hand.filter((c) => rankOf(c) === 'Q').reduce((n, q) => n + (suitLen(hand, suitOf(q)) >= 4 ? 6 : 18), 15);
    case 'diamonds':
      return hand.filter((c) => suitOf(c) === 'D').reduce((n, d) => n + (r(d) >= 8 ? 9 : 3), 10);
    case 'ltoosh':
      return hand.reduce((n, c) => n + (r(c) >= 10 ? 12 : r(c) >= 8 ? 5 : 0), 15);
    case 'trix': {
      // Jacks and cards near them are easy to play early; 2s and aces get stuck.
      const ease = hand.reduce((n, c) => n + (rankOf(c) === 'J' ? 4 : Math.max(0, 3 - Math.abs(r(c) - 9))), 0);
      return 40 - ease * 3;
    }
    case 'complex':
      return contractRisk(hand, 'king') + contractRisk(hand, 'queens') + contractRisk(hand, 'diamonds') + contractRisk(hand, 'ltoosh');
  }
}

/**
 * Average contractRisk over random hands (measured over 20 000 random hands). In a Complex kingdom the owner
 * picks whichever of the two contracts this hand is relatively best for, since the other one will be
 * played on a fresh (average) hand.
 */
export const AVERAGE_RISK = { complex: 131, trix: 10 };

function chooseContract(s: TrixState, legal: TrixAction[]): TrixAction {
  const hand = s.hands[s.turn];
  const options = legal.filter((a): a is Extract<TrixAction, { type: 'choose' }> => a.type === 'choose');
  const rel = (c: Contract) => contractRisk(hand, c) - (s.config.complex && (c === 'complex' || c === 'trix') ? AVERAGE_RISK[c] : 0);
  return options.sort((a, b) => rel(a.contract) - rel(b.contract))[0];
}

function chooseDouble(s: TrixState, seat: number, legal: TrixAction[]): TrixAction {
  const hand = s.hands[seat];
  // Expose only well-protected penalty cards (long suit → unlikely to be forced to win with it).
  const safe = legal.find((a) => a.type === 'double' && suitLen(hand, suitOf(a.card)) >= 5);
  return safe ?? { type: 'doneDoubling' };
}

/** How much a penalty card costs its taker (used to dump the worst one first when void). */
function penaltyValue(contract: Contract, c: Card): number {
  if (!isPenalty(contract, c)) return 0;
  return (c === KING_OF_HEARTS ? POINTS.king : 0) + (rankOf(c) === 'Q' ? POINTS.queen : 0) + (suitOf(c) === 'D' ? POINTS.diamond : 0);
}

function chooseTrickCard(s: TrixState, seat: number): Card {
  const contract = s.contract!;
  const hand = s.hands[seat];
  const cards = legalTrickCards(hand, s.trick, contract, s.config.restrictHeartLead, s.config.forcedDiscard);
  const byRankDesc = (xs: Card[]) => xs.slice().sort((a, b) => r(b) - r(a));
  const byRankAsc = (xs: Card[]) => xs.slice().sort((a, b) => r(a) - r(b));

  if (s.trick.length === 0) {
    // Lead low from the shortest suit (to get void and discard penalties later).
    const safe = cards.filter((c) => !isPenalty(contract, c));
    const pool = safe.length ? safe : cards;
    return pool.slice().sort((a, b) => suitLen(hand, suitOf(a)) - suitLen(hand, suitOf(b)) || r(a) - r(b))[0];
  }

  const led = suitOf(s.trick[0].card);
  const following = cards.every((c) => suitOf(c) === led);
  if (!following) {
    // Void: dump penalty cards first, then the highest card.
    const pen = cards.filter((c) => isPenalty(contract, c));
    if (pen.length) return pen.slice().sort((a, b) => penaltyValue(contract, b) - penaltyValue(contract, a) || r(b) - r(a))[0];
    return byRankDesc(cards)[0];
  }
  const winnerCard = s.trick.find((p) => p.seat === trickWinner(s.trick))!.card;
  const under = cards.filter((c) => r(c) < r(winnerCard));
  // Duck with the highest card that still loses (avoid penalties on it when possible).
  if (under.length) {
    const nonPen = under.filter((c) => !isPenalty(contract, c));
    return byRankDesc(nonPen.length ? nonPen : under)[0];
  }
  // Must win: if last to play and the trick holds no penalty, win high to shed a big card; else lowest.
  const trickHasPenalty = s.trick.some((p) => isPenalty(contract, p.card));
  if (s.trick.length === 3 && !trickHasPenalty && contract !== 'ltoosh' && contract !== 'complex') {
    const nonPen = cards.filter((c) => !isPenalty(contract, c));
    return byRankDesc(nonPen.length ? nonPen : cards)[0];
  }
  return byRankAsc(cards)[0];
}

function chooseTrixCard(s: TrixState, seat: number): TrixAction {
  const hand = s.hands[seat];
  const cards = legalTrixCards(hand, s.layout);
  if (!cards.length) return { type: 'pass' };
  // Prefer cards that unlock our own next cards; avoid opening suits we can't follow up.
  const score = (c: Card) => {
    const suit = suitOf(c);
    const mine = hand.filter((x) => suitOf(x) === suit && x !== c);
    const up = mine.filter((x) => r(x) > r(c)).length;
    const down = mine.filter((x) => r(x) < r(c)).length;
    return Math.max(up, down) * 2 + (rankOf(c) === 'J' ? (mine.length ? 1 : -2) : 0);
  };
  return { type: 'play', card: cards.slice().sort((a, b) => score(b) - score(a))[0] };
}

export function trixBot(s: TrixState, seat: number): TrixAction {
  const legal = trixEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'choose':
      return chooseContract(s, legal);
    case 'throwIn':
      return { type: 'throwIn' }; // four 2s are a hopeless Trix hand
    case 'doubling':
      return chooseDouble(s, seat, legal);
    case 'playing':
      return s.contract === 'trix' ? chooseTrixCard(s, seat) : { type: 'play', card: chooseTrickCard(s, seat) };
    default:
      return legal[0];
  }
}

export function trixBotDelay(s: TrixState): number {
  if (s.phase === 'dealOver') return 2500;
  if (s.phase === 'choose' || s.phase === 'doubling' || s.phase === 'throwIn') return 900;
  if (s.contract === 'trix') return 450;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}

export { SUITS };
