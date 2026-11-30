import { rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { goodLeadForPartnerRuff, isBoss as memBoss, opponentsMayHaveTrumps, secureAgainstLater, trickMemory } from '../../engine/tracker';
import {
  beats,
  hasLongSuit,
  legalCards,
  MAX_BID,
  tarneebEngine,
  team,
  throwInReason,
  trumpSuit,
  winningIndex,
  type Denom,
  type TarneebAction,
  type TarneebState,
} from './engine';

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

/**
 * No-trump estimate: sure winners plus long-suit length that runs once the suit is set up.
 * A suit with no stopper (A, Kx, Qxx) is a big risk without trumps.
 */
export function estimateNoTrump(hand: readonly Card[]): number {
  let n = 0;
  let unstopped = 0;
  for (const s of SUITS) {
    const cards = hand.filter((c) => suitOf(c) === s).map(rankOf);
    const len = cards.length;
    const a = cards.includes('A');
    const k = cards.includes('K') && len >= 2;
    const q = cards.includes('Q') && len >= 3;
    if (a) n += 1;
    if (k) n += a ? 0.9 : 0.55;
    if (q) n += 0.35;
    if ((a || k) && len >= 5) n += (len - 4) * 0.8;
    if (!a && !k && !q) unstopped++;
  }
  return n - unstopped * 1.5 + 2.5;
}

const allStopped = (hand: readonly Card[]) =>
  SUITS.every((s) => {
    const cards = hand.filter((c) => suitOf(c) === s).map(rankOf);
    return cards.includes('A') || (cards.includes('K') && cards.length >= 2) || (cards.includes('Q') && cards.length >= 3);
  });

/** Best denomination for this hand (No trump only when `allowNT`). */
export function bestContract(hand: readonly Card[], allowNT: boolean): { suit: Denom; tricks: number } {
  const best: { suit: Denom; tricks: number } = bestTrump(hand);
  if (allowNT) {
    // A balanced hand with every suit stopped plays well without trumps (and NT outbids the suits).
    const nt = estimateNoTrump(hand);
    if (allStopped(hand) && nt >= best.tricks - 1) return { suit: 'NT', tricks: nt };
  }
  return best;
}

/** Defensive tricks this hand expects against a contract in `trump`. */
function defenceTricks(hand: readonly Card[], trump: Suit | null): number {
  let n = 0;
  for (const s of SUITS) {
    const cards = hand.filter((c) => suitOf(c) === s).map(rankOf);
    const len = cards.length;
    if (s === trump) {
      n += Math.max(0, len - 2) * 0.6 + (cards.includes('A') ? 0.6 : 0);
      continue;
    }
    if (cards.includes('A')) n += trump ? 0.85 : 1;
    if (cards.includes('K') && len >= 2) n += trump ? 0.45 : 0.6;
  }
  return n;
}

function chooseBid(s: TarneebState, seat: number, legal: TarneebAction[]): TarneebAction {
  const hand = s.hands[seat];
  const egyptian = s.config.variant === 'egyptian';
  const pass = legal.find((a) => a.type === 'pass');
  const throwIn = legal.find((a) => a.type === 'throwIn');
  // pagat throw-ins: a worthless hand always goes; 10+ of a suit bids 13 only when it is close.
  if (throwIn && throwInReason(s, seat) === 'weak') return throwIn;
  const best = bestContract(hand, egyptian);
  if (s.config.throwIns && hasLongSuit(hand)) {
    const thirteen = legal.find((a) => a.type === 'bid' && (!egyptian || a.suit === best.suit));
    if (thirteen && best.tricks >= 12) return thirteen;
    return throwIn ?? pass ?? legal[0];
  }
  const cap = Math.min(MAX_BID, Math.floor(best.tricks));
  const bids = legal.filter((a): a is Extract<TarneebAction, { type: 'bid' }> => a.type === 'bid');

  if (egyptian) {
    if (!pass) return bids.find((b) => b.suit === best.suit) ?? bids[0]; // forced dealer bid
    const mine = s.high?.seat === seat;
    const partnerHigh = s.high !== null && !mine && team(s.high.seat) === team(seat);
    // Redouble when our contract looks solid; double when we expect to set it.
    const redouble = legal.find((a) => a.type === 'redouble');
    if (redouble && s.high) {
      const own = mine ? bestContract(hand, true).tricks : estimateTricks(hand, trumpSuit(s.high.suit!) ?? SUITS[0]) - 0.5;
      if (own >= s.high.bid + 1.5) return redouble;
    }
    const dbl = legal.find((a) => a.type === 'double');
    if (dbl && s.high && defenceTricks(hand, trumpSuit(s.high.suit!)) + 1.5 >= 14 - s.high.bid + 1) return dbl;
    if (mine) return pass;
    if (partnerHigh && cap < s.high!.bid + 2) return pass;
    const bid = bids.find((b) => b.suit === best.suit && b.bid <= cap);
    return bid ?? pass;
  }

  const min = bids.length ? bids[0].bid : MAX_BID + 1;
  if (!pass) return bids[0]; // forced dealer bid
  const partnerHigh = s.high !== null && team(s.high.seat) === team(seat);
  if (s.config.auction === 'oneBid') {
    // One chance to speak: bid what the hand is worth (the dealer only needs to equal).
    if (partnerHigh && cap < s.high!.bid + 2) return pass;
    return min <= cap ? { type: 'bid', bid: s.turn === s.dealer ? min : cap } : pass;
  }
  // Overbid a partner only with a clearly stronger hand.
  if (partnerHigh && cap < s.high!.bid + 2) return pass;
  return min <= cap ? { type: 'bid', bid: min } : pass;
}

export type BotLevel = 'easy' | 'normal';

function choosePlay(s: TarneebState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  const trump = trumpSuit(s.trump);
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


const tcost = (c: Card, trump: Suit | null) => (suitOf(c) === trump ? 100 : 0) + strength(c);

/**
 * Card-counting play: knows voids and outstanding cards, so it only cashes winners the
 * opponents still to play can neither beat nor ruff, stops drawing trumps once the opponents
 * are out, and leads into the partner's void.
 */
function choosePlaySmart(s: TarneebState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  if (cards.length === 1) return cards[0];
  const trump = trumpSuit(s.trump);
  const m = trickMemory(hand, s.tricks.map((t) => t.plays), s.trick, seat, trump);
  const cheap = (xs: Card[]) => xs.slice().sort((a, b) => tcost(a, trump) - tcost(b, trump))[0];
  const dear = (xs: Card[]) => xs.slice().sort((a, b) => tcost(b, trump) - tcost(a, trump))[0];
  const plain = cards.filter((c) => suitOf(c) !== trump);
  /** Throw-away: lowest card of the shortest plain suit (works towards a void), keeping trumps. */
  const discard = () => {
    if (!plain.length) return cheap(cards);
    const bySuit = SUITS.map((su) => plain.filter((c) => suitOf(c) === su)).filter((xs) => xs.length);
    bySuit.sort((a, b) => a.length - b.length || strength(cheap(a)) - strength(cheap(b)));
    // Don't bare a boss card just to shorten a suit.
    const pick = bySuit.find((xs) => !(xs.length === 1 && memBoss(m, xs[0]))) ?? bySuit[0];
    return cheap(pick);
  };

  if (s.trick.length === 0) {
    const bidderSide = s.high !== null && team(s.high.seat) === team(seat);
    const trumps = cards.filter((c) => suitOf(c) === trump);
    const oppTrumps = opponentsMayHaveTrumps(m);
    // Draw the opponents' trumps with a boss trump while they may still have some.
    if (bidderSide && oppTrumps && trumps.length >= 3) {
      const boss = trumps.find((c) => memBoss(m, c));
      if (boss) return boss;
    }
    // Cash plain winners nobody can beat or ruff.
    const sure = plain.filter((c) => memBoss(m, c) && secureAgainstLater(m, c, []));
    if (sure.length) return dear(sure);
    // Give partner a ruff.
    const ruffLead = plain.filter((c) => goodLeadForPartnerRuff(m, suitOf(c)));
    if (ruffLead.length) return cheap(ruffLead);
    // Opponents out of trumps: our trumps are winners too.
    if (!oppTrumps && trumps.length && trumps.some((c) => memBoss(m, c))) return trumps.find((c) => memBoss(m, c))!;
    return plain.length ? discard() : cheap(cards);
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick, trump)];
  const last = s.trick.length === 3;
  const mateWinning = team(w.seat) === team(seat);
  if (mateWinning && (last || memBoss(m, w.card) || suitOf(w.card) === trump || secureAgainstLater(m, w.card, s.trick))) {
    return suitOf(cards[0]) === led ? cheap(cards) : discard();
  }
  const winners = cards.filter((c) => beats(c, w.card, led, trump));
  if (winners.length) {
    const ordered = winners.slice().sort((a, b) => tcost(a, trump) - tcost(b, trump));
    if (last) return ordered[0];
    // Ruff with the cheapest trump (chasing a possible overruff with a big trump costs more than it
    // saves); in the led suit only play a winner the later opponents can't beat or ruff.
    const secure = suitOf(ordered[0]) === trump ? ordered[0] : ordered.find((c) => secureAgainstLater(m, c, s.trick));
    if (secure) return secure;
    // Ruff anyway when the opponents are winning: a cheap trump may still hold.
    if (!mateWinning && suitOf(ordered[0]) === trump && led !== trump) return ordered[0];
  }
  return suitOf(cards[0]) === led ? cheap(cards) : discard();
}

export function tarneebBot(s: TarneebState, seat: number, level: BotLevel = 'normal'): TarneebAction {
  const legal = tarneebEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'bidding':
      return chooseBid(s, seat, legal);
    case 'trump':
      return { type: 'trump', suit: bestContract(s.hands[seat], s.config.noTrump).suit };
    case 'playing':
      return { type: 'play', card: level === 'easy' ? choosePlay(s, seat) : choosePlaySmart(s, seat) };
    default:
      return legal[0];
  }
}

export function tarneebBotDelay(s: TarneebState): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'bidding' || s.phase === 'trump') return 800;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
