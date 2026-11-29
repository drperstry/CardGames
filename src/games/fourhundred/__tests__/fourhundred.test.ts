import { buildDeck, suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { estimateTricks, fourHundredBot } from '../bot';
import {
  beats,
  bidValue,
  DEFAULT_FOURHUNDRED_CONFIG as D,
  fourHundredEngine as E,
  legalCards,
  minBidFor,
  requiredTotal,
  scoreRound,
  teamQualifies,
  winningIndex,
  type FourHundredAction,
  type FourHundredConfig,
  type FourHundredState,
} from '../engine';

const act = (s: FourHundredState, a: FourHundredAction) => E.apply(s, s.turn, a);
const bid = (n: number): FourHundredAction => ({ type: 'bid', bid: n });
const fresh = (seed = 1, cfg: Partial<FourHundredConfig> = {}) => E.init({ firstDealer: 3, ...cfg }, seed); // seat 0 opens
const cfg = (p: Partial<FourHundredConfig> = {}): FourHundredConfig => ({ ...D, ...p });
const bidsOf = (s: FourHundredState) => E.legalActions(s, s.turn).flatMap((a) => (a.type === 'bid' ? [a.bid] : []));

/** Play the rest of the deal with bots. */
function playOut(s: FourHundredState): FourHundredState {
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 100) s = act(s, fourHundredBot(s, s.turn));
  return s;
}

describe('deal', () => {
  it('13 cards each from a full deck, deterministic per seed, dealer-right bids first', () => {
    const s = fresh();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(fresh(7).hands).toEqual(fresh(7).hands);
    expect(fresh(7).hands).not.toEqual(fresh(8).hands);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('bidding');
  });
});

describe('rules helpers', () => {
  it('hearts are always trump; otherwise the highest card of the led suit wins', () => {
    expect(beats('2H', 'AS', 'S')).toBe(true);
    expect(beats('AS', '2H', 'S')).toBe(false);
    expect(beats('KS', 'QS', 'S')).toBe(true);
    expect(beats('AD', '2S', 'S')).toBe(false); // discard never wins
    const plays = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: 'AS' as Card },
      { seat: 2, card: '3H' as Card },
      { seat: 3, card: 'AH' as Card },
    ];
    expect(winningIndex(plays)).toBe(3);
    expect(winningIndex(plays.slice(0, 2))).toBe(1);
  });

  it('must follow suit; when void, any card (no obligation to trump)', () => {
    const hand: Card[] = ['2S', 'KH', 'AD'];
    expect(legalCards(hand, [{ seat: 0, card: '5S' }])).toEqual(['2S']);
    expect(legalCards(hand, [{ seat: 0, card: '5C' }])).toEqual(hand);
    expect(legalCards(hand, [])).toEqual(hand);
  });

  it('minimum bid rises with the player\'s score: 2 / 3 at 30 / 4 at 40 / 5 at 50', () => {
    expect([0, 29, 30, 39, 40, 49, 50, 80, -10].map((x) => minBidFor(x, D))).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 2]);
    expect(minBidFor(55, { risingMinBid: false })).toBe(2);
  });

  it('bids must total 11; variant raises it with the top score (12 / 13 / 14)', () => {
    expect(requiredTotal([45, 0, 0, 0], D)).toBe(11);
    const r = { risingTotal: true };
    expect(requiredTotal([29, 0, 0, -5], r)).toBe(11);
    expect(requiredTotal([0, 30, 0, 0], r)).toBe(12);
    expect(requiredTotal([0, 0, 41, 10], r)).toBe(13);
    expect(requiredTotal([52, 0, 0, 0], r)).toBe(14);
  });

  it('score table (Jawaker): 2,3,4 → face; 5→10, 6→12, 7→14, 8→16, 9→27, 10–13→40', () => {
    const v = (b: number, score = 0) => bidValue(b, score, D);
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((b) => v(b))).toEqual([2, 3, 4, 10, 12, 14, 16, 27, 40, 40, 40, 40]);
    // On 30+, 5 and 6 drop to face value; 7 still counts 14.
    expect([5, 6, 7].map((b) => v(b, 30))).toEqual([5, 6, 14]);
    expect(bidValue(5, 30, { ...D, reduceFiveSix: false })).toBe(10);
  });

  it('score table (pagat Lebanese): 10→30, 11→33, 12→36, 13 decides the game', () => {
    const p = { ...D, highBids: 'pagat' as const };
    expect([9, 10, 11, 12].map((b) => bidValue(b, 0, p))).toEqual([27, 30, 33, 36]);
    expect(bidValue(13, 0, p)).toBeNull();
  });

  it('made bids score their value (extra tricks are worth nothing); failed bids lose it', () => {
    const r = scoreRound([3, 5, 2, 4], [6, 4, 2, 1], [0, 0, 0, 0], cfg());
    expect(r.made).toEqual([true, false, true, false]);
    expect(r.awarded).toEqual([3, -10, 2, -4]);
    // The penalty uses the player's own pre-deal score for 5/6.
    expect(scoreRound([5, 2, 2, 2], [4, 3, 3, 3], [35, 0, 0, 0], cfg()).awarded).toEqual([-5, 2, 2, 2]);
  });

  it('win: one partner reaches the target while the other is positive', () => {
    expect(teamQualifies([41, 0, 1, 0], 0, 41)).toBe(true);
    expect(teamQualifies([41, 0, 0, 0], 0, 41)).toBe(false); // partner must be > 0
    expect(teamQualifies([41, 0, -3, 0], 0, 41)).toBe(false);
    expect(teamQualifies([0, 5, 0, 44], 1, 41)).toBe(true);
    expect(teamQualifies([0, 5, 0, 44], 1, 44)).toBe(true);
    expect(teamQualifies([0, 5, 0, 43], 1, 44)).toBe(false);
  });
});

describe('bidding', () => {
  it('everyone bids exactly once anticlockwise, dealer last; no passing; 2–13', () => {
    let s = fresh();
    expect(bidsOf(s)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(E.legalActions(s, 0).some((a) => a.type !== 'bid')).toBe(false);
    s = act(s, bid(3));
    expect(s.turn).toBe(1);
    s = act(s, bid(2));
    s = act(s, bid(4));
    expect(s.turn).toBe(3); // dealer
    s = act(s, bid(2));
    expect(s.phase).toBe('playing');
    expect(s.bids).toEqual([3, 2, 4, 2]);
    expect(s.turn).toBe(0); // dealer's right leads
  });

  it('a total under 11 throws the deal in and the deal passes to the right', () => {
    let s = fresh(3);
    const before = s.hands;
    for (const b of [2, 3, 2, 3]) s = act(s, bid(b)); // 10
    expect(s.phase).toBe('bidding');
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(1);
    expect(s.redeals).toBe(1);
    expect(s.hands).not.toEqual(before);
    expect(s.lastRedeal).toEqual({ bids: [2, 3, 2, 3], total: 10, required: 11 });
    expect(s.bids).toEqual([null, null, null, null]);
    // The notice clears once a deal is played.
    for (const b of [3, 3, 3, 2]) s = act(s, bid(b));
    expect(s.phase).toBe('playing');
    expect(s.lastRedeal).toBeNull();
  });

  it('exactly 11 is enough', () => {
    let s = fresh(3);
    for (const b of [2, 3, 2, 4]) s = act(s, bid(b));
    expect(s.phase).toBe('playing');
  });

  it('a player on 30+ may not bid 2', () => {
    let s = fresh(4);
    s = { ...s, scores: [30, 0, 40, 50] };
    expect(bidsOf(s)[0]).toBe(3);
    s = act(s, bid(3));
    expect(bidsOf(s)[0]).toBe(2);
    s = act(s, bid(2));
    expect(bidsOf(s)[0]).toBe(4);
    expect(() => act(s, bid(3))).toThrow(IllegalActionError);
    s = act(s, bid(4));
    expect(bidsOf(s)[0]).toBe(5);
  });

  it('rejects out-of-turn actions and plays during bidding', () => {
    const s = fresh();
    expect(() => E.apply(s, 2, bid(4))).toThrow(IllegalActionError);
    expect(() => E.apply(s, 0, { type: 'play', card: s.hands[0][0] })).toThrow(IllegalActionError);
  });
});

describe('play & scoring', () => {
  /** Construct a deal with known hands: seat 0 holds all 13 hearts. */
  function rigged(bids: number[], scores = [0, 0, 0, 0], c: Partial<FourHundredConfig> = {}): FourHundredState {
    const deck = buildDeck();
    const hearts = deck.filter((x) => suitOf(x) === 'H');
    const rest = deck.filter((x) => suitOf(x) !== 'H');
    let s = fresh(1, c);
    s = { ...s, scores, hands: [hearts, rest.slice(0, 13), rest.slice(13, 26), rest.slice(26, 39)] };
    for (const b of bids) s = act(s, bid(b));
    return s;
  }

  it('the winner of a trick leads the next; 13 tricks end the deal', () => {
    let s = rigged([13, 2, 2, 2]);
    expect(s.phase).toBe('playing');
    s = act(s, { type: 'play', card: s.hands[0][0] });
    for (let i = 0; i < 3; i++) s = act(s, fourHundredBot(s, s.turn));
    expect(s.tricks[0].winner).toBe(0);
    expect(s.turn).toBe(0);
    s = playOut(s);
    expect(s.tricks).toHaveLength(13);
  });

  it('Jawaker table: 13 made scores 40; others failing lose their bids', () => {
    const s = playOut(rigged([13, 2, 2, 2]));
    expect(s.lastRound!.tricks).toEqual([13, 0, 0, 0]);
    expect(s.lastRound!.awarded).toEqual([40, -2, -2, -2]);
    expect(s.scores).toEqual([40, -2, -2, -2]);
    expect(s.phase).toBe('roundOver'); // partner is negative → no win yet
    expect(s.turn).toBe(0); // next dealer deals
  });

  it('pagat table: a made 13 wins the game for the team regardless of the partner', () => {
    const s = playOut(rigged([13, 2, 2, 2], [0, 0, -20, 30], { highBids: 'pagat', risingMinBid: false }));
    expect(s.phase).toBe('gameOver');
    expect(s.winnerTeam).toBe(0);
    expect(s.lastRound!.thirteen).toEqual({ seat: 0, made: true });
  });

  it('pagat table: a failed 13 loses the game', () => {
    // Seat 1 bids 13 but holds no hearts.
    let s = fresh(1, { highBids: 'pagat' });
    const deck = buildDeck();
    const hearts = deck.filter((x) => suitOf(x) === 'H');
    const rest = deck.filter((x) => suitOf(x) !== 'H');
    s = { ...s, hands: [hearts, rest.slice(0, 13), rest.slice(13, 26), rest.slice(26, 39)] };
    for (const b of [2, 13, 2, 2]) s = act(s, bid(b));
    s = playOut(s);
    expect(s.winnerTeam).toBe(0);
    expect(s.lastRound!.thirteen).toEqual({ seat: 1, made: false });
  });

  it('reaching 41 with a positive partner wins the game', () => {
    const s = playOut(rigged([13, 2, 2, 2], [5, 0, 3, 0]));
    expect(s.scores[0]).toBe(45);
    expect(s.scores[2]).toBe(1);
    expect(s.phase).toBe('gameOver');
    expect(s.winnerTeam).toBe(0);
  });

  it('both teams qualifying on the same deal: higher partnership total wins', () => {
    // Team 1 already qualifies and keeps qualifying (seat 3 loses 2 → 48).
    const s = playOut(rigged([13, 2, 2, 2], [10, 45, 3, 50], { risingMinBid: false }));
    expect(s.scores).toEqual([50, 43, 1, 48]);
    expect(s.winnerTeam).toBe(1); // 91 vs 51
  });

  it('nextRound deals a fresh hand with the dealer moved right', () => {
    let s = playOut(rigged([13, 2, 2, 2]));
    s = act(s, { type: 'nextRound' });
    expect(s).toMatchObject({ phase: 'bidding', dealer: 0, turn: 1, round: 1 });
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
  });
});

describe('view', () => {
  it('hides other hands and exposes my bid values', () => {
    const s = fresh();
    const v = E.view(s, 2);
    expect(v.hand).toEqual(s.hands[2]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
    expect(v.handCounts).toEqual([13, 13, 13, 13]);
    expect(v.bidValues[5]).toBe(10);
    expect(v.requiredTotal).toBe(11);
    expect(v.legal).toEqual([]);
  });
});

describe('bots', () => {
  it('estimates strong hands higher than weak ones', () => {
    expect(estimateTricks(['AH', 'KH', 'QH', 'JH', 'TH', '9H', 'AS', 'AD', 'AC', 'KS', 'KD', 'KC', '2S'])).toBeGreaterThan(9);
    expect(estimateTricks(['2S', '3S', '4S', '5D', '6D', '7D', '2C', '3C', '4C', '5C', '6S', '7S', '8D'])).toBeLessThan(1);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('bot-only match %i finishes with consistent scores', (seed) => {
    let s = E.init({}, seed);
    let steps = 0;
    while (!E.isOver(s) && steps++ < 20000) {
      const seat = E.pendingSeats(s)[0];
      s = E.apply(s, seat, fourHundredBot(s, seat));
      if (s.phase === 'playing') expect(s.hands.flat().length + s.tricks.length * 4 + s.trick.length).toBe(52);
    }
    expect(E.isOver(s)).toBe(true);
    // Scores are the sum of the round awards.
    const sum = [0, 0, 0, 0];
    s.history.forEach((r) => r.awarded.forEach((a, i) => (sum[i] += a)));
    expect(s.scores).toEqual(sum);
    expect(s.history.every((r) => r.bids.reduce((a, b) => a + b, 0) >= 11)).toBe(true);
    expect(s.history.every((r) => r.tricks.reduce((a, b) => a + b, 0) === 13)).toBe(true);
    expect(teamQualifies(s.scores, s.winnerTeam!, 41)).toBe(true);
  });
});
