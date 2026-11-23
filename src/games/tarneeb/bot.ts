import { rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { beats, legalCards, MAX_BID, MIN_BID, tarneebEngine, team, winningIndex, type TarneebAction, type TarneebState } from './engine';

const strength = (c: Card) => RANKS.indexOf(rankOf(c));

/** Estimated tricks this hand wins with `trump`, plus a fixed partner contribution. */
export function estimateTricks(hand: readonly Card[], trump: Suit): number {
  let n = 0;
  for (const s of SUITS) {
    const cards = hand.filter((c) => suitOf(c) === s).map(rankOf);
    const len = cards.length;
    if (cards.includes('A')) n += 1;
    if (cards.includes('K') && len >= 2) n += cards.includes('A') ? 0.9 : 0.55;
    if (cards.includes('Q') && len >= 3) n += 0.3;
    if (s === trump) n += Math.max(0, len - 3) * 0.85;
    else if (len <= 1 && hand.some((c) => suitOf(c) === trump)) n += (2 - len) * 0.45; // ruffing value
  }
  return n + 2.5; // partner usually brings ~2–3 tricks
}

export function bestTrump(hand: readonly Card[]): { suit: Suit; tricks: number } {
  let best = { suit: SUITS[0] as Suit, tricks: -1 };
  for (const s of SUITS) {
    const t = estimateTricks(hand, s) + hand.filter((c) => suitOf(c) === s).length * 0.01; // tie → longer
    if (t > best.tricks) best = { suit: s, tricks: t };
  }
  return best;
}

function chooseBid(s: TarneebState, seat: number, legal: TarneebAction[]): TarneebAction {
  const cap = Math.min(MAX_BID, Math.floor(bestTrump(s.hands[seat]).tricks));
  const min = s.high ? s.high.bid + 1 : MIN_BID;
  const pass = legal.find((a) => a.type === 'pass');
  if (!pass) return { type: 'bid', bid: min }; // forced dealer bid
  // Overbid a partner only with a clearly stronger hand.
  const partnerHigh = s.high !== null && team(s.high.seat) === team(seat);
  if (partnerHigh && cap < s.high!.bid + 2) return pass;
  return min <= cap ? { type: 'bid', bid: min } : pass;
}

function choosePlay(s: TarneebState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  const trump = s.trump;
  const played = new Set(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  const low = (xs: Card[]) => xs.slice().sort((a, b) => (suitOf(a) === trump ? 100 : 0) + strength(a) - ((suitOf(b) === trump ? 100 : 0) + strength(b)))[0];
  /** Highest unplayed card of its suit (counting our own hand). */
  const isBoss = (c: Card) =>
    RANKS.slice(strength(c) + 1).every((r) => played.has(`${r}${suitOf(c)}` as Card) || hand.includes(`${r}${suitOf(c)}` as Card));

  if (s.trick.length === 0) {
    const bidderSide = s.high && team(s.high.seat) === team(seat);
    const trumps = cards.filter((c) => suitOf(c) === trump);
    if (bidderSide && trumps.length >= 3 && trumps.some(isBoss)) return trumps.find(isBoss)!;
    const bosses = cards.filter((c) => suitOf(c) !== trump && isBoss(c));
    if (bosses.length) return bosses.sort((a, b) => strength(b) - strength(a))[0];
    const plain = cards.filter((c) => suitOf(c) !== trump);
    return low(plain.length ? plain : cards);
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick, trump)];
  const last = s.trick.length === 3;
  if (team(w.seat) === team(seat) && (last || isBoss(w.card) || suitOf(w.card) === trump)) return low(cards);
  const winners = cards.filter((c) => beats(c, w.card, led, trump));
  if (winners.length) {
    const cheapest = winners.sort((a, b) => (suitOf(a) === trump ? 100 : 0) + strength(a) - ((suitOf(b) === trump ? 100 : 0) + strength(b)))[0];
    if (last || isBoss(cheapest) || suitOf(cheapest) === trump) return cheapest;
    const boss = winners.find(isBoss);
    if (boss) return boss;
  }
  return low(cards);
}

export function tarneebBot(s: TarneebState, seat: number): TarneebAction {
  const legal = tarneebEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'bidding':
      return chooseBid(s, seat, legal);
    case 'trump':
      return { type: 'trump', suit: bestTrump(s.hands[seat]).suit };
    case 'playing':
      return { type: 'play', card: choosePlay(s, seat) };
    default:
      return legal[0];
  }
}

export function tarneebBotDelay(s: TarneebState): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'bidding' || s.phase === 'trump') return 800;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
