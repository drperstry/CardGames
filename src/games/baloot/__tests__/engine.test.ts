import { suitOf } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { balootBot } from '../bot';
import { balootEngine as E, type BalootAction, type BalootState } from '../engine';
import { TOTAL_RAW } from '../scoring';

const pass: BalootAction = { type: 'bid', call: 'pass' };
const act = (s: BalootState, a: BalootAction) => E.apply(s, s.turn, a);
const fresh = (seed = 1) => E.init({ firstDealer: 3 }, seed); // dealer 3 → P1 = seat 0

describe('deal', () => {
  it('5 cards each + buyer card + 11 in stock, all distinct', () => {
    const s = fresh();
    expect(s.hands.map((h) => h.length)).toEqual([5, 5, 5, 5]);
    expect(s.stock).toHaveLength(11);
    const all = [...s.hands.flat(), s.buyerCard!, ...s.stock];
    expect(new Set(all).size).toBe(32);
    expect(s.turn).toBe(0);
  });
  it('is deterministic per seed', () => {
    expect(fresh(42).hands).toEqual(fresh(42).hands);
    expect(fresh(42).hands).not.toEqual(fresh(43).hands);
  });
});

describe('bidding', () => {
  it('round-1 Hokum, everyone confirms → declarer gets buyer card + 2, others 3', () => {
    let s = fresh();
    const buyer = s.buyerCard!;
    s = act(s, { type: 'bid', call: 'hokum', suit: suitOf(buyer) });
    for (let i = 0; i < 3; i++) s = act(s, pass); // rest of lap 1
    expect(s.bidding?.stage).toBe('overcall');
    for (let i = 0; i < 4; i++) s = act(s, pass); // overcall lap, bidder confirms
    expect(s.contract?.mode).toBe('hokum');
    expect(s.contract?.declarer).toBe(0);
    expect(s.hands[0]).toContain(buyer);
    expect(s.hands.map((h) => h.length)).toEqual([8, 8, 8, 8]);
    expect(s.phase).toBe('doubling');
  });

  it('Sun overrides Hokum; an earlier seat may overcall a later Sun', () => {
    let s = fresh();
    s = act(s, pass); // seat 0
    s = act(s, { type: 'bid', call: 'hokum', suit: suitOf(s.buyerCard!) }); // seat 1
    s = act(s, { type: 'bid', call: 'sun' }); // seat 2 → overcall lap for seats 0,1
    expect(s.bidding?.stage).toBe('overcall');
    expect(s.turn).toBe(0);
    s = act(s, pass);
    s = act(s, { type: 'bid', call: 'sun' }); // seat 1 converts to Sun, earlier than seat 2
    expect(s.contract).toMatchObject({ mode: 'sun', declarer: 1, trump: null });
  });

  it('Sun by P1 ends bidding immediately', () => {
    const s = act(fresh(), { type: 'bid', call: 'sun' });
    expect(s.contract).toMatchObject({ mode: 'sun', declarer: 0 });
    expect(s.phase).toBe('playing'); // Sun at 0:0 cannot be doubled
  });

  it('Ashkal: only P3/dealer; partner takes the card', () => {
    let s = fresh();
    expect(E.legalActions(s, 0).some((a) => a.type === 'bid' && a.call === 'ashkal')).toBe(false);
    s = act(s, pass);
    s = act(s, pass);
    expect(E.legalActions(s, 2).some((a) => a.type === 'bid' && a.call === 'ashkal')).toBe(true);
    const buyer = s.buyerCard!;
    s = act(s, { type: 'bid', call: 'ashkal' });
    // overcall lap for seats 0,1
    s = act(s, pass);
    s = act(s, pass);
    expect(s.contract).toMatchObject({ mode: 'sun', bidder: 2, declarer: 0 });
    expect(s.hands[0]).toContain(buyer);
  });

  it('round 2: Hokum must be a different suit; all pass twice → redeal by next dealer', () => {
    let s = fresh();
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.bidding?.round).toBe(2);
    const suits = E.legalActions(s, 0).flatMap((a) => (a.type === 'bid' && a.call === 'hokum' ? [a.suit] : []));
    expect(suits).toHaveLength(3);
    expect(suits).not.toContain(s.buyerCard![1]);
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(1);
    expect(s.bidding?.round).toBe(1);
    expect(s.redeals).toBe(1);
  });

  it('rejects out-of-turn and illegal actions', () => {
    const s = fresh();
    expect(() => E.apply(s, 1, pass)).toThrow(IllegalActionError);
    expect(() => E.apply(s, 0, { type: 'play', card: s.hands[0][0] })).toThrow(IllegalActionError);
  });
});

describe('doubling', () => {
  it('double → three → four → gahwa sets multiplier and counting team', () => {
    let s = fresh();
    s = act(s, { type: 'bid', call: 'hokum', suit: suitOf(s.buyerCard!) });
    for (let i = 0; i < 7; i++) s = act(s, pass);
    expect(s.phase).toBe('doubling');
    expect(s.turn).toBe(1); // first opponent in rotation
    s = act(s, { type: 'double', call: 'double', locked: true });
    expect(s.contract).toMatchObject({ multiplier: 2, locked: true, countingTeam: 0 });
    s = act(s, { type: 'double', call: 'triple' });
    expect(s.contract).toMatchObject({ multiplier: 3, locked: false, countingTeam: 1 });
    s = act(s, { type: 'double', call: 'four', locked: false });
    expect(s.contract).toMatchObject({ multiplier: 4, countingTeam: 0 });
    s = act(s, { type: 'double', call: 'gahwa' });
    expect(s.contract?.gahwa).toBe(true);
    expect(s.phase).toBe('playing');
  });
});

/** Play complete games with bots, checking invariants after every action. */
function playOut(seed: number, cfg = {}) {
  let s = E.init(cfg, seed);
  let steps = 0;
  while (!E.isOver(s) && steps < 20000) {
    const [seat] = E.pendingSeats(s);
    const a = balootBot(s, seat);
    expect(E.legalActions(s, seat)).toContainEqual(a);
    const prevPhase = s.phase;
    s = E.apply(s, seat, a);
    steps++;
    if (s.phase === 'playing' || s.phase === 'doubling') {
      const inHands = s.hands.flat();
      const inTricks = s.tricks.flatMap((t) => t.plays.map((p) => p.card));
      const inTrick = s.trick.map((p) => p.card);
      expect(new Set([...inHands, ...inTricks, ...inTrick]).size).toBe(32);
      expect(inHands.length + inTricks.length + inTrick.length).toBe(32);
    }
    if (prevPhase === 'playing' && (s.phase === 'roundOver' || s.phase === 'gameOver')) {
      const r = s.lastRound!;
      expect(r.raw[0] + r.raw[1]).toBe(TOTAL_RAW[r.contract.mode]);
      expect(r.awarded[0] + r.awarded[1]).toBeGreaterThan(0);
      expect(r.scoresAfter).toEqual(s.scores);
    }
  }
  expect(s.violations).toEqual([]); // bots never break rules
  return { s, steps };
}

describe('full games with bots', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('seed %i reaches a winner with consistent state', (seed) => {
    const { s } = playOut(seed);
    expect(s.phase).toBe('gameOver');
    expect(s.winnerTeam === 0 || s.winnerTeam === 1).toBe(true);
    const w = s.winnerTeam!;
    if (!s.lastRound!.contract.gahwa) {
      expect(s.scores[w]).toBeGreaterThanOrEqual(152);
      expect(s.scores[w]).toBeGreaterThan(s.scores[1 - w]);
    }
    const sum = s.history.reduce((acc, r) => [acc[0] + r.awarded[0], acc[1] + r.awarded[1]], [0, 0]);
    expect(sum).toEqual(s.scores);
  });

  it('works with Jawaker-style first lead', () => {
    const { s } = playOut(99, { firstLead: 'declarer' });
    expect(s.phase).toBe('gameOver');
  });
});

describe('views hide information', () => {
  it('a seat only sees its own hand', () => {
    const s = fresh();
    const v = E.view(s, 2);
    expect(v.hand).toEqual(s.hands[2]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
    expect(v.handCounts).toEqual([5, 5, 5, 5]);
    expect(v.buyerCard).toBe(s.buyerCard);
  });
});

describe('match score sheet (history)', () => {
  it('records dealer, every bid and chained running totals for each round', () => {
    let s = E.init({ allowCheating: false }, 77);
    let steps = 0;
    while (!E.isOver(s) && steps++ < 5000) s = E.apply(s, E.pendingSeats(s)[0], balootBot(s, E.pendingSeats(s)[0]));
    expect(s.history.length).toBeGreaterThan(1);
    let before: [number, number] = [0, 0];
    s.history.forEach((r, i) => {
      expect(r.scoresBefore).toEqual(before);
      expect(r.scoresAfter).toEqual([before[0] + r.awarded[0], before[1] + r.awarded[1]]);
      before = r.scoresAfter;
      expect(r.bids.length).toBeGreaterThan(0);
      const winning = r.bids.filter((b) => b.call !== 'pass');
      expect(winning.length).toBeGreaterThan(0);
      expect(r.bids.some((b) => b.seat === r.contract.bidder && b.call !== 'pass')).toBe(true);
      if (i > 0) expect(r.dealer).not.toBe(s.history[i - 1].dealer);
    });
    expect(before).toEqual(s.scores);
  });
});
