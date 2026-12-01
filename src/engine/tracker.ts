import { buildDeck, rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from './cards';

/**
 * Card counting for 52-card, four-player partnership trick games with a trump suit
 * (Tarneeb, Spades, 400). What a careful real-table player knows from the public play plus
 * their own hand:
 *  - which cards are still out (not played, not in my hand),
 *  - which suits each player has shown out of (voids),
 *  - whether a card can still be beaten or ruffed by the opponents who play after me.
 * Partners sit opposite (seat + 2). Works for either direction of play: "still to play" is
 * simply every seat that hasn't played to the current trick.
 */

export interface TrickPlay {
  seat: number;
  card: Card;
}

export interface TrickMemory {
  seat: number;
  trump: Suit | null;
  hand: readonly Card[];
  played: Set<Card>;
  /** Cards nobody has played yet that are not in my hand. */
  outstanding: Card[];
  /** voids[seat] = suits that seat has shown out of. */
  voids: Set<Suit>[];
  /** Players at the table (4, or 2 for head-to-head games). */
  players: number;
}

const strength = (c: Card) => RANKS.indexOf(rankOf(c));

export function trickMemory(
  hand: readonly Card[],
  tricks: readonly (readonly TrickPlay[])[],
  current: readonly TrickPlay[],
  seat: number,
  trump: Suit | null,
  players = 4,
): TrickMemory {
  const all = current.length ? [...tricks, current] : tricks;
  const played = new Set<Card>(all.flatMap((t) => t.map((p) => p.card)));
  const mine = new Set(hand);
  const outstanding = buildDeck().filter((c) => !played.has(c) && !mine.has(c));
  const voids = Array.from({ length: players }, () => new Set<Suit>());
  for (const plays of all) {
    if (!plays.length) continue;
    const led = suitOf(plays[0].card);
    for (const p of plays.slice(1)) if (suitOf(p.card) !== led) voids[p.seat].add(led);
  }
  // A suit with nothing left outside my hand is a void for everyone else.
  for (const su of SUITS) {
    if (!outstanding.some((c) => suitOf(c) === su)) for (let p = 0; p < players; p++) if (p !== seat) voids[p].add(su);
  }
  return { seat, trump, hand, played, outstanding, voids, players };
}

export const partnerOf = (seat: number) => (seat + 2) % 4;
export const isOpponent = (a: number, b: number) => a % 2 !== b % 2;
const seatsOf = (m: TrickMemory) => Array.from({ length: m.players }, (_x, i) => i);

/** Could `other` still hold a card of `suit`? */
export function mayHold(m: TrickMemory, other: number, suit: Suit): boolean {
  return !m.voids[other].has(suit) && m.outstanding.some((c) => suitOf(c) === suit);
}

/** Could `other` ruff a lead of `suit` (shown void in it and may still hold a trump)? */
export function mayRuff(m: TrickMemory, other: number, suit: Suit): boolean {
  if (!m.trump || suit === m.trump) return false;
  return m.voids[other].has(suit) && mayHold(m, other, m.trump);
}

/** Can any opponent still hold a trump? */
export function opponentsMayHaveTrumps(m: TrickMemory): boolean {
  if (!m.trump) return false;
  return seatsOf(m).some((o) => isOpponent(o, m.seat) && mayHold(m, o, m.trump!));
}

/** Is `card` higher than every outstanding card of its suit? */
export function isBoss(m: TrickMemory, card: Card): boolean {
  const su = suitOf(card);
  const st = strength(card);
  return !m.outstanding.some((c) => suitOf(c) === su && strength(c) > st);
}

/** Seats that haven't played to the current trick yet (excluding me). */
export function stillToPlay(m: TrickMemory, trick: readonly TrickPlay[]): number[] {
  return seatsOf(m).filter((p) => p !== m.seat && !trick.some((x) => x.seat === p));
}

/**
 * Would `card`, played now to `trick`, be certain to hold against every opponent still to play?
 * (Ignores whether it beats the cards already on the table — check that separately.)
 */
export function secureAgainstLater(m: TrickMemory, card: Card, trick: readonly TrickPlay[]): boolean {
  const led = trick.length ? suitOf(trick[0].card) : suitOf(card);
  const su = suitOf(card);
  const st = strength(card);
  const higherOut = (suit: Suit, above: number) => m.outstanding.some((c) => suitOf(c) === suit && strength(c) > above);
  for (const o of stillToPlay(m, trick)) {
    if (!isOpponent(o, m.seat)) continue;
    if (su === m.trump) {
      // A trump can only be beaten by a higher trump — from someone who follows a trump lead or is void in the led suit.
      if ((led === m.trump || m.voids[o].has(led)) && !m.voids[o].has(m.trump) && higherOut(m.trump, st)) return false;
    } else if (su === led) {
      if (mayHold(m, o, led) && higherOut(led, st)) return false;
      if (mayRuff(m, o, led)) return false;
    } else {
      return false; // a discard never wins
    }
  }
  return true;
}

/** Is my partner void in `suit` and possibly holding trumps, while no opponent is known to be able to overruff? */
export function goodLeadForPartnerRuff(m: TrickMemory, suit: Suit): boolean {
  if (!m.trump || suit === m.trump || m.players < 4) return false;
  if (!mayRuff(m, partnerOf(m.seat), suit)) return false;
  return !seatsOf(m).some((o) => isOpponent(o, m.seat) && mayRuff(m, o, suit));
}
