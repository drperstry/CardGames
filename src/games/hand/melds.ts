import type { Rank, Suit } from '../../engine/cards';

/**
 * Card handling for Hand (هند), played with two 52-card packs plus two jokers.
 * Physical cards carry a copy digit so the two identical cards stay distinct:
 * "AS0" / "AS1" (ace of spades from either pack), "JK0" / "JK1" (the jokers).
 */
export type HCard = string;

export interface WildCtx {
  /**
   * Suit whose aces are wild (the indicator's suit) — the jokers then act as natural aces of that suit.
   * null: the jokers are the wild cards and every ace is natural (indicator was an ace, or the jokers-only house rule).
   */
  wildSuit: Suit | null;
}

export const isJoker = (c: HCard) => c.startsWith('JK');
export const rankChar = (c: HCard) => c[0] as Rank;
export const suitChar = (c: HCard) => c[1] as Suit;

export function isWild(c: HCard, ctx: WildCtx): boolean {
  if (ctx.wildSuit === null) return isJoker(c);
  return !isJoker(c) && c[0] === 'A' && c[1] === ctx.wildSuit;
}

/** Natural identity of a non-wild card (a non-wild joker is a natural ace of the indicator suit). */
export function natural(c: HCard, ctx: WildCtx): { rank: Rank; suit: Suit } {
  if (isJoker(c)) return { rank: 'A', suit: ctx.wildSuit as Suit };
  return { rank: rankChar(c), suit: suitChar(c) };
}

const RANK_NUM: Record<Rank, number> = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
const NUM_RANK: Record<number, Rank> = { 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: 'T', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankNum = (r: Rank) => RANK_NUM[r];
export const numRank = (n: number) => NUM_RANK[n];

/** Value of a rank position in a meld (opening count): A 11 (1 when low and `aceLowOne`), courts 10, pips face value. */
export function positionValue(n: number, aceLowOne = false): number {
  if (n === 1) return aceLowOne ? 1 : 11;
  if (n === 14) return 11;
  if (n >= 10) return 10;
  return n;
}

/** Penalty for a card left in hand at the end: wild 15, ace 11, courts and tens 10, pips face value. */
export function penalty(c: HCard, ctx: WildCtx): number {
  if (isWild(c, ctx)) return 15;
  return positionValue(rankNum(natural(c, ctx).rank));
}

export interface Meld {
  id: number;
  owner: number;
  kind: 'run' | 'group';
  /** Runs: in position order, low → high (a wild sits in the position it stands for). Groups: any order. */
  cards: HCard[];
  /** Run suit. */
  suit?: Suit;
  /** Run: rank number of the first position (1 = ace low … 14 = ace high). */
  low?: number;
  /** Group rank. */
  rank?: Rank;
}

export type MeldShape = Omit<Meld, 'id' | 'owner'>;

export interface MeldSpec {
  cards: HCard[];
  /** A run whose wild could go at either end: true/undefined = high end, false = low end. */
  wildHigh?: boolean;
}

export const runHigh = (m: Pick<Meld, 'low' | 'cards'>) => (m.low as number) + m.cards.length - 1;

/** Opening value of a meld: every card (a wild counts as the card it stands for). */
export function meldValue(m: MeldShape, aceLowOne = false): number {
  if (m.kind === 'group') return positionValue(rankNum(m.rank as Rank)) * m.cards.length;
  let v = 0;
  for (let i = 0; i < m.cards.length; i++) v += positionValue((m.low as number) + i, aceLowOne);
  return v;
}

/** Validate a new meld: a run of 3+ in one suit or a group of 3–4 equal ranks in different suits, at most one wild. */
export function formMeld(cards: readonly HCard[], ctx: WildCtx, wildHigh?: boolean): MeldShape | null {
  if (cards.length < 3 || new Set(cards).size !== cards.length) return null;
  const wilds = cards.filter((c) => isWild(c, ctx));
  if (wilds.length > 1) return null;
  const nats = cards.filter((c) => !isWild(c, ctx)).map((c) => ({ c, ...natural(c, ctx) }));
  if (nats.length < 2) return null;

  // Group
  if (nats.every((n) => n.rank === nats[0].rank)) {
    if (cards.length > 4) return null;
    if (new Set(nats.map((n) => n.suit)).size !== nats.length) return null;
    return { kind: 'group', rank: nats[0].rank, cards: [...nats.map((n) => n.c), ...wilds] };
  }

  // Run
  if (!nats.every((n) => n.suit === nats[0].suit)) return null;
  for (const aceLow of [false, true]) {
    const nums = nats.map((n) => (n.rank === 'A' ? (aceLow ? 1 : 14) : rankNum(n.rank)));
    if (new Set(nums).size !== nums.length) continue;
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const gaps = max - min + 1 - nums.length;
    if (gaps > wilds.length) continue;
    let low = min;
    let high = max;
    if (gaps === 0 && wilds.length === 1) {
      const canHigh = max + 1 <= 14 && !(min === 1 && max + 1 === 14);
      const canLow = min - 1 >= 1 && !(max === 14 && min - 1 === 1);
      if (canHigh && (wildHigh !== false || !canLow)) high = max + 1;
      else if (canLow) low = min - 1;
      else continue;
    }
    if (high - low + 1 > 13) continue;
    const slots: (HCard | null)[] = Array.from({ length: high - low + 1 }, () => null);
    nats.forEach((n, i) => (slots[nums[i] - low] = n.c));
    const empty = slots.findIndex((x) => x === null);
    if (empty >= 0) slots[empty] = wilds[0];
    return { kind: 'run', suit: nats[0].suit, low, cards: slots as HCard[] };
  }
  return null;
}

export const wildIndex = (m: Pick<Meld, 'cards'>, ctx: WildCtx) => m.cards.findIndex((c) => isWild(c, ctx));

/**
 * Lay off one card on a meld. Returns the new meld, or null if it doesn't fit.
 * `twoPlusWild`: the card completes a group of two equal cards and a wild — allowed only when going out.
 */
export function layoffResult(m: Meld, card: HCard, ctx: WildCtx, end?: 'low' | 'high'): { meld: Meld; twoPlusWild: boolean } | null {
  const wild = isWild(card, ctx);
  if (m.kind === 'group') {
    if (m.cards.length >= 4) return null;
    const hasWild = wildIndex(m, ctx) >= 0;
    if (wild) return hasWild ? null : { meld: { ...m, cards: [...m.cards, card] }, twoPlusWild: false };
    const n = natural(card, ctx);
    if (n.rank !== m.rank) return null;
    const suits = m.cards.filter((c) => !isWild(c, ctx)).map((c) => natural(c, ctx).suit);
    if (suits.includes(n.suit)) return null;
    return { meld: { ...m, cards: [...m.cards, card] }, twoPlusWild: hasWild && suits.length === 2 };
  }
  const low = m.low as number;
  const high = runHigh(m);
  if (m.cards.length >= 13) return null;
  const canHigh = high + 1 <= 14 && !(low === 1 && high + 1 === 14);
  const canLow = low - 1 >= 1 && !(high === 14 && low - 1 === 1);
  let atHigh: boolean | null = null;
  if (wild) {
    if (wildIndex(m, ctx) >= 0) return null;
    if (canHigh && end !== 'low') atHigh = true;
    else if (canLow && end !== 'high') atHigh = false;
  } else {
    const n = natural(card, ctx);
    if (n.suit !== m.suit) return null;
    const fitsHigh = canHigh && (n.rank === 'A' ? high + 1 === 14 : rankNum(n.rank) === high + 1);
    const fitsLow = canLow && (n.rank === 'A' ? low - 1 === 1 : rankNum(n.rank) === low - 1);
    if (fitsHigh && end !== 'low') atHigh = true;
    else if (fitsLow && end !== 'high') atHigh = false;
  }
  if (atHigh === null) return null;
  const meld = atHigh ? { ...m, cards: [...m.cards, card] } : { ...m, low: low - 1, cards: [card, ...m.cards] };
  return { meld, twoPlusWild: false };
}

/**
 * Exchange natural card(s) from hand for the wild in a meld (pagat): in a run, the card the wild stands for;
 * in a group of three equal cards and a wild, the missing suit; in a group of two equal cards and a wild,
 * both missing cards at once.
 */
export function swapResult(m: Meld, given: readonly HCard[], ctx: WildCtx): { meld: Meld; wild: HCard } | null {
  const wi = wildIndex(m, ctx);
  if (wi < 0 || !given.length || given.some((c) => isWild(c, ctx)) || new Set(given).size !== given.length) return null;
  const wild = m.cards[wi];
  if (m.kind === 'run') {
    if (given.length !== 1) return null;
    const n = natural(given[0], ctx);
    if (n.suit !== m.suit || n.rank !== numRank((m.low as number) + wi)) return null;
    const cards = m.cards.slice();
    cards[wi] = given[0];
    return { meld: { ...m, cards }, wild };
  }
  const nats = m.cards.filter((_, i) => i !== wi);
  const missing = (['S', 'H', 'D', 'C'] as Suit[]).filter((s) => !nats.some((c) => natural(c, ctx).suit === s));
  if (given.length !== 4 - nats.length) return null;
  const gs = given.map((c) => natural(c, ctx));
  if (gs.some((g) => g.rank !== m.rank)) return null;
  const gSuits = gs.map((g) => g.suit).sort();
  if (gSuits.join() !== missing.slice().sort().join()) return null;
  return { meld: { ...m, cards: [...nats, ...given] }, wild };
}

/** The card a meld's wild stands for, when it is fixed (runs, and groups of three naturals + wild). */
export function wildStandsFor(m: Meld, ctx: WildCtx): { rank: Rank; suit: Suit | null } | null {
  const wi = wildIndex(m, ctx);
  if (wi < 0) return null;
  if (m.kind === 'run') return { rank: numRank((m.low as number) + wi), suit: m.suit as Suit };
  const nats = m.cards.filter((_, i) => i !== wi);
  const missing = (['S', 'H', 'D', 'C'] as Suit[]).filter((s) => !nats.some((c) => natural(c, ctx).suit === s));
  return { rank: m.rank as Rank, suit: missing.length === 1 ? missing[0] : null };
}
