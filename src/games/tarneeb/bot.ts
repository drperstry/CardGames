import { rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { goodLeadForPartnerRuff, isBoss as memBoss, opponentsMayHaveTrumps, secureAgainstLater, trickMemory } from '../../engine/tracker';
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

export type BotLevel = 'easy' | 'normal';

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
  const trump = s.trump;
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
      return { type: 'trump', suit: bestTrump(s.hands[seat]).suit };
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
