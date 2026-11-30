import type { Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { trixBot } from '../bot';
import {
  COMPLEX_CONTRACTS,
  CONTRACTS,
  kingdomsOf,
  qualifiesForThrowIn,
  totalDeals,
  legalTrickCards,
  legalTrixCards,
  scoreTrickDeal,
  teamScores,
  trickWinner,
  trixEngine as E,
  type Layout,
  type TrixState,
} from '../engine';

const t = (cards: Card[], first = 0) => ({ plays: cards.map((card, i) => ({ seat: (first + i) % 4, card })), winner: -1 });
const withWinner = (tr: ReturnType<typeof t>) => ({ ...tr, winner: trickWinner(tr.plays) });

describe('setup', () => {
  it('the 7♥ holder owns the first kingdom and chooses first', () => {
    const s = E.init({}, 3);
    expect(s.hands[s.owner]).toContain('7H');
    expect(s.turn).toBe(s.owner);
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(E.legalActions(s, s.owner).map((a) => (a as { contract: string }).contract)).toEqual([...CONTRACTS]);
  });
});

describe('trick rules', () => {
  it('highest card of the led suit wins; no trumps', () => {
    expect(trickWinner(t(['5S', 'AH', '9S', 'KD']).plays)).toBe(2);
  });
  it('King of Hearts: may not lead hearts while holding other suits', () => {
    expect(legalTrickCards(['2H', 'KH', '3C'], [], 'king', true)).toEqual(['3C']);
    expect(legalTrickCards(['2H', 'KH'], [], 'king', true).sort()).toEqual(['2H', 'KH']);
    expect(legalTrickCards(['2H', 'KH', '3C'], [], 'king', false)).toHaveLength(3);
  });
  it('follow suit, otherwise anything', () => {
    expect(legalTrickCards(['2H', 'KS', '3S'], [{ seat: 0, card: 'AS' }], 'ltoosh', true).sort()).toEqual(['3S', 'KS']);
    expect(legalTrickCards(['2H', 'KD'], [{ seat: 0, card: 'AS' }], 'ltoosh', true)).toHaveLength(2);
  });
});

describe('Trix layout', () => {
  it('starts with jacks and builds up/down one rank at a time', () => {
    const empty: Layout = { S: null, H: null, D: null, C: null };
    expect(legalTrixCards(['JS', 'QS', 'TS', '2H'], empty)).toEqual(['JS']);
    const started: Layout = { ...empty, S: { low: 9, high: 9 } }; // J♠ on table (index 9)
    expect(legalTrixCards(['QS', 'TS', 'KS', 'JH'], started).sort()).toEqual(['JH', 'QS', 'TS']);
  });
});

describe('scoring', () => {
  it('King of Hearts −75 to the taker; doubled: taker −150, holder +75', () => {
    const tr = withWinner(t(['3H', 'KH', 'AH', '2H'])); // seat 2 wins with A♥, K♥ from seat 1
    expect(scoreTrickDeal('king', [tr], [])).toEqual([0, 0, -75, 0]);
    expect(scoreTrickDeal('king', [tr], [{ card: 'KH', seat: 1 }])).toEqual([0, 75, -150, 0]);
  });
  it('doubled card taken by its holder: holder −2×, leader +1×; holder led and won: −1×', () => {
    const own = withWinner(t(['3H', 'KH', '2H', '4H'])); // seat 1 wins with its own K♥, seat 0 led
    expect(scoreTrickDeal('king', [own], [{ card: 'KH', seat: 1 }])).toEqual([75, -150, 0, 0]);
    const led = withWinner(t(['KH', '3H', '2H', '4H'], 1)); // seat 1 leads K♥ and wins
    expect(scoreTrickDeal('king', [led], [{ card: 'KH', seat: 1 }])).toEqual([0, -75, 0, 0]);
  });
  it('queens −25 each, diamonds −10 each, ltoosh −15 per trick', () => {
    const tr = withWinner(t(['QS', 'AS', 'QD', '2D'])); // seat 1 wins
    expect(scoreTrickDeal('queens', [tr], [])).toEqual([0, -50, 0, 0]);
    expect(scoreTrickDeal('diamonds', [tr], [])).toEqual([0, -20, 0, 0]);
    expect(scoreTrickDeal('ltoosh', [tr], [])).toEqual([0, -15, 0, 0]);
  });
});

function playGame(seed: number, cfg = {}) {
  let s: TrixState = E.init(cfg, seed);
  let guard = 0;
  while (!E.isOver(s) && guard++ < 100000) {
    const seat = E.pendingSeats(s)[0];
    const a = trixBot(s, seat);
    expect(E.legalActions(s, seat)).toContainEqual(a);
    const prev = s;
    s = E.apply(s, seat, a);
    if (s.lastDeal !== prev.lastDeal && s.lastDeal) {
      const d = s.lastDeal;
      const sum = d.points.reduce((x, y) => x + y, 0);
      const expected = { king: -75, queens: -100, diamonds: -130, ltoosh: -195, trix: 500, complex: -500 }[d.contract];
      expect(sum).toBe(expected); // doubling never changes a deal's total
    }
  }
  return s;
}

describe('full games with bots', () => {
  it.each([1, 2, 3, 4, 5])('seed %i: 20 deals, every contract once per kingdom, zero-sum', (seed) => {
    const s = playGame(seed);
    expect(s.phase).toBe('gameOver');
    expect(s.history).toHaveLength(20);
    for (const owner of [0, 1, 2, 3]) {
      expect(s.history.filter((d) => d.owner === owner).map((d) => d.contract).sort()).toEqual([...CONTRACTS].sort());
    }
    // Kingdoms go owner → right → opposite → left.
    const owners = [0, 5, 10, 15].map((i) => s.history[i].owner);
    expect(owners).toEqual([0, 1, 2, 3].map((i) => (s.firstOwner + i) % 4));
    expect(s.scores.reduce((x, y) => x + y, 0)).toBe(0);
    expect(s.winners!.every((w) => s.scores[w] === Math.max(...s.scores))).toBe(true);
  });

  it('partners variant: the team with the higher combined score wins', () => {
    const s = playGame(9, { partners: true });
    const [a, b] = teamScores(s.scores);
    if (a !== b) expect(s.winners).toEqual(a > b ? [0, 2] : [1, 3]);
  });
});

describe('match length', () => {
  it('one kingdom = five deals, each contract once, still zero-sum', () => {
    const s = playGame(4, { kingdoms: 1 });
    expect(s.history).toHaveLength(5);
    expect(new Set(s.history.map((d) => d.owner)).size).toBe(1);
    expect(s.history.map((d) => d.contract).sort()).toEqual([...CONTRACTS].sort());
    expect(s.scores.reduce((x, y) => x + y, 0)).toBe(0);
  });
  it('two kingdoms = ten deals', () => {
    expect(playGame(6, { kingdoms: 2 }).history).toHaveLength(10);
  });
});

describe('guards', () => {
  it('rejects illegal actions', () => {
    const s = E.init({}, 1);
    expect(() => E.apply(s, (s.owner + 1) % 4, { type: 'choose', contract: 'trix' })).toThrow(IllegalActionError);
  });
  it('a contract cannot be chosen twice in the same kingdom', () => {
    let s = E.init({}, 2);
    s = E.apply(s, s.owner, { type: 'choose', contract: 'ltoosh' });
    while (s.phase !== 'dealOver') s = E.apply(s, s.turn, trixBot(s, s.turn));
    s = E.apply(s, s.turn, { type: 'nextDeal' });
    expect(E.legalActions(s, s.owner).map((a) => (a as { contract: string }).contract)).not.toContain('ltoosh');
  });
});

describe('Trix Complex (Jawaker)', () => {
  it('a kingdom offers only Complex and Trix', () => {
    const s = E.init({ complex: true }, 3);
    expect(E.legalActions(s, s.owner).map((a) => (a as { contract: string }).contract)).toEqual([...COMPLEX_CONTRACTS]);
    expect(totalDeals({ kingdoms: 4, complex: true })).toBe(8);
    expect(totalDeals({ kingdoms: 1, complex: true })).toBe(2);
  });
  it('scores K♥, queens, diamonds and every trick at once; Q♦ counts as queen and diamond', () => {
    const tr = withWinner(t(['3H', 'KH', 'AH', 'QD'])); // seat 2 wins K♥ (−75) + Q♦ (−25 −10) + trick (−15)
    expect(scoreTrickDeal('complex', [tr], [])).toEqual([0, 0, -125, 0]);
    const plain = withWinner(t(['3C', '4C', '5C', '6C'])); // seat 3 takes a clean trick
    expect(scoreTrickDeal('complex', [plain], [])).toEqual([0, 0, 0, -15]);
  });
  it('doubling K♥ and queens applies in Complex (taker −2×, exposer +1×)', () => {
    const tr = withWinner(t(['3H', 'KH', 'AH', '2H']));
    expect(scoreTrickDeal('complex', [tr], [{ card: 'KH', seat: 1 }])).toEqual([0, 75, -165, 0]);
  });
  it('holders of K♥ / queens may expose them before the first lead', () => {
    let s = E.init({ complex: true }, 5);
    s = E.apply(s, s.owner, { type: 'choose', contract: 'complex' });
    expect(s.phase).toBe('doubling');
    const doublable = E.legalActions(s, s.turn).flatMap((a) => (a.type === 'double' ? [a.card] : []));
    expect(doublable.length).toBeGreaterThan(0);
    expect(doublable.every((c) => c === 'KH' || c[0] === 'Q')).toBe(true);
  });
  it('a Complex deal always plays all 13 tricks and totals −500', () => {
    let s = E.init({ complex: true, allowDoubling: false }, 8);
    s = E.apply(s, s.owner, { type: 'choose', contract: 'complex' });
    while (s.phase === 'playing') s = E.apply(s, s.turn, trixBot(s, s.turn));
    expect(s.tricks).toHaveLength(13);
    expect(s.lastDeal!.points.reduce((a, b) => a + b, 0)).toBe(-500);
  });
  it.each([1, 2, 3])('seed %i: full match = 8 deals, Complex + Trix once per kingdom, zero-sum', (seed) => {
    const s = playGame(seed, { complex: true });
    expect(s.phase).toBe('gameOver');
    expect(s.history).toHaveLength(8);
    for (const owner of [0, 1, 2, 3]) {
      expect(s.history.filter((d) => d.owner === owner).map((d) => d.contract).sort()).toEqual(['complex', 'trix']);
    }
    expect([0, 2, 4, 6].map((i) => s.history[i].owner)).toEqual([0, 1, 2, 3].map((i) => (s.firstOwner + i) % 4));
    expect(s.scores.reduce((x, y) => x + y, 0)).toBe(0);
  });
  it('the Complex hearts lead is free (the K♥ lead restriction belongs to the King contract)', () => {
    expect(legalTrickCards(['2H', 'KH', '3C'], [], 'complex', true)).toHaveLength(3);
  });
});

describe('throw-in on four 2s (pagat)', () => {
  it('four 2s, or three 2s + the 3 of the fourth suit, qualify', () => {
    expect(qualifiesForThrowIn(['2S', '2H', '2D', '2C', 'AS'])).toBe(true);
    expect(qualifiesForThrowIn(['2S', '2H', '2D', '3C', 'AS'])).toBe(true);
    expect(qualifiesForThrowIn(['2S', '2H', '2D', '3D', 'AS'])).toBe(false);
    expect(qualifiesForThrowIn(['2S', '2H', '3D', '3C'])).toBe(false);
  });

  /** A state where seat 2 holds all four 2s and seat 0 owns the kingdom. */
  function rigged(cfg: Parameters<typeof E.init>[0]): TrixState {
    const s = E.init(cfg, 11);
    const all = s.hands.flat().filter((c) => !['2S', '2H', '2D', '2C'].includes(c));
    const hands = [all.slice(0, 13), all.slice(13, 26), ['2S', '2H', '2D', '2C', ...all.slice(26, 35)], all.slice(35)] as Card[][];
    return { ...s, owner: 0, firstOwner: 0, turn: 0, hands };
  }

  it('off by default: Trix starts immediately', () => {
    const s = E.apply(rigged({}), 0, { type: 'choose', contract: 'trix' });
    expect(s.phase).toBe('playing');
  });
  it('the holder may keep the hand; then Trix is played', () => {
    let s = E.apply(rigged({ fourTwosThrowIn: true }), 0, { type: 'choose', contract: 'trix' });
    expect(s.phase).toBe('throwIn');
    expect(s.turn).toBe(2);
    expect(E.legalActions(s, 0)).toEqual([]);
    s = E.apply(s, 2, { type: 'keepHand' });
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
  });
  it('throwing in redeals and the owner chooses again, Trix included', () => {
    const before = E.apply(rigged({ fourTwosThrowIn: true }), 0, { type: 'choose', contract: 'trix' });
    const s = E.apply(before, 2, { type: 'throwIn' });
    expect(s.phase).toBe('choose');
    expect(s.turn).toBe(0);
    expect(s.deal).toBe(before.deal);
    expect(s.thrownInBy).toBe(2);
    expect(s.hands).not.toEqual(before.hands);
    expect(s.hands.flat().sort()).toEqual(before.hands.flat().sort());
    expect(E.legalActions(s, 0).map((a) => (a as { contract: string }).contract)).toContain('trix');
    expect(s.history).toHaveLength(0);
  });
  it('bots demand the throw-in; full games with the rule stay zero-sum', () => {
    const s = E.apply(rigged({ fourTwosThrowIn: true }), 0, { type: 'choose', contract: 'trix' });
    expect(trixBot(s, 2)).toEqual({ type: 'throwIn' });
    for (const seed of [1, 2, 3]) {
      const g = playGame(seed, { fourTwosThrowIn: true });
      expect(g.history).toHaveLength(20);
      expect(g.scores.reduce((x, y) => x + y, 0)).toBe(0);
    }
  });
});

describe('forced penalty discard (pagat variation)', () => {
  const lead = [{ seat: 0, card: 'AS' as Card }];
  it('void players must discard a penalty card in King / Queens / Diamonds', () => {
    expect(legalTrickCards(['KH', '2H', '3C'], lead, 'king', true, true)).toEqual(['KH']);
    expect(legalTrickCards(['QH', 'QC', '2H'], lead, 'queens', true, true).sort()).toEqual(['QC', 'QH']);
    expect(legalTrickCards(['2D', '9D', '3C'], lead, 'diamonds', true, true).sort()).toEqual(['2D', '9D']);
  });
  it('no penalty card held, following suit, or other contracts: free choice as usual', () => {
    expect(legalTrickCards(['2H', '3C'], lead, 'king', true, true)).toHaveLength(2);
    expect(legalTrickCards(['KH', '2S'], lead, 'king', true, true)).toEqual(['2S']);
    expect(legalTrickCards(['KH', 'QD', '3C'], lead, 'ltoosh', true, true)).toHaveLength(3);
    expect(legalTrickCards(['KH', '2H', '3C'], lead, 'king', true, false)).toHaveLength(3);
  });
  it('full games with the rule stay zero-sum', () => {
    const g = playGame(4, { forcedDiscard: true });
    expect(g.history).toHaveLength(20);
    expect(g.scores.reduce((x, y) => x + y, 0)).toBe(0);
  });
});

describe('score sheet (kingdomsOf)', () => {
  it('splits a full game into 4 kingdoms of 5 contracts, last totals = final scores', () => {
    const s = playGame(7);
    const ks = kingdomsOf(s.history);
    expect(ks).toHaveLength(4);
    for (const k of ks) {
      expect(k).toHaveLength(5);
      expect(new Set(k.map((d) => d.owner)).size).toBe(1);
      expect(new Set(k.map((d) => d.contract)).size).toBe(5);
    }
    expect(new Set(ks.map((k) => k[0].owner)).size).toBe(4);
    expect(ks[3][4].scoresAfter).toEqual(s.scores);
  });
  it('Complex: kingdoms of Complex + Trix', () => {
    const ks = kingdomsOf(playGame(8, { complex: true }).history);
    expect(ks).toHaveLength(4);
    for (const k of ks) expect(k.map((d) => d.contract).sort()).toEqual(['complex', 'trix']);
  });
  it('empty history → no kingdoms', () => {
    expect(kingdomsOf([])).toEqual([]);
  });
});
