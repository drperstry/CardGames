import { rankOf, suitOf, type Card, type Rank, type Suit } from '../../engine/cards';

export type Mode = 'sun' | 'hokum';

export const BALOOT_RANKS: readonly Rank[] = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

/** Trick strength order, high → low. */
const PLAIN_ORDER: readonly Rank[] = ['A', 'T', 'K', 'Q', 'J', '9', '8', '7'];
const TRUMP_ORDER: readonly Rank[] = ['J', '9', 'A', 'T', 'K', 'Q', '8', '7'];
/** Sequence order for projects, high → low. */
export const SEQ_ORDER: readonly Rank[] = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7'];

const PLAIN_POINTS: Record<string, number> = { A: 11, T: 10, K: 4, Q: 3, J: 2, '9': 0, '8': 0, '7': 0 };
const TRUMP_POINTS: Record<string, number> = { J: 20, '9': 14, A: 11, T: 10, K: 4, Q: 3, '8': 0, '7': 0 };

export const team = (seat: number) => seat % 2;
export const partnerOf = (seat: number) => (seat + 2) % 4;
export const nextSeat = (seat: number) => (seat + 1) % 4;
/** Position in rotation starting from the dealer's right (P1 = 0 … dealer = 3). */
export const posFrom = (dealer: number, seat: number) => (seat - dealer - 1 + 8) % 4;

export function isTrump(card: Card, mode: Mode, trump: Suit | null): boolean {
  return mode === 'hokum' && suitOf(card) === trump;
}

export function cardPoints(card: Card, mode: Mode, trump: Suit | null): number {
  return isTrump(card, mode, trump) ? TRUMP_POINTS[rankOf(card)] : PLAIN_POINTS[rankOf(card)];
}

/** Higher = stronger within its own suit category. */
export function strength(card: Card, mode: Mode, trump: Suit | null): number {
  const order = isTrump(card, mode, trump) ? TRUMP_ORDER : PLAIN_ORDER;
  return 8 - order.indexOf(rankOf(card));
}

export interface Play {
  seat: number;
  card: Card;
}

/** Index into `plays` of the currently winning card. */
export function winningIndex(plays: readonly Play[], mode: Mode, trump: Suit | null): number {
  if (plays.length === 0) return -1;
  const led = suitOf(plays[0].card);
  let best = 0;
  for (let i = 1; i < plays.length; i++) {
    if (beats(plays[i].card, plays[best].card, led, mode, trump)) best = i;
  }
  return best;
}

/** Does `a` beat the currently winning card `b` given the led suit? */
export function beats(a: Card, b: Card, led: Suit, mode: Mode, trump: Suit | null): boolean {
  const at = isTrump(a, mode, trump);
  const bt = isTrump(b, mode, trump);
  if (at && !bt) return true;
  if (!at && bt) return false;
  if (at && bt) return strength(a, mode, trump) > strength(b, mode, trump);
  if (suitOf(a) !== led) return false;
  if (suitOf(b) !== led) return true;
  return strength(a, mode, trump) > strength(b, mode, trump);
}

export interface PlayContext {
  hand: readonly Card[];
  plays: readonly Play[]; // cards already in the current trick
  seat: number;
  mode: Mode;
  trump: Suit | null;
  /** Locked double: trumps may not be led unless the hand is all trumps. */
  locked: boolean;
  /** Cards already played in earlier tricks (for Ekka detection). */
  played: readonly Card[];
}

/** Is `card` the highest unplayed card of its suit (Ace or "Ekka")? */
export function isHighestRemaining(card: Card, ctx: Pick<PlayContext, 'mode' | 'trump' | 'played'>, alsoPlayed: readonly Card[] = []) {
  const s = suitOf(card);
  const gone = new Set([...ctx.played, ...alsoPlayed]);
  const st = strength(card, ctx.mode, ctx.trump);
  for (const r of BALOOT_RANKS) {
    const c = `${r}${s}` as Card;
    if (c === card || gone.has(c)) continue;
    if (strength(c, ctx.mode, ctx.trump) > st) return false;
  }
  return true;
}

/** All cards the player may legally play. */
export function legalPlays(ctx: PlayContext): Card[] {
  const { hand, plays, mode, trump, seat } = ctx;
  if (plays.length === 0) {
    if (mode === 'hokum' && ctx.locked) {
      const nonTrump = hand.filter((c) => !isTrump(c, mode, trump));
      return nonTrump.length ? nonTrump : hand.slice();
    }
    return hand.slice();
  }
  const led = suitOf(plays[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  const wi = winningIndex(plays, mode, trump);
  const winner = plays[wi];
  const partnerWinning = team(winner.seat) === team(seat);

  if (mode === 'sun') return follow.length ? follow : hand.slice();

  const trumps = hand.filter((c) => isTrump(c, mode, trump));
  const overTrumps = (target: Card) => trumps.filter((c) => strength(c, mode, trump) > strength(target, mode, trump));

  if (follow.length) {
    // Trump led: must beat an opponent's winning trump when able.
    if (led === trump && !partnerWinning) {
      const over = overTrumps(winner.card);
      return over.length ? over : follow;
    }
    return follow;
  }

  // Void in led suit.
  if (!trumps.length) return hand.slice();

  if (partnerWinning) {
    // Third hand must still trump if the leader-partner's card is not an Ace / Ekka.
    const thirdHand = plays.length === 2 && wi === 0;
    if (thirdHand && !isTrump(winner.card, mode, trump)) {
      const leadWasBoss = isHighestRemaining(plays[0].card, ctx);
      if (!leadWasBoss) return trumps;
    }
    return hand.slice();
  }

  // Opponent winning: must trump, overtrumping if their card is a trump.
  if (isTrump(winner.card, mode, trump)) {
    const over = overTrumps(winner.card);
    return over.length ? over : hand.slice();
  }
  return trumps;
}

// ───────────────────────── Cheat types ─────────────────────────

/**
 * The ways a play can break the rules, as players call them out at the table:
 * - revoke:      did not follow the led suit while holding it
 * - noTrump:     void in the led suit, had to trump, discarded instead
 * - noOvertrump: had to beat a winning trump (by following a trump lead or cutting) and didn't
 * - lockedLead:  led a trump in a locked double while holding other suits
 */
export type CheatKind = 'revoke' | 'noTrump' | 'noOvertrump' | 'lockedLead';
export const CHEAT_KINDS: readonly CheatKind[] = ['revoke', 'noTrump', 'noOvertrump', 'lockedLead'];

/** Classify an illegal play (`card` must not be in `legalPlays(ctx)`). */
export function classifyViolation(ctx: PlayContext, card: Card): CheatKind {
  const { hand, plays, mode, trump } = ctx;
  if (plays.length === 0) return 'lockedLead';
  const led = suitOf(plays[0].card);
  const holdsLed = hand.some((c) => suitOf(c) === led);
  if (holdsLed && suitOf(card) !== led) return 'revoke';
  if (suitOf(card) === led) return 'noOvertrump'; // followed a trump lead without beating it
  const winner = plays[winningIndex(plays, mode, trump)];
  if (isTrump(card, mode, trump)) return 'noOvertrump'; // cut, but under an opponent's trump
  return isTrump(winner.card, mode, trump) ? 'noOvertrump' : 'noTrump';
}

/**
 * Which accusations make sense for a play, judging only from what everybody saw
 * (the cards already in the trick when it was played). The UI offers only these.
 */
export function plausibleCheats(
  before: readonly Play[],
  seat: number,
  card: Card,
  mode: Mode,
  trump: Suit | null,
  locked: boolean,
): CheatKind[] {
  if (before.length === 0) return mode === 'hokum' && locked && isTrump(card, mode, trump) ? ['lockedLead'] : [];
  const led = suitOf(before[0].card);
  const winner = before[winningIndex(before, mode, trump)];
  const opponentWinning = team(winner.seat) !== team(seat);
  const winnerTrump = isTrump(winner.card, mode, trump);
  const beat = beats(card, winner.card, led, mode, trump);
  if (suitOf(card) === led) {
    // Following suit is only questionable on a trump lead that failed to beat an opponent.
    return mode === 'hokum' && led === trump && opponentWinning && !beat ? ['noOvertrump'] : [];
  }
  const out: CheatKind[] = ['revoke'];
  if (mode !== 'hokum') return out;
  if (!isTrump(card, mode, trump)) {
    if (!winnerTrump) {
      // Must cut an opponent; the third hand must also cut a partner's non-Ace lead.
      const thirdHandRule = !opponentWinning && before.length === 2 && winningIndex(before, mode, trump) === 0;
      if (opponentWinning || thirdHandRule) out.push('noTrump');
    } else if (opponentWinning) out.push('noOvertrump');
  } else if (winnerTrump && opponentWinning && !beat) out.push('noOvertrump');
  return out;
}
