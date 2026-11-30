import { suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { tarneebBot } from '../bot';
import {
  beats,
  legalCards,
  scoreTarneebRound,
  tarneebEngine as E,
  winningIndex,
  type TarneebAction,
  type TarneebState,
} from '../engine';

const act = (s: TarneebState, a: TarneebAction) => E.apply(s, s.turn, a);
const pass: TarneebAction = { type: 'pass' };
const fresh = (seed = 1, cfg = {}) => E.init({ firstDealer: 3, ...cfg }, seed); // P1 = seat 0

describe('deal', () => {
  it('13 cards each from a full 52-card deck, deterministic per seed', () => {
    const s = fresh();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(fresh(5).hands).toEqual(fresh(5).hands);
    expect(s.turn).toBe(0); // dealer's right opens the bidding
  });
});

describe('bidding', () => {
  it('bids start at 7, must rise, and a pass is permanent', () => {
    let s = fresh();
    const bids = (st: TarneebState) => E.legalActions(st, st.turn).flatMap((a) => (a.type === 'bid' ? [a.bid] : []));
    expect(bids(s)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    s = act(s, { type: 'bid', bid: 8 }); // seat 0
    expect(bids(s)).toEqual([9, 10, 11, 12, 13]);
    s = act(s, pass); // seat 1 out
    s = act(s, { type: 'bid', bid: 9 }); // seat 2
    s = act(s, pass); // seat 3 out
    expect(s.turn).toBe(0); // skips nobody yet
    s = act(s, { type: 'bid', bid: 10 }); // seat 0
    expect(s.turn).toBe(2); // seats 1 and 3 are skipped
    s = act(s, pass); // seat 2 → only seat 0 remains
    expect(s.phase).toBe('trump');
    expect(s.turn).toBe(0);
    expect(s.high).toEqual({ seat: 0, bid: 10 });
  });

  it('a bid of 13 ends the auction immediately', () => {
    const s = act(fresh(), { type: 'bid', bid: 13 });
    expect(s.phase).toBe('trump');
  });

  it('all four pass → same dealer redeals', () => {
    let s = fresh(2);
    const before = s.hands;
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.phase).toBe('bidding');
    expect(s.dealer).toBe(3);
    expect(s.redeals).toBe(1);
    expect(s.hands).not.toEqual(before);
  });

  it('variant: dealer must bid 7 when the first three pass', () => {
    let s = fresh(2, { dealerMustBid: true });
    for (let i = 0; i < 3; i++) s = act(s, pass);
    expect(E.legalActions(s, 3)).not.toContainEqual(pass);
    s = act(s, { type: 'bid', bid: 7 });
    expect(s.phase).toBe('trump');
  });

  it('the declarer names trump and leads the first trick', () => {
    let s = act(fresh(), { type: 'bid', bid: 13 });
    s = act(s, { type: 'trump', suit: 'H' });
    expect(s).toMatchObject({ phase: 'playing', trump: 'H', turn: 0 });
  });

  it('rejects out-of-turn actions', () => {
    expect(() => E.apply(fresh(), 2, pass)).toThrow(IllegalActionError);
  });
});

describe('play rules', () => {
  it('must follow suit; when void any card is allowed (no forced trump)', () => {
    expect(legalCards(['2S', 'KH', '9S'], [{ seat: 0, card: 'AS' }]).sort()).toEqual(['2S', '9S']);
    expect(legalCards(['2D', 'KH'], [{ seat: 0, card: 'AS' }]).sort()).toEqual(['2D', 'KH']);
  });
  it('highest trump wins, else highest of the led suit', () => {
    const p = (cards: Card[]) => cards.map((card, seat) => ({ seat, card }));
    expect(winningIndex(p(['KS', 'AS', '2H', 'QS']), 'H')).toBe(2);
    expect(winningIndex(p(['KS', 'AD', '3S', 'QS']), 'H')).toBe(0);
    expect(winningIndex(p(['KS', '2H', '3H', 'AS']), 'H')).toBe(2);
    expect(beats('AD', 'KS', 'S', 'H')).toBe(false);
  });
});

describe('scoring', () => {
  const cfg = { doubleOnFailedThirteen: false };
  it('made: bidding team scores the tricks it won, opponents nothing', () => {
    expect(scoreTarneebRound(8, 0, [9, 4], cfg).awarded).toEqual([9, 0]);
  });
  it('failed: bidders lose the bid, opponents score their tricks', () => {
    expect(scoreTarneebRound(9, 1, [6, 7], cfg).awarded).toEqual([6, -9]);
  });
  it('kaboot without bidding 13 = 16; bid 13 made = 26; failed = -16', () => {
    expect(scoreTarneebRound(10, 0, [13, 0], cfg).awarded).toEqual([16, 0]);
    expect(scoreTarneebRound(13, 0, [13, 0], cfg).awarded).toEqual([26, 0]);
    expect(scoreTarneebRound(13, 0, [12, 1], cfg).awarded).toEqual([-16, 1]);
    expect(scoreTarneebRound(13, 0, [12, 1], { doubleOnFailedThirteen: true }).awarded).toEqual([-16, 2]);
  });
});

describe('full games with bots', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %i plays to a winner consistently', (seed) => {
    let s = E.init({}, seed);
    let guard = 0;
    while (!E.isOver(s) && guard++ < 50000) {
      const [seat] = E.pendingSeats(s);
      const a = tarneebBot(s, seat);
      expect(E.legalActions(s, seat)).toContainEqual(a);
      const prev = s;
      s = E.apply(s, seat, a);
      if (s.phase === 'playing') {
        const all = [...s.hands.flat(), ...s.trick.map((p) => p.card), ...s.tricks.flatMap((t) => t.plays.map((p) => p.card))];
        expect(new Set(all).size).toBe(52);
      }
      if (prev.phase === 'playing' && s.phase !== 'playing') {
        const r = s.lastRound!;
        expect(r.tricks[0] + r.tricks[1]).toBe(13);
        expect(r.scoresAfter).toEqual(s.scores);
        // The score sheet keeps who dealt and the whole auction; the last number bid is the contract.
        expect(r.dealer).toBe(prev.dealer);
        expect(r.bids).toEqual(prev.bids);
        const lastBid = [...r.bids].reverse().find((b) => typeof b.bid === 'number')!;
        expect([lastBid.seat, lastBid.bid]).toEqual([r.bidder, r.bid]);
      }
    }
    expect(s.phase).toBe('gameOver');
    const w = s.winnerTeam!;
    expect(s.scores[w]).toBeGreaterThanOrEqual(31);
    expect(s.scores[w]).toBeGreaterThan(s.scores[1 - w]);
  });
});

describe('views', () => {
  it('only show your own hand', () => {
    const s = fresh();
    const v = E.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
    expect(v.handCounts).toEqual([13, 13, 13, 13]);
    expect(suitOf(v.hand[0])).toBeDefined();
  });
});
