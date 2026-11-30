import type { Rank } from '../../engine/cards';
import { checkBatch, ctxOf, minKeep, openingNeeded, type HandAction, type HandState } from './engine';
import { isWild, layoffResult, meldValue, natural, numRank, penalty, rankNum, swapResult, formMeld, type HCard, type MeldSpec, type WildCtx } from './melds';

/**
 * Hand bot: finds the best way to meld its cards (exact search over subsets), opens as soon as it can,
 * then lays off, exchanges wilds and discards the card least likely to join a meld.
 */

export interface Partition {
  melds: MeldSpec[];
  /** Opening value of the melds. */
  value: number;
  /** Penalty points the melds take out of the hand. */
  saved: number;
  /** Cards left over. */
  left: HCard[];
}

/**
 * Best set of disjoint melds among `cards`. `objective` 'value' maximises opening value (to reach the
 * minimum); 'saved' maximises the penalty points removed from the hand.
 */
export function bestPartition(cards: readonly HCard[], ctx: WildCtx, aceLowOne: boolean, objective: 'value' | 'saved' = 'saved'): Partition {
  // Naturals first so the lowest remaining card is a natural while any are left.
  const order = cards.slice().sort((a, b) => Number(isWild(a, ctx)) - Number(isWild(b, ctx)));
  const n = order.length;
  const wildIdx = order.map((c, i) => (isWild(c, ctx) ? i : -1)).filter((i) => i >= 0);
  const nat = order.map((c) => (isWild(c, ctx) ? null : natural(c, ctx)));
  const byKey = new Map<string, number[]>();
  nat.forEach((x, i) => {
    if (!x) return;
    const k = x.rank + x.suit;
    byKey.set(k, [...(byKey.get(k) ?? []), i]);
  });
  const pick = (rank: Rank, suit: string, mask: number, exclude: number) => (byKey.get(rank + suit) ?? []).find((i) => i !== exclude && mask & (1 << i)) ?? -1;

  interface Cand {
    mask: number;
    spec: MeldSpec;
    score: number;
    value: number;
    saved: number;
  }
  const makeCand = (idx: number[], wildHigh?: boolean): Cand | null => {
    const spec: MeldSpec = { cards: idx.map((i) => order[i]), ...(wildHigh === false ? { wildHigh: false } : {}) };
    const shape = formMeld(spec.cards, ctx, spec.wildHigh);
    if (!shape) return null;
    const value = meldValue(shape, aceLowOne);
    const saved = spec.cards.reduce((a, c) => a + penalty(c, ctx), 0);
    return { mask: idx.reduce((m, i) => m | (1 << i), 0), spec, value, saved, score: (objective === 'value' ? value : saved) * 100 + idx.length };
  };

  const candidates = (i: number, mask: number): Cand[] => {
    const out: Cand[] = [];
    const me = nat[i]!;
    const wild = wildIdx.find((w) => mask & (1 << w));
    // Groups
    const others = (['S', 'H', 'D', 'C'] as const).filter((s) => s !== me.suit).map((s) => pick(me.rank, s, mask, i)).filter((x) => x >= 0);
    for (let sub = 1; sub < 1 << others.length; sub++) {
      const idx = [i, ...others.filter((_, k) => sub & (1 << k))];
      if (idx.length >= 3) {
        const c = makeCand(idx);
        if (c) out.push(c);
      }
      if (wild !== undefined && idx.length <= 3 && idx.length >= 2) {
        const c = makeCand([...idx, wild]);
        if (c) out.push(c);
      }
    }
    // Runs through this card's position
    const vs = me.rank === 'A' ? [1, 14] : [rankNum(me.rank)];
    for (const v of vs) {
      for (let lo = Math.max(1, v - 12); lo <= v; lo++) {
        const idx: number[] = [];
        let missing = -1;
        let ok = true;
        for (let p = lo; p < v && ok; p++) {
          const j = pick(numRank(p), me.suit, mask, i);
          if (j >= 0) idx.push(j);
          else if (missing < 0) missing = p;
          else ok = false;
        }
        if (!ok) continue;
        idx.push(i);
        for (let hi = v; hi <= Math.min(14, lo + 12); hi++) {
          if (lo === 1 && hi === 14) break;
          if (hi > v) {
            const j = pick(numRank(hi), me.suit, mask, i);
            if (j >= 0) idx.push(j);
            else if (missing < 0) missing = hi;
            else break;
          }
          if (hi - lo + 1 < 3) continue;
          if (missing < 0) {
            const c = makeCand(idx.slice());
            if (c) out.push(c);
          } else if (wild !== undefined) {
            const c = makeCand([...idx, wild], missing !== lo);
            if (c) out.push(c);
          }
        }
      }
    }
    return out;
  };

  const memo = new Map<number, { score: number; take: Cand | null }>();
  const best = (mask: number): number => {
    if (!mask) return 0;
    const hit = memo.get(mask);
    if (hit) return hit.score;
    let i = 0;
    while (!(mask & (1 << i))) i++;
    if (!nat[i]) {
      memo.set(mask, { score: 0, take: null });
      return 0;
    }
    let bestScore = best(mask & ~(1 << i));
    let take: Cand | null = null;
    for (const c of candidates(i, mask)) {
      const sc = c.score + best(mask & ~c.mask);
      if (sc > bestScore) {
        bestScore = sc;
        take = c;
      }
    }
    memo.set(mask, { score: bestScore, take });
    return bestScore;
  };
  const full = n >= 31 ? -1 : (1 << n) - 1;
  best(full);
  const melds: MeldSpec[] = [];
  let value = 0;
  let saved = 0;
  let mask = full;
  while (mask) {
    let i = 0;
    while (!(mask & (1 << i))) i++;
    const e = memo.get(mask);
    if (e?.take) {
      melds.push(e.take.spec);
      value += e.take.value;
      saved += e.take.saved;
      mask &= ~e.take.mask;
    } else mask &= ~(1 << i);
  }
  const used = new Set(melds.flatMap((m) => m.cards));
  return { melds, value, saved, left: cards.filter((c) => !used.has(c)) };
}

/** Drop melds (smallest first) until at least `keep` cards stay in hand. */
function trimToKeep(p: Partition, handSize: number, keep: number, mustKeepCard?: HCard): MeldSpec[] {
  const melds = p.melds.slice();
  const size = () => handSize - melds.reduce((a, m) => a + m.cards.length, 0);
  while (melds.length && size() < keep) {
    let k = -1;
    for (let j = 0; j < melds.length; j++) {
      if (mustKeepCard && melds[j].cards.includes(mustKeepCard)) continue;
      if (k < 0 || melds[j].cards.length < melds[k].cards.length) k = j;
    }
    if (k < 0) return [];
    melds.splice(k, 1);
  }
  return melds;
}

function batchOk(s: HandState, seat: number, hand: HCard[], melds: MeldSpec[]): boolean {
  try {
    checkBatch(s, seat, hand, melds);
    return true;
  } catch {
    return false;
  }
}

/** How much a card is worth keeping (higher = keep). */
function keepScore(card: HCard, hand: readonly HCard[], ctx: WildCtx, inMeld: Set<HCard>): number {
  if (isWild(card, ctx)) return 1000;
  const me = natural(card, ctx);
  let score = -penalty(card, ctx);
  if (inMeld.has(card)) score += 40;
  const myVs = me.rank === 'A' ? [1, 14] : [rankNum(me.rank)];
  const seen = new Set<string>();
  for (const o of hand) {
    if (o === card || isWild(o, ctx)) continue;
    const x = natural(o, ctx);
    const key = x.rank + x.suit;
    if (seen.has(key)) continue; // a duplicate adds nothing new
    seen.add(key);
    if (x.rank === me.rank && x.suit !== me.suit) score += 12;
    if (x.suit === me.suit && x.rank !== me.rank) {
      const vs = x.rank === 'A' ? [1, 14] : [rankNum(x.rank)];
      const d = Math.min(...myVs.flatMap((a) => vs.map((b) => Math.abs(a - b))));
      if (d === 1) score += 10;
      else if (d === 2) score += 6;
    }
  }
  return score;
}

export function chooseDiscard(s: HandState, seat: number): HCard {
  const ctx = ctxOf(s);
  const hand = s.hands[seat];
  const part = bestPartition(hand, ctx, s.config.aceLowOne, s.opened[seat] ? 'saved' : 'value');
  const inMeld = new Set(part.melds.flatMap((m) => m.cards));
  let bestCard = hand[0];
  let bestScore = Infinity;
  for (const c of hand) {
    const sc = keepScore(c, hand, ctx, inMeld);
    if (sc < bestScore) {
      bestScore = sc;
      bestCard = c;
    }
  }
  return bestCard;
}

export function handBot(s: HandState, seat: number): HandAction {
  if (s.phase === 'roundOver') return { type: 'nextRound' };
  const ctx = ctxOf(s);
  const hand = s.hands[seat];
  const keep = minKeep(s, seat);
  const opened = s.opened[seat];
  const objective = opened ? 'saved' : 'value';

  if (s.step === 'start') return { type: 'discard', card: chooseDiscard(s, seat) };

  if (s.step === 'draw') {
    const top = s.discard[s.discard.length - 1];
    if (top) {
      const withTop = [...hand, top];
      const part = bestPartition(withTop, ctx, s.config.aceLowOne, objective);
      if (part.melds.some((m) => m.cards.includes(top))) {
        let melds = opened ? trimToKeep(part, withTop.length, keep, top) : part.melds;
        if (!opened) {
          const left = withTop.length - melds.reduce((a, m) => a + m.cards.length, 0);
          const goesOut = left === 1 && s.turnsTaken[seat] > 0;
          if (!(left >= keep && (part.value >= openingNeeded(s) || goesOut))) melds = [];
        }
        if (melds.some((m) => m.cards.includes(top))) {
          const st = { ...s, hands: s.hands.map((h, i) => (i === seat ? withTop : h)) };
          if (batchOk(st, seat, withTop, melds)) return { type: 'take', melds };
        }
      }
    }
    return { type: 'draw' };
  }

  // 1. Meld.
  const part = bestPartition(hand, ctx, s.config.aceLowOne, objective);
  if (part.melds.length) {
    if (opened) {
      const melds = trimToKeep(part, hand.length, keep);
      if (melds.length && batchOk(s, seat, hand, melds)) return { type: 'meld', melds };
    } else {
      const goesOut = part.left.length === 1 && s.turnsTaken[seat] > 0;
      if (part.left.length >= keep && (part.value >= openingNeeded(s) || goesOut) && batchOk(s, seat, hand, part.melds)) {
        return { type: 'meld', melds: part.melds };
      }
    }
  }

  if (opened) {
    // 2. Exchange naturals for wilds on the table.
    const naturals = hand.filter((c) => !isWild(c, ctx));
    for (const m of s.melds) {
      for (const c of naturals) if (swapResult(m, [c], ctx)) return { type: 'swap', meld: m.id, cards: [c] };
      for (let a = 0; a < naturals.length; a++)
        for (let b = a + 1; b < naturals.length; b++) if (swapResult(m, [naturals[a], naturals[b]], ctx)) return { type: 'swap', meld: m.id, cards: [naturals[a], naturals[b]] };
    }
    // 3. Lay off (naturals first; a wild only when the hand is nearly empty).
    if (hand.length - 1 >= keep) {
      const order = [...naturals, ...(hand.length <= 3 ? hand.filter((c) => isWild(c, ctx)) : [])];
      for (const c of order) {
        for (const m of s.melds) {
          const r = layoffResult(m, c, ctx);
          if (!r) continue;
          if (r.twoPlusWild && hand.length - 1 !== 1) continue;
          return { type: 'layoff', card: c, meld: m.id };
        }
      }
    }
  }

  // 4. Discard.
  return { type: 'discard', card: chooseDiscard(s, seat) };
}

export function handBotDelay(s: HandState): number {
  if (s.phase !== 'playing') return 1200;
  return s.step === 'draw' ? 800 : 700;
}
