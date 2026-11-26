import type { Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { trixBot } from '../bot';
import {
  CONTRACTS,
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
      const expected = { king: -75, queens: -100, diamonds: -130, ltoosh: -195, trix: 500 }[d.contract];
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
