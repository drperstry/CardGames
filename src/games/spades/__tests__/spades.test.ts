import { suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { estimateTricks, goodNil, spadesBot } from '../bot';
import {
  beats,
  DEFAULT_SPADES_CONFIG as D,
  decideWinner,
  legalCards,
  nextSeat,
  scoreTeam,
  spadesEngine as E,
  winningIndex,
  type SpadesAction,
  type SpadesConfig,
  type SpadesState,
} from '../engine';

const act = (s: SpadesState, a: SpadesAction) => E.apply(s, s.turn, a);
const bid = (n: number): SpadesAction => ({ type: 'bid', bid: n });
const fresh = (seed = 1, cfg: Partial<SpadesConfig> = {}) => E.init({ firstDealer: 1, ...cfg }, seed); // seat 0 opens
const P = (seat: number, card: string) => ({ seat, card: card as Card });

function playOut(s: SpadesState): SpadesState {
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 100) s = act(s, spadesBot(s, s.turn));
  return s;
}

describe('deal & turn order', () => {
  it('deals 13 cards each, deterministically per seed', () => {
    const s = fresh();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(fresh(5).hands).toEqual(fresh(5).hands);
    expect(fresh(5).hands).not.toEqual(fresh(6).hands);
  });

  it('play is clockwise: the next seat is the one on the left (seat + 3)', () => {
    expect([0, 1, 2, 3].map(nextSeat)).toEqual([3, 0, 1, 2]);
  });

  it("the dealer's left bids first, dealer bids last, then the dealer's left leads", () => {
    let s = fresh();
    expect(s.dealer).toBe(1);
    expect(s.turn).toBe(0);
    const order: number[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(s.turn);
      s = act(s, bid(3));
    }
    expect(order).toEqual([0, 3, 2, 1]);
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
  });

  it('the deal passes clockwise after each hand', () => {
    let s = fresh(3);
    for (let i = 0; i < 4; i++) s = act(s, bid(3));
    s = playOut(s);
    expect(s.phase).toBe('roundOver');
    expect(s.turn).toBe(0); // next dealer presses Deal
    s = act(s, { type: 'nextRound' });
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(3);
    expect(s.round).toBe(1);
  });
});

describe('bidding', () => {
  it('bids are 0 (Nil) to 13; no passing', () => {
    const s = fresh();
    const bids = E.legalActions(s, 0).map((a) => (a.type === 'bid' ? a.bid : -1));
    expect(bids).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('Nil can be switched off', () => {
    const s = fresh(1, { allowNil: false });
    expect(E.legalActions(s, 0)[0]).toEqual(bid(1));
    expect(() => act(s, bid(0))).toThrow(IllegalActionError);
  });

  it('rejects out-of-turn actions', () => {
    const s = fresh();
    expect(() => E.apply(s, 2, bid(3))).toThrow(IllegalActionError);
    expect(() => act(s, { type: 'play', card: s.hands[0][0] })).toThrow(IllegalActionError);
  });
});

describe('trick rules', () => {
  it('spades always trump; otherwise the highest card of the led suit', () => {
    expect(beats('2S', 'AH')).toBe(true);
    expect(beats('AH', '2S')).toBe(false);
    expect(beats('KD', 'QD')).toBe(true);
    expect(beats('AC', '2D')).toBe(false); // a discard never wins
    expect(winningIndex([P(0, 'KH'), P(3, 'AH'), P(2, '2S'), P(1, '3S')])).toBe(3);
    expect(winningIndex([P(0, 'KH'), P(3, 'AD'), P(2, 'QH'), P(1, '2C')])).toBe(0);
  });

  it('must follow suit; void → any card', () => {
    const hand = ['AH', '2H', 'KS', '5C'] as Card[];
    expect(legalCards(hand, [P(1, '9H')], false)).toEqual(['AH', '2H']);
    expect(legalCards(hand, [P(1, '9D')], false)).toEqual(hand);
  });

  it('spades may not be led until broken, unless the leader has only spades', () => {
    const hand = ['AS', '2S', '5C'] as Card[];
    expect(legalCards(hand, [], false)).toEqual(['5C']);
    expect(legalCards(hand, [], true)).toEqual(hand);
    expect(legalCards(['AS', '2S'] as Card[], [], false)).toEqual(['AS', '2S']);
  });

  it('playing a spade on another suit breaks spades', () => {
    let s = fresh(11);
    for (let i = 0; i < 4; i++) s = act(s, bid(3));
    // Rig the hands: seat 0 leads hearts, seat 3 is void and trumps.
    s = {
      ...s,
      hands: [
        ['2H', '3H', '4S', '5D'] as Card[],
        ['6H', '7H', '8D', '9D'] as Card[],
        ['TH', 'JH', 'QD', 'KD'] as Card[],
        ['2S', '3S', '4C', '5C'] as Card[],
      ],
    };
    expect(s.spadesBroken).toBe(false);
    s = act(s, { type: 'play', card: '2H' });
    s = act(s, { type: 'play', card: '2S' }); // seat 3 trumps
    expect(s.spadesBroken).toBe(true);
    s = act(s, { type: 'play', card: 'TH' });
    s = act(s, { type: 'play', card: '6H' });
    expect(s.tricks[0].winner).toBe(3);
    expect(s.turn).toBe(3);
    // Now spades may be led.
    expect(E.legalActions(s, 3)).toContainEqual({ type: 'play', card: '3S' });
  });
});

describe('scoring', () => {
  const cfg = { bagPenalty: true };
  it('made contract: 10 per bid trick + 1 per overtrick (bag)', () => {
    const r = scoreTeam([0, 2], [4, 0, 3, 0], [5, 0, 3, 0], 0, 0, cfg);
    // Seat 1/3 are irrelevant here; team 0 bid 7, took 8.
    expect(r.contract).toBe(7);
    expect(r.made).toBe(true);
    expect(r.contractPoints).toBe(70);
    expect(r.bags).toBe(1);
    expect(r.total).toBe(71);
  });

  it('set contract: −10 per bid trick, no bags', () => {
    const r = scoreTeam([0, 2], [5, 1, 4, 1], [3, 4, 3, 3], 50, 2, cfg);
    expect(r.made).toBe(false);
    expect(r.total).toBe(-90);
    expect(r.bags).toBe(0);
    expect(r.scoreAfter).toBe(-40);
    expect(r.bagsAfter).toBe(2);
  });

  it('partners combine their bids and tricks', () => {
    const r = scoreTeam([1, 3], [2, 2, 2, 3], [0, 1, 0, 5], 0, 0, cfg);
    expect(r.contract).toBe(5);
    expect(r.contractTricks).toBe(6);
    expect(r.total).toBe(51);
  });

  it('every 10 bags costs 100; the rest carry over', () => {
    const r = scoreTeam([0, 2], [3, 0, 3, 0], [5, 0, 4, 0], 200, 8, cfg); // 3 bags → 11
    expect(r.bags).toBe(3);
    expect(r.bagPenalty).toBe(-100);
    expect(r.bagsAfter).toBe(1);
    expect(r.total).toBe(60 + 3 - 100);
    const off = scoreTeam([0, 2], [3, 0, 3, 0], [5, 0, 4, 0], 200, 8, { bagPenalty: false });
    expect(off.bagPenalty).toBe(0);
    expect(off.bagsAfter).toBe(11);
  });

  it('Nil made: +100, partner scored on their own bid', () => {
    const r = scoreTeam([0, 2], [0, 3, 4, 3], [0, 4, 5, 4], 0, 0, cfg);
    expect(r.nils).toEqual([{ seat: 0, made: true, points: 100 }]);
    expect(r.contract).toBe(4);
    expect(r.total).toBe(100 + 40 + 1);
  });

  it("Nil failed: −100; the Nil bidder's tricks don't count for the partner but are bags", () => {
    const r = scoreTeam([0, 2], [0, 3, 4, 3], [2, 4, 3, 4], 0, 0, cfg);
    expect(r.nils[0]).toEqual({ seat: 0, made: false, points: -100 });
    expect(r.made).toBe(false); // partner took 3 of 4
    expect(r.contractPoints).toBe(-40);
    expect(r.bags).toBe(2);
    expect(r.total).toBe(-100 - 40 + 2);
  });

  it('both partners Nil: each scored separately, no contract', () => {
    const r = scoreTeam([0, 2], [0, 7, 0, 6], [0, 7, 1, 5], 0, 0, cfg);
    expect(r.contract).toBe(0);
    expect(r.nils.map((n) => n.points)).toEqual([100, -100]);
    expect(r.bags).toBe(1);
    expect(r.total).toBe(1);
  });

  it('first team to the target wins; both → higher; equal → play on', () => {
    expect(decideWinner([480, 300], 500)).toBeNull();
    expect(decideWinner([510, 300], 500)).toBe(0);
    expect(decideWinner([510, 530], 500)).toBe(1);
    expect(decideWinner([520, 520], 500)).toBeNull();
  });
});

describe('full deal', () => {
  it('scores a played deal and accumulates totals', () => {
    let s = fresh(21);
    for (let i = 0; i < 4; i++) s = act(s, spadesBot(s, s.turn));
    s = playOut(s);
    const r = s.lastRound!;
    expect(r.tricks.reduce((a, b) => a + b, 0)).toBe(13);
    expect(s.scores).toEqual([r.teams[0].scoreAfter, r.teams[1].scoreAfter]);
    expect(s.history).toHaveLength(1);
  });

  it('view hides other hands and lists only my legal moves', () => {
    const s = fresh(4);
    const v = E.view(s, 2);
    expect(v.hand).toEqual(s.hands[2]);
    expect(v.handCounts).toEqual([13, 13, 13, 13]);
    expect(v.legal).toEqual([]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
  });

  it('bot-only matches finish with a winner and consistent totals', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = E.init({ targetScore: 300 }, seed);
      let guard = 0;
      while (!E.isOver(s) && guard++ < 5000) s = E.apply(s, s.turn, spadesBot(s, s.turn));
      expect(E.isOver(s)).toBe(true);
      expect(s.winnerTeam).not.toBeNull();
      expect(s.scores[s.winnerTeam!]).toBeGreaterThanOrEqual(300);
      // Totals equal the sum of the deal totals.
      for (const t of [0, 1]) expect(s.history.reduce((a, r) => a + r.teams[t].total, 0)).toBe(s.scores[t]);
      // Every played card was legal (apply would have thrown) and bags stay under 10.
      expect(s.bags.every((b) => b < 10)).toBe(true);
    }
  });
});

describe('bot', () => {
  it('values a strong hand highly and a weak one low', () => {
    const strong = ['AS', 'KS', 'QS', 'JS', 'TS', 'AH', 'KH', 'AD', 'KD', 'AC', '2C', '3C', '4C'] as Card[];
    const weak = ['2S', '3H', '4H', '5H', '6H', '7D', '8D', '2D', '3C', '4C', '5C', '6C', '7C'] as Card[];
    expect(estimateTricks(strong)).toBeGreaterThan(8);
    expect(estimateTricks(weak)).toBeLessThan(1.5);
    expect(goodNil(weak)).toBe(true);
    expect(goodNil(strong)).toBe(false);
  });

  it('bids Nil with a hopeless hand, but not when partner already bid Nil', () => {
    let s = fresh(2);
    const weak = ['2S', '3H', '4H', '5H', '6H', '7D', '8D', '2D', '3C', '4C', '5C', '6C', '7C'] as Card[];
    s = { ...s, hands: [weak, s.hands[1], s.hands[2], s.hands[3]] };
    expect(spadesBot(s, 0)).toEqual(bid(0));
    s = { ...s, bids: [null, null, 0, null], turn: 0 };
    expect((spadesBot(s, 0) as { bid: number }).bid).toBeGreaterThanOrEqual(1);
  });

  it('a Nil bidder ducks under the winning card', () => {
    let s = fresh(2);
    s = {
      ...s,
      phase: 'playing',
      bids: [3, 0, 3, 3],
      turn: 1,
      trick: [P(2, 'TH')],
      hands: [s.hands[0], ['AH', '9H', '2H', 'KD'] as Card[], s.hands[2], s.hands[3]],
    };
    expect(spadesBot(s, 1)).toEqual({ type: 'play', card: '9H' });
  });

  it('covers a Nil partner who is still to play', () => {
    const s0 = fresh(2);
    // Seat 3 leads, seat 2 plays next, Nil partner seat 0 plays last (clockwise 3 → 2 → 1 → 0).
    const s: SpadesState = {
      ...s0,
      phase: 'playing',
      bids: [0, 3, 4, 3],
      turn: 2,
      trick: [P(3, '5D')],
      hands: [s0.hands[0], s0.hands[1], ['AD', '3D', 'KC', '2C'] as Card[], s0.hands[3]],
    };
    expect(spadesBot(s, 2)).toEqual({ type: 'play', card: 'AD' });
  });

  it('never leads spades before they are broken', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = fresh(seed);
      for (let i = 0; i < 4; i++) s = act(s, spadesBot(s, s.turn));
      const a = spadesBot(s, s.turn) as { card: Card };
      if (s.hands[s.turn].some((c) => suitOf(c) !== 'S')) expect(suitOf(a.card)).not.toBe('S');
    }
  });

  it('the default config is the standard game', () => {
    expect(D).toEqual({ targetScore: 500, allowNil: true, bagPenalty: true, blindNil: false });
  });
});

describe('Blind Nil (house rule)', () => {
  /** A fresh deal where team 1 (seats 1 & 3) trails by `deficit`. */
  const behind = (deficit: number, cfg: Partial<SpadesConfig> = {}, seed = 7): SpadesState => {
    const s0 = fresh(seed, { blindNil: true, ...cfg });
    const s = { ...s0, scores: [deficit, 0] as [number, number], round: 1 };
    // Re-deal with the new scores so the face-down rule is evaluated.
    return E.apply({ ...s, phase: 'roundOver', turn: 1, dealer: 2 }, 1, { type: 'nextRound' });
  };

  it('only a side 100+ behind starts face down, and only with the house rule on', () => {
    const s = behind(100);
    expect(s.looked).toEqual([true, false, true, false]);
    expect(behind(99).looked).toEqual([true, true, true, true]);
    expect(behind(300, { blindNil: false }).looked).toEqual([true, true, true, true]);
    expect(behind(300, { allowNil: false }).looked).toEqual([true, true, true, true]);
    expect(D.blindNil).toBe(false);
  });

  it('a face-down player sees no cards and may only bid Blind Nil or look', () => {
    let s = behind(150);
    // Dealer is seat 1, so seat 0 opens, then seat 3.
    expect(s.turn).toBe(0);
    s = act(s, bid(4));
    expect(s.turn).toBe(3);
    const v = E.view(s, 3);
    expect(v.hand).toEqual([]);
    expect(v.handHidden).toBe(true);
    expect(v.handCounts[3]).toBe(13);
    expect(E.legalActions(s, 3)).toEqual([{ type: 'blindNil' }, { type: 'look' }]);
    expect(() => act(s, bid(3))).toThrow(IllegalActionError);
    s = act(s, { type: 'look' });
    expect(s.turn).toBe(3);
    expect(E.view(s, 3).hand).toHaveLength(13);
    expect(E.legalActions(s, 3)).toContainEqual(bid(0));
    expect(E.legalActions(s, 3)).not.toContainEqual({ type: 'blindNil' });
  });

  it('no Blind Double Nil: the partner of a Blind Nil bidder must look', () => {
    let s = behind(150);
    s = act(s, bid(4)); // seat 0
    s = act(s, { type: 'blindNil' }); // seat 3
    expect(s.bids[3]).toBe(0);
    expect(s.blind[3]).toBe(true);
    s = act(s, bid(4)); // seat 2
    expect(s.turn).toBe(1);
    expect(E.legalActions(s, 1)).toEqual([{ type: 'look' }]);
  });

  it('after bidding, the bidder gives two cards to partner, who returns two; then the normal lead', () => {
    let s = behind(150);
    s = act(s, bid(4));
    s = act(s, { type: 'blindNil' });
    s = act(s, bid(4));
    s = act(s, { type: 'look' });
    s = act(s, bid(3)); // dealer (seat 1) bids last
    expect(s.phase).toBe('exchange');
    expect(s.turn).toBe(3);
    const give = s.hands[3].slice(0, 2);
    expect(() => act(s, { type: 'exchange', cards: [give[0]] })).toThrow(IllegalActionError);
    expect(() => act(s, { type: 'exchange', cards: [give[0], give[0]] })).toThrow(IllegalActionError);
    expect(() => act(s, { type: 'exchange', cards: [give[0], s.hands[0][0]] })).toThrow(IllegalActionError);
    s = act(s, { type: 'exchange', cards: [give[1], give[0]] }); // any order
    expect(s.turn).toBe(1);
    expect(s.hands[3]).toHaveLength(11);
    expect(s.hands[1]).toHaveLength(15);
    expect(s.hands[1]).toEqual(expect.arrayContaining(give));
    // The opponents don't see what was passed; the partners do.
    expect(E.view(s, 0).exchange!.given).toBeNull();
    expect(E.view(s, 1).exchange!.given).toEqual([give[1], give[0]]);
    const back = s.hands[1].slice(0, 2);
    s = act(s, { type: 'exchange', cards: back });
    expect(s.phase).toBe('playing');
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(s.turn).toBe(nextSeat(s.dealer));
    expect(E.view(s, 3).exchange!.returned).toEqual(back);
  });

  it('scores ±200 and a failed Blind Nil’s tricks are bags', () => {
    const made = scoreTeam([1, 3], [0, 0, 0, 4], [0, 0, 0, 5], 0, 0, D, [false, true, false, false]);
    expect(made.nils).toEqual([{ seat: 1, made: true, points: 200, blind: true }]);
    expect(made.total).toBe(200 + 40 + 1);
    const failed = scoreTeam([1, 3], [0, 0, 0, 4], [0, 2, 0, 4], 0, 0, D, [false, true, false, false]);
    expect(failed.nils[0].points).toBe(-200);
    expect(failed.bags).toBe(2);
    expect(failed.total).toBe(-200 + 40 + 2);
  });

  it('bots gamble on Blind Nil only when far behind, and full deals keep every card accounted for', () => {
    for (const deficit of [120, 250]) {
      let s = behind(deficit, {}, 11);
      let guard = 0;
      while (s.phase !== 'roundOver' && s.phase !== 'gameOver' && guard++ < 200) s = act(s, spadesBot(s, s.turn));
      expect(['roundOver', 'gameOver']).toContain(s.phase);
      expect(s.blind.some((b) => b)).toBe(deficit >= 200);
      expect(s.tricks).toHaveLength(13);
      const r = s.lastRound!;
      if (deficit >= 200) expect(r.teams[1].nils.some((n) => n.blind)).toBe(true);
    }
  });
});
