import { rankOf, suitOf, SUITS, type Card, type Rank, type Suit } from '../../engine/cards';
import { posFrom, SEQ_ORDER, type Mode } from './rules';

export type ProjectKind = 'sira' | 'fifty' | 'hundred' | 'fourHundred';

export interface Project {
  kind: ProjectKind;
  cards: Card[];
  /** 'seq' = run in one suit, 'set' = four of a kind. */
  shape: 'seq' | 'set';
  /** Highest card by sequence order (A K Q J 10 9 8 7); used for tie-breaks. */
  top: Rank;
}

const VALUES: Record<Mode, Record<ProjectKind, number>> = {
  sun: { sira: 4, fifty: 10, hundred: 20, fourHundred: 40 },
  hokum: { sira: 2, fifty: 5, hundred: 10, fourHundred: 0 },
};

export const BALOOT_POINTS = 2;

export function projectValue(p: Project, mode: Mode): number {
  return VALUES[mode][p.kind];
}

const seqIdx = (r: Rank) => SEQ_ORDER.indexOf(r);

/** All candidate projects a hand could declare (overlapping candidates included). */
export function candidateProjects(hand: readonly Card[], mode: Mode): Project[] {
  const out: Project[] = [];
  // Sequences: every contiguous window of length ≥3 inside each maximal run.
  for (const s of SUITS) {
    const idx = hand
      .filter((c) => suitOf(c) === s)
      .map((c) => seqIdx(rankOf(c)))
      .sort((a, b) => a - b);
    let runStart = 0;
    for (let i = 1; i <= idx.length; i++) {
      if (i < idx.length && idx[i] === idx[i - 1] + 1) continue;
      const run = idx.slice(runStart, i);
      for (let a = 0; a < run.length; a++) {
        for (let b = a + 3; b <= run.length; b++) {
          const w = run.slice(a, b);
          const len = w.length;
          out.push({
            kind: len >= 5 ? 'hundred' : len === 4 ? 'fifty' : 'sira',
            shape: 'seq',
            cards: w.map((k) => `${SEQ_ORDER[k]}${s}` as Card),
            top: SEQ_ORDER[w[0]],
          });
        }
      }
      runStart = i;
    }
  }
  // Four of a kind.
  const setRanks: Rank[] = ['A', 'K', 'Q', 'J', 'T']; // sets of 9/8/7 are worthless
  for (const r of setRanks) {
    const cards = hand.filter((c) => rankOf(c) === r);
    if (cards.length === 4) {
      const kind: ProjectKind = r === 'A' && mode === 'sun' ? 'fourHundred' : 'hundred';
      out.push({ kind, shape: 'set', cards: cards.slice().sort(), top: r });
    }
  }
  return out.filter((p) => projectValue(p, mode) > 0);
}

/** Compare two projects: >0 if a is stronger. Seat tie-break is applied by the caller. */
export function compareProjects(a: Project, b: Project, mode: Mode): number {
  const dv = projectValue(a, mode) - projectValue(b, mode);
  if (dv) return dv;
  if (a.shape !== b.shape) return a.shape === 'set' ? 1 : -1;
  return seqIdx(b.top) - seqIdx(a.top); // lower index = higher card
}

/**
 * Best declaration for a hand: at most two projects with no shared card,
 * maximizing total value, then strength of the best project.
 */
export function bestProjects(hand: readonly Card[], mode: Mode): Project[] {
  const cands = candidateProjects(hand, mode);
  let best: Project[] = [];
  let bestScore = -1;
  const score = (ps: Project[]) => ps.reduce((n, p) => n + projectValue(p, mode), 0);
  const better = (ps: Project[]) => {
    const sc = score(ps);
    if (sc !== bestScore) return sc > bestScore;
    const top = (x: Project[]) => x.slice().sort((p, q) => compareProjects(q, p, mode))[0];
    return best.length > 0 && ps.length > 0 && compareProjects(top(ps), top(best), mode) > 0;
  };
  const consider = (ps: Project[]) => {
    if (better(ps)) {
      best = ps;
      bestScore = score(ps);
    }
  };
  consider([]);
  for (let i = 0; i < cands.length; i++) {
    consider([cands[i]]);
    for (let j = i + 1; j < cands.length; j++) {
      const a = cands[i];
      const b = cands[j];
      if (a.cards.some((c) => b.cards.includes(c))) continue;
      consider([a, b]);
    }
  }
  return best.sort((p, q) => compareProjects(q, p, mode));
}

export interface Declaration {
  seat: number;
  projects: Project[];
}

/**
 * Decide which team's projects score. Returns the winning team (0/1) or null if none declared.
 * Ties on project strength go to the seat earliest in rotation from the dealer's right.
 */
export function resolveProjects(decls: readonly Declaration[], mode: Mode, dealer: number): number | null {
  let bestSeat = -1;
  let bestP: Project | null = null;
  for (const d of decls) {
    for (const p of d.projects) {
      if (!bestP) {
        bestP = p;
        bestSeat = d.seat;
        continue;
      }
      const c = compareProjects(p, bestP, mode);
      if (c > 0 || (c === 0 && posFrom(dealer, d.seat) < posFrom(dealer, bestSeat))) {
        bestP = p;
        bestSeat = d.seat;
      }
    }
  }
  return bestP ? bestSeat % 2 : null;
}

/** Baloot holder: seat holding K and Q of trumps after the full deal (Hokum only). */
export function balootHolder(hands: readonly (readonly Card[])[], trump: Suit): number {
  return hands.findIndex((h) => h.includes(`K${trump}` as Card) && h.includes(`Q${trump}` as Card));
}

/** Baloot is swallowed when both its cards are inside one of the holder's *scored* Hundreds. */
export function balootSwallowed(scored: readonly Project[], trump: Suit): boolean {
  const k = `K${trump}` as Card;
  const q = `Q${trump}` as Card;
  return scored.some(
    (p) =>
      p.kind === 'hundred' &&
      (p.shape === 'seq' ? p.cards.includes(k) && p.cards.includes(q) : p.cards.includes(k) || p.cards.includes(q)),
  );
}
