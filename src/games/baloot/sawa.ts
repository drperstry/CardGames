import { removeCard, suitOf, type Card, type Suit } from '../../engine/cards';
import { isTrump, legalPlays, nextSeat, partnerOf, strength, winningIndex, type Mode, type Play } from './rules';

/**
 * Sawa (سوا): a player on lead shows their hand and claims that their cards take
 * every remaining trick. The claim holds if, playing by the rules, the claimer
 * can win every remaining trick themself no matter what the opponents play
 * (the partner cooperates). See docs/rules/baloot.md § Sawa.
 */
export interface SawaPosition {
  hands: readonly (readonly Card[])[];
  claimer: number;
  mode: Mode;
  trump: Suit | null;
  locked: boolean;
  /** Cards already played in completed tricks. */
  played: readonly Card[];
}

const NODE_BUDGET = 400_000;

class BudgetExceeded extends Error {}

/** Does the claimer win every remaining trick against any defence? */
export function sawaHolds(pos: SawaPosition): boolean {
  if (pos.hands[pos.claimer].length === 0) return false;
  if (sawaObvious(pos)) return true;
  try {
    return search(pos);
  } catch (e) {
    if (e instanceof BudgetExceeded) return false;
    throw e;
  }
}

/**
 * The card the claimer should lead next so that the claim stays good
 * (null if the claim does not hold).
 */
export function sawaLead(pos: SawaPosition): Card | null {
  for (const c of leadOptions(pos)) {
    try {
      if (trickHolds(withPlay(pos, pos.claimer, c), [{ seat: pos.claimer, card: c }], { n: 0 })) return c;
    } catch (e) {
      if (!(e instanceof BudgetExceeded)) throw e;
    }
  }
  return null;
}

/** Next lead for a claim that holds: draw outstanding trumps first when the quick test applies. */
export function sawaNextLead(pos: SawaPosition): Card | null {
  if (sawaObvious(pos)) {
    const mine = legalPlays(ctx(pos, pos.claimer, []));
    const othersTrump = pos.hands.some((h, i) => i !== pos.claimer && h.some((c) => isTrump(c, pos.mode, pos.trump)));
    const trumps = mine.filter((c) => isTrump(c, pos.mode, pos.trump));
    return othersTrump && trumps.length ? trumps[0] : mine[0];
  }
  return sawaLead(pos);
}

/**
 * The partner's card that keeps the claim good, given the cards in the current
 * trick (partner cooperates with the claimer). Falls back to the first legal card.
 */
export function sawaPartnerPlay(pos: SawaPosition, trick: readonly Play[]): Card {
  const p = partnerOf(pos.claimer);
  const opts = legalPlays(ctx(pos, p, trick));
  for (const c of opts) {
    const next = [...trick, { seat: p, card: c }];
    try {
      if (trickHolds(withPlay(pos, p, c), next, { n: 0 })) return c;
    } catch (e) {
      if (!(e instanceof BudgetExceeded)) throw e;
    }
  }
  return opts[0];
}

function ctx(pos: SawaPosition, seat: number, trick: readonly Play[]) {
  return { hand: pos.hands[seat], plays: trick, seat, mode: pos.mode, trump: pos.trump, locked: pos.locked, played: pos.played };
}

function leadOptions(pos: SawaPosition): Card[] {
  return legalPlays(ctx(pos, pos.claimer, []));
}

function withPlay(pos: SawaPosition, seat: number, card: Card): SawaPosition {
  return { ...pos, hands: pos.hands.map((h, i) => (i === seat ? removeCard(h, card) : h)) };
}

function key(pos: SawaPosition): string {
  return pos.hands.map((h) => h.slice().sort().join('')).join('|');
}

function search(pos: SawaPosition): boolean {
  const memo = new Map<string, boolean>();
  const budget = { n: 0 };
  const sweep = (p: SawaPosition): boolean => {
    if (p.hands[p.claimer].length === 0) return true;
    const k = key(p);
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    const ok = legalPlays(ctx(p, p.claimer, [])).some((c) =>
      trickHolds(withPlay(p, p.claimer, c), [{ seat: p.claimer, card: c }], budget, sweep),
    );
    memo.set(k, ok);
    return ok;
  };
  return sweep(pos);
}

/** Within a trick: partner exists-choice, opponents for-all. */
function trickHolds(
  pos: SawaPosition,
  trick: readonly Play[],
  budget: { n: number },
  sweep?: (p: SawaPosition) => boolean,
): boolean {
  if (++budget.n > NODE_BUDGET) throw new BudgetExceeded();
  if (trick.length === 4) {
    if (trick[winningIndex(trick, pos.mode, pos.trump)].seat !== pos.claimer) return false;
    const next: SawaPosition = { ...pos, played: [...pos.played, ...trick.map((t) => t.card)] };
    return sweep ? sweep(next) : search(next);
  }
  const seat = nextSeat(trick[trick.length - 1].seat);
  const opts = legalPlays(ctx(pos, seat, trick));
  const go = (c: Card) => trickHolds(withPlay(pos, seat, c), [...trick, { seat, card: c }], budget, sweep);
  return seat === partnerOf(pos.claimer) ? opts.some(go) : opts.every(go);
}

/**
 * Cheap sufficient test: every claimer card is above every outstanding card of
 * its suit, and in Hokum the claimer can draw all outstanding trumps first.
 */
function sawaObvious(pos: SawaPosition): boolean {
  const mine = pos.hands[pos.claimer];
  const others = pos.hands.flatMap((h, i) => (i === pos.claimer ? [] : h));
  return claimIsSafe(mine, others, pos.mode, pos.trump, pos.locked);
}

/**
 * Sawa test from one player's knowledge: `outstanding` = every card not yet played
 * and not in `mine`. True only when the claim holds however those cards are split.
 */
export function claimIsSafe(mine: readonly Card[], outstanding: readonly Card[], mode: Mode, trump: Suit | null, locked: boolean): boolean {
  if (mine.length === 0) return false;
  for (const c of mine) {
    const s = suitOf(c);
    const st = strength(c, mode, trump);
    if (outstanding.some((o) => suitOf(o) === s && strength(o, mode, trump) > st)) return false;
  }
  if (mode === 'sun') return true;
  const myTrumps = mine.filter((c) => isTrump(c, mode, trump)).length;
  const outTrumps = outstanding.filter((c) => isTrump(c, mode, trump)).length;
  if (outTrumps === 0) return true;
  if (myTrumps === mine.length) return true;
  // Must draw trumps first, which a locked double forbids while holding side suits.
  if (locked) return false;
  return myTrumps >= outTrumps;
}
