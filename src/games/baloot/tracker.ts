import { suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import type { BalootState } from './engine';
import { BALOOT_RANKS, isTrump, partnerOf, strength, team, type Mode } from './rules';

/**
 * What one seat can know about the cards from the public play plus its own hand,
 * the way a careful real-table player counts cards:
 *  - which cards are still out (not played, not in my hand),
 *  - which suits each player has shown out of (voids),
 *  - how many trumps the opponents might still hold.
 */
export interface CardMemory {
  seat: number;
  mode: Mode;
  trump: Suit | null;
  played: Card[];
  /** Cards nobody has played yet that are not in my hand. */
  outstanding: Card[];
  /** voids[seat] = suits that seat has shown out of. */
  voids: Set<Suit>[];
}

export function cardMemory(s: BalootState, seat: number): CardMemory {
  const c = s.contract!;
  const tricks = [...s.tricks.map((t) => t.plays), ...(s.trick.length ? [s.trick] : [])];
  const played = tricks.flat().map((p) => p.card);
  const gone = new Set<Card>([...played, ...s.hands[seat]]);
  const outstanding = SUITS.flatMap((su) => BALOOT_RANKS.map((r) => `${r}${su}` as Card)).filter((x) => !gone.has(x));
  const voids = [0, 1, 2, 3].map(() => new Set<Suit>());
  for (const plays of tricks) {
    const led = suitOf(plays[0].card);
    for (const p of plays.slice(1)) {
      if (suitOf(p.card) !== led) voids[p.seat].add(led);
    }
  }
  // Everything still out of a suit must be with players who aren't void in it; if nobody else
  // can hold a suit (all out of it), mark every other seat void too.
  for (const su of SUITS) {
    if (!outstanding.some((x) => suitOf(x) === su)) {
      for (let p = 0; p < 4; p++) if (p !== seat) voids[p].add(su);
    }
  }
  return { seat, mode: c.mode, trump: c.trump, played, outstanding, voids };
}

/** Outstanding trumps (cards other players may still hold). */
export function trumpsOut(m: CardMemory): Card[] {
  return m.outstanding.filter((x) => isTrump(x, m.mode, m.trump));
}

/** Could `other` still hold a card of `suit`? */
export function mayHold(m: CardMemory, other: number, suit: Suit): boolean {
  return !m.voids[other].has(suit) && m.outstanding.some((x) => suitOf(x) === suit);
}

/** Could `other` ruff a lead of `suit` (void in it, may still hold trumps)? */
export function mayRuff(m: CardMemory, other: number, suit: Suit): boolean {
  if (m.mode !== 'hokum' || !m.trump || suit === m.trump) return false;
  return m.voids[other].has(suit) && mayHold(m, other, m.trump);
}

export const opponentsOf = (seat: number) => [(seat + 1) % 4, (seat + 3) % 4];

/** Can any opponent still have a trump? */
export function opponentsMayHaveTrumps(m: CardMemory): boolean {
  if (m.mode !== 'hokum' || !m.trump) return false;
  return opponentsOf(m.seat).some((o) => mayHold(m, o, m.trump!));
}

/** Is `card` higher than every outstanding card of its suit? */
export function isBoss(m: CardMemory, card: Card): boolean {
  const su = suitOf(card);
  const st = strength(card, m.mode, m.trump);
  return !m.outstanding.some((x) => suitOf(x) === su && strength(x, m.mode, m.trump) > st);
}

/** Is my partner void in `suit` and still able to trump it? */
export function partnerCanRuff(m: CardMemory, suit: Suit): boolean {
  return mayRuff(m, partnerOf(m.seat), suit);
}

export function sameTeam(a: number, b: number) {
  return team(a) === team(b);
}
