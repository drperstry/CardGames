import { rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { goodLeadForPartnerRuff, isBoss, opponentsMayHaveTrumps, secureAgainstLater, trickMemory } from '../../engine/tracker';
import { beats, discardNeed, hokmEngine, legalCards, PACKETS, playerCount, team, TWO_DEAL, winningIndex, type HokmAction, type HokmState } from './engine';

const strength = (c: Card) => RANKS.indexOf(rankOf(c));
const HONOUR: Partial<Record<string, number>> = { A: 4, K: 3, Q: 2, J: 1 };

/**
 * Trump from the first five cards: the longest suit, then the one with the best honours
 * (a long suit of small cards still makes a good trump; an ace outside it wins anyway).
 */
export function chooseTrump(five: readonly Card[]): Suit {
  let best: Suit = SUITS[0];
  let bestScore = -1;
  for (const s of SUITS) {
    const cards = five.filter((c) => suitOf(c) === s);
    const score = cards.length * 10 + cards.reduce((n, c) => n + (HONOUR[rankOf(c)] ?? 0) + strength(c) / 20, 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

const tcost = (c: Card, trump: Suit | null) => (suitOf(c) === trump ? 100 : 0) + strength(c);

/**
 * Two players: how much a card is worth keeping in a hand. Trumps first (any trump can win a
 * trick), then high cards; a card in a suit we are already long in is a little better (it can
 * run), a lone low card is worst (it is a loser and keeps us from being void).
 */
export function keepValue(card: Card, hand: readonly Card[], trump: Suit | null): number {
  const su = suitOf(card);
  const length = hand.filter((c) => c !== card && suitOf(c) === su).length;
  return (su === trump ? 14 : 0) + strength(card) + 0.5 * length;
}

/** The opening discard: throw the cards least worth keeping. */
export function chooseDiscard(hand: readonly Card[], trump: Suit | null, need: number): Card[] {
  return hand
    .slice()
    .sort((a, b) => keepValue(a, hand, trump) - keepValue(b, hand, trump))
    .slice(0, need);
}

/**
 * The draw: keep the top card when it is better than an average unknown card would be
 * (trumps, queens and up, or a card that lengthens a long suit); otherwise take the next one.
 */
export function chooseKeep(top: Card, hand: readonly Card[], trump: Suit | null): boolean {
  return keepValue(top, [...hand, top], trump) >= 10;
}

/**
 * Card-counting play (shared tracker): cash only winners the later opponents can neither beat
 * nor ruff, draw trumps on the Hakem's side while the opponents may still hold some, lead into
 * the partner's void, and don't waste high cards on a trick partner already holds.
 */
function choosePlay(s: HokmState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  if (cards.length === 1) return cards[0];
  const trump = s.trump;
  const players = playerCount(s.config);
  const m = trickMemory(hand, s.tricks.map((t) => t.plays), s.trick, seat, trump, players);
  const cheap = (xs: Card[]) => xs.slice().sort((a, b) => tcost(a, trump) - tcost(b, trump))[0];
  const dear = (xs: Card[]) => xs.slice().sort((a, b) => tcost(b, trump) - tcost(a, trump))[0];
  const plain = cards.filter((c) => suitOf(c) !== trump);
  const discard = () => {
    if (!plain.length) return cheap(cards);
    const bySuit = SUITS.map((su) => plain.filter((c) => suitOf(c) === su)).filter((xs) => xs.length);
    bySuit.sort((a, b) => a.length - b.length || strength(cheap(a)) - strength(cheap(b)));
    const pick = bySuit.find((xs) => !(xs.length === 1 && isBoss(m, xs[0]))) ?? bySuit[0];
    return cheap(pick);
  };

  if (s.trick.length === 0) {
    const hakemSide = team(s.hakem) === team(seat);
    const trumps = cards.filter((c) => suitOf(c) === trump);
    const oppTrumps = opponentsMayHaveTrumps(m);
    if (hakemSide && oppTrumps && trumps.length >= 3) {
      const boss = trumps.find((c) => isBoss(m, c));
      if (boss) return boss;
    }
    const sure = plain.filter((c) => isBoss(m, c) && secureAgainstLater(m, c, []));
    if (sure.length) return dear(sure);
    const ruffLead = plain.filter((c) => goodLeadForPartnerRuff(m, suitOf(c)));
    if (ruffLead.length) return cheap(ruffLead);
    if (!oppTrumps && trumps.some((c) => isBoss(m, c))) return trumps.find((c) => isBoss(m, c))!;
    return plain.length ? discard() : cheap(cards);
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick, trump)];
  const last = s.trick.length === players - 1;
  const mateWinning = team(w.seat) === team(seat);
  if (mateWinning && (last || isBoss(m, w.card) || suitOf(w.card) === trump || secureAgainstLater(m, w.card, s.trick))) {
    return suitOf(cards[0]) === led ? cheap(cards) : discard();
  }
  const winners = cards.filter((c) => beats(c, w.card, led, trump));
  if (winners.length) {
    const ordered = winners.slice().sort((a, b) => tcost(a, trump) - tcost(b, trump));
    if (last) return ordered[0];
    const secure = suitOf(ordered[0]) === trump ? ordered[0] : ordered.find((c) => secureAgainstLater(m, c, s.trick));
    if (secure) return secure;
  }
  return suitOf(cards[0]) === led ? cheap(cards) : discard();
}

export function hokmBot(s: HokmState, seat: number): HokmAction {
  const legal = hokmEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'trump':
      return { type: 'trump', suit: chooseTrump(s.hands[seat].slice(0, playerCount(s.config) === 2 ? TWO_DEAL : PACKETS[0])) };
    case 'discard':
      return { type: 'discard', cards: chooseDiscard(s.hands[seat], s.trump, discardNeed(s, seat)) };
    case 'draw':
      return { type: 'draw', keep: chooseKeep(s.stock[0], s.hands[seat], s.trump) };
    case 'playing':
      return { type: 'play', card: choosePlay(s, seat) };
    default:
      return legal[0];
  }
}

export function hokmBotDelay(s: HokmState): number {
  if (s.phase === 'handOver') return 2500;
  // First hand: give everyone a moment to see who drew the ace and became Hakem.
  if (s.phase === 'trump') return s.round === 0 && s.aceDraw.length ? 2800 : 1100;
  if (s.phase === 'discard') return 1200;
  if (s.phase === 'draw') return 450;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
