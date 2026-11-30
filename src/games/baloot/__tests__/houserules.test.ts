import { rankOf, suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { balootBot } from '../bot';
import { balootEngine as E, isKaweshHand, type BalootAction, type BalootConfig, type BalootState } from '../engine';

const pass: BalootAction = { type: 'bid', call: 'pass' };
const kawesh: BalootAction = { type: 'bid', call: 'kawesh' };
const act = (s: BalootState, a: BalootAction) => E.apply(s, s.turn, a);
const fresh = (cfg: Partial<BalootConfig> = {}, seed = 1) => E.init({ firstDealer: 3, ...cfg }, seed);
const hasCall = (s: BalootState, seat: number, call: string) => E.legalActions(s, seat).some((a) => a.type === 'bid' && a.call === call);

/** Give seat 0 a Kawesh hand (only 7s/8s/9s) by swapping cards with the rest of the deck. */
function withKaweshHand(s: BalootState, seat = 0): BalootState {
  const low = (c: Card) => ['7', '8', '9'].includes(rankOf(c));
  const pool = [...s.hands.flatMap((h, i) => (i === seat ? [] : h)), s.buyerCard!, ...s.stock];
  const want = [...s.hands[seat].filter(low), ...pool.filter(low)].slice(0, 5);
  const rest = [...s.hands[seat], ...pool].filter((c) => !want.includes(c));
  const hands = s.hands.map((h, i) => (i === seat ? want : rest.splice(0, h.length)));
  return { ...s, hands, buyerCard: rest[0], stock: rest.slice(1) };
}

describe('isKaweshHand', () => {
  it('only 7s, 8s and 9s', () => {
    expect(isKaweshHand(['7S', '8S', '9H', '7D', '9C'] as Card[])).toBe(true);
    expect(isKaweshHand(['7S', '8S', '9H', '7D', 'TC'] as Card[])).toBe(false);
    expect(isKaweshHand(['7S', '8S', '9H', '7D', 'JC'] as Card[])).toBe(false);
    expect(isKaweshHand(['7S', '8S', '9H', '7D'] as Card[])).toBe(false);
  });
});

describe('Kawesh (annul the deal)', () => {
  it('is not offered when the house rule is off (default)', () => {
    const s = withKaweshHand(fresh());
    expect(isKaweshHand(s.hands[0])).toBe(true);
    expect(hasCall(s, 0, 'kawesh')).toBe(false);
    expect(() => act(s, kawesh)).toThrow(IllegalActionError);
  });

  it('is offered only to a player holding a Kawesh hand', () => {
    const s = withKaweshHand(fresh({ kawesh: true }));
    expect(hasCall(s, 0, 'kawesh')).toBe(true);
    const s1 = act(s, pass);
    expect(isKaweshHand(s1.hands[1])).toBe(false);
    expect(hasCall(s1, 1, 'kawesh')).toBe(false);
  });

  it('annuls the hand: no score, the next dealer deals a fresh hand', () => {
    const s = withKaweshHand(fresh({ kawesh: true }));
    const cards = s.hands[0].slice();
    const n = act(s, kawesh);
    expect(n.phase).toBe('bidding');
    expect(n.dealer).toBe(0); // dealer 3 → next dealer is the seat to its right (0)
    expect(n.turn).toBe(1);
    expect(n.scores).toEqual([0, 0]);
    expect(n.history).toHaveLength(0);
    expect(n.bids).toEqual([]);
    expect(n.redeals).toBe(1);
    expect(n.lastRedeal).toEqual({ kind: 'kawesh', seat: 0, cards });
    expect(n.hands.map((h) => h.length)).toEqual([5, 5, 5, 5]);
    expect(E.view(n, 2).lastRedeal).toEqual({ kind: 'kawesh', seat: 0, cards });
  });

  it('may be called later in the first round (after a Hokum bid), not in the second', () => {
    let s = withKaweshHand(fresh({ kawesh: true }), 2);
    s = act(s, pass);
    s = act(s, { type: 'bid', call: 'hokum', suit: suitOf(s.buyerCard!) });
    expect(s.turn).toBe(2);
    expect(hasCall(s, 2, 'kawesh')).toBe(true);
    // Everyone passes → second round: no Kawesh any more.
    let t = withKaweshHand(fresh({ kawesh: true }), 2);
    for (let i = 0; i < 4; i++) t = act(t, pass);
    expect(t.bidding?.round).toBe(2);
    t = act(act(t, pass), pass);
    expect(t.turn).toBe(2);
    expect(hasCall(t, 2, 'kawesh')).toBe(false);
  });

  it('a played round clears the redeal notice', () => {
    let s = act(withKaweshHand(fresh({ kawesh: true })), kawesh);
    expect(s.lastRedeal?.kind).toBe('kawesh');
    s = act(s, { type: 'bid', call: 'sun' }); // seat 1 buys Sun
    expect(s.lastRedeal?.kind).toBe('kawesh'); // unchanged during this deal…
    expect(E.view(s, 0).lastRedeal).toBeNull(); // …but only shown while bidding
  });

  it('bots call Kawesh with such a hand', () => {
    const s = withKaweshHand(fresh({ kawesh: true }));
    expect(balootBot(s, 0)).toEqual(kawesh);
  });

  it("bots don't annul a deal their partner has bid on", () => {
    let s = withKaweshHand(fresh({ kawesh: true }), 2);
    s = act(s, { type: 'bid', call: 'hokum', suit: suitOf(s.buyerCard!) }); // seat 0 (partner of 2)
    s = act(s, pass);
    expect(hasCall(s, 2, 'kawesh')).toBe(true);
    expect(balootBot(s, 2)).not.toEqual(kawesh);
  });
});

describe('all-pass redeal notice', () => {
  it('records why the deal was thrown in', () => {
    let s = fresh();
    for (let i = 0; i < 8; i++) s = act(s, pass);
    expect(s.lastRedeal).toEqual({ kind: 'allPass' });
    expect(s.dealer).toBe(0);
    expect(E.view(s, 1).lastRedeal).toEqual({ kind: 'allPass' });
  });
});

describe('Ashkal in the second round (Riyadh)', () => {
  const toRound2 = (cfg: Partial<BalootConfig>) => {
    let s = fresh(cfg);
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.bidding?.round).toBe(2);
    return s;
  };

  it('is not offered in round 2 by default', () => {
    let s = toRound2({});
    s = act(act(s, pass), pass);
    expect(s.turn).toBe(2);
    expect(hasCall(s, 2, 'ashkal')).toBe(false);
  });

  it('third and fourth players only; partner takes the buyer card as Sun declarer', () => {
    let s = toRound2({ ashkalRound2: true });
    expect(hasCall(s, 0, 'ashkal')).toBe(false);
    s = act(s, pass);
    expect(hasCall(s, 1, 'ashkal')).toBe(false);
    s = act(s, pass);
    expect(hasCall(s, 2, 'ashkal')).toBe(true);
    const buyer = s.buyerCard!;
    s = act(s, { type: 'bid', call: 'ashkal' });
    expect(s.contract).toMatchObject({ mode: 'sun', bidder: 2, declarer: 0, trump: null });
    expect(s.hands[0]).toContain(buyer);
    expect(s.hands.map((h) => h.length)).toEqual([8, 8, 8, 8]);
  });

  it('the dealer may Ashkal after a round-2 Hokum (like Sun)', () => {
    let s = toRound2({ ashkalRound2: true });
    const other = (['S', 'H', 'D', 'C'] as const).find((x) => x !== suitOf(s.buyerCard!))!;
    s = act(s, { type: 'bid', call: 'hokum', suit: other });
    s = act(act(s, pass), pass);
    expect(s.turn).toBe(3);
    expect(hasCall(s, 3, 'ashkal')).toBe(true);
    s = act(s, { type: 'bid', call: 'ashkal' });
    expect(s.contract).toMatchObject({ mode: 'sun', bidder: 3, declarer: 1 });
  });
});
