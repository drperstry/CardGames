import { buildDeck, suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { bestContract, estimateNoTrump, tarneebBot } from '../bot';
import {
  bidRank,
  hasLongSuit,
  isWorthlessHand,
  scoreTarneebRound,
  tarneebEngine as E,
  throwInReason,
  winningIndex,
  type TarneebAction,
  type TarneebConfig,
  type TarneebState,
} from '../engine';

const act = (s: TarneebState, a: TarneebAction) => E.apply(s, s.turn, a);
const pass: TarneebAction = { type: 'pass' };
const fresh = (cfg: Partial<TarneebConfig> = {}, seed = 1) => E.init({ firstDealer: 3, ...cfg }, seed); // seat 0 opens
const egy = (cfg: Partial<TarneebConfig> = {}, seed = 1) => fresh({ variant: 'egyptian', ...cfg }, seed);
const bid = (n: number, suit?: 'C' | 'D' | 'H' | 'S' | 'NT'): TarneebAction => (suit ? { type: 'bid', bid: n, suit } : { type: 'bid', bid: n });
const legalTypes = (s: TarneebState) => new Set(E.legalActions(s, s.turn).map((a) => a.type));

/** Replace the hands with fixed ones (13 cards each, all 52 used). */
function withHands(s: TarneebState, hands: Card[][]): TarneebState {
  expect(new Set(hands.flat()).size).toBe(52);
  return { ...s, hands };
}

// Seat 0: worthless (no A, no Kx, no Qxx, no Jxxx). Seat 1: ten spades.
const WEAK: Card[] = ['KS', 'QH', '2H', 'JD', '3D', '2D', 'TC', '9C', '8C', '7C', '6C', '5C', '4C'];
const LONG: Card[] = ['AS', 'QS', 'JS', 'TS', '9S', '8S', '7S', '6S', '5S', '4S', 'AH', 'AD', 'AC'];
function throwInHands(): Card[][] {
  const used = new Set([...WEAK, ...LONG]);
  const rest = buildDeck().filter((c) => !used.has(c));
  return [WEAK, LONG, rest.slice(0, 13), rest.slice(13)];
}

describe('Egyptian auction (pagat)', () => {
  it('denominations rank ♣ < ♦ < ♥ < ♠ < NT; a higher number beats any suit', () => {
    expect(bidRank(7, 'NT')).toBeGreaterThan(bidRank(7, 'S'));
    expect(bidRank(7, 'D')).toBeGreaterThan(bidRank(7, 'C'));
    expect(bidRank(8, 'C')).toBeGreaterThan(bidRank(7, 'NT'));
    let s = egy();
    const bids = () => E.legalActions(s, s.turn).filter((a) => a.type === 'bid');
    expect(bids()).toHaveLength(35); // 7♣ … 13NT
    s = act(s, bid(7, 'H'));
    expect(bids()[0]).toEqual(bid(7, 'S'));
    expect(bids()).toHaveLength(35 - 3);
    expect(() => act(s, bid(7, 'D'))).toThrow(IllegalActionError);
  });

  it('passing is not final and three passes do not end it — the high bidder may raise', () => {
    let s = egy();
    s = act(s, bid(7, 'C')); // seat 0
    s = act(s, pass); // 1
    s = act(s, pass); // 2
    s = act(s, pass); // 3
    expect(s.phase).toBe('bidding');
    expect(s.turn).toBe(0);
    s = act(s, bid(8, 'C')); // seat 0 raises its own bid
    s = act(s, bid(8, 'H')); // seat 1 bids after passing earlier
    expect(s.high).toEqual({ seat: 1, bid: 8, suit: 'H' });
  });

  it('ends after four calls without a bid; the declarer leads with the named trump', () => {
    let s = egy();
    s = act(s, pass);
    s = act(s, bid(9, 'S')); // seat 1
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.phase).toBe('playing');
    expect(s.trump).toBe('S');
    expect(s.turn).toBe(1);
  });

  it('No trump: no card trumps, highest of the led suit wins', () => {
    let s = egy();
    s = act(s, bid(7, 'NT'));
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.trump).toBe('NT');
    const plays = [
      { seat: 0, card: '5H' as Card },
      { seat: 1, card: '2S' as Card },
      { seat: 2, card: 'KH' as Card },
      { seat: 3, card: 'AS' as Card },
    ];
    expect(winningIndex(plays, null)).toBe(2);
  });

  it('all four pass → the same dealer redeals', () => {
    let s = egy();
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.phase).toBe('bidding');
    expect(s.dealer).toBe(3);
    expect(s.redeals).toBe(1);
  });

  it('dealer must bid applies when the first three pass', () => {
    let s = egy({ dealerMustBid: true });
    for (let i = 0; i < 3; i++) s = act(s, pass);
    expect(legalTypes(s).has('pass')).toBe(false);
  });

  it('only an opponent of the high bidder may double; a double is not a bid and a new bid cancels it', () => {
    let s = egy();
    s = act(s, bid(8, 'H')); // seat 0
    expect(legalTypes(s).has('double')).toBe(true); // seat 1 (opponent)
    s = act(s, pass); // 1
    expect(legalTypes(s).has('double')).toBe(false); // seat 2 is the partner
    s = act(s, pass); // 2
    s = act(s, { type: 'double' }); // 3
    expect(s.doubled).toBe(2);
    expect(legalTypes(s).has('redouble')).toBe(false); // redouble is a house rule (off)
    s = act(s, bid(9, 'C')); // seat 0 bids on: the double is gone
    expect(s.doubled).toBe(1);
  });

  it('a doubled contract can be played; redouble (house rule) by the bidding side', () => {
    let s = egy({ redouble: true });
    s = act(s, bid(10, 'H')); // 0
    s = act(s, { type: 'double' }); // 1
    expect(legalTypes(s).has('double')).toBe(false);
    expect(legalTypes(s).has('redouble')).toBe(true); // seat 2, partner of the bidder
    s = act(s, { type: 'redouble' }); // 2
    expect(s.doubled).toBe(4);
    s = act(s, pass); // 3
    expect(s.phase).toBe('bidding');
    s = act(s, pass); // 0: double, redouble, pass, pass = a full round without a bid
    expect(s.phase).toBe('playing');
    expect(s.doubled).toBe(4);
  });

  it('pagat example: 10♥ doubled — 11 tricks = 22, 8 tricks = −20 and the opponents 5, 13 tricks = 32', () => {
    expect(scoreTarneebRound(10, 0, [11, 2], { doubleOnFailedThirteen: false }, 2).awarded).toEqual([22, 0]);
    expect(scoreTarneebRound(10, 0, [8, 5], { doubleOnFailedThirteen: false }, 2).awarded).toEqual([-20, 5]);
    expect(scoreTarneebRound(10, 0, [13, 0], { doubleOnFailedThirteen: false }, 2).awarded).toEqual([32, 0]);
    expect(scoreTarneebRound(10, 1, [2, 11], { doubleOnFailedThirteen: false }, 4).awarded).toEqual([0, 44]);
  });

  it('the hand summary records the multiplier and the denomination', () => {
    let s = egy({}, 7);
    s = act(s, bid(7, 'NT'));
    s = act(s, { type: 'double' });
    for (let i = 0; i < 3; i++) s = act(s, pass); // double + 3 passes = a full round
    while (s.phase === 'playing') s = act(s, E.legalActions(s, s.turn)[0]);
    expect(s.lastRound!.mult).toBe(2);
    expect(s.lastRound!.trump).toBe('NT');
    expect(Math.abs(s.lastRound!.awarded[0]) % 2).toBe(0);
  });
});

describe('Lebanese one-bid auction (pagat)', () => {
  it('everyone speaks once; the dealer only has to equal the high bid', () => {
    let s = fresh({ auction: 'oneBid' });
    s = act(s, bid(8)); // 0
    s = act(s, bid(9)); // 1
    const minOf = (st: TarneebState) => (E.legalActions(st, st.turn).find((a) => a.type === 'bid') as { bid: number }).bid;
    expect(minOf(s)).toBe(10); // seat 2 must go higher
    s = act(s, pass); // 2
    expect(s.turn).toBe(3);
    expect(minOf(s)).toBe(9); // dealer may equal 9
    s = act(s, bid(9));
    expect(s.phase).toBe('trump');
    expect(s.high).toEqual({ seat: 3, bid: 9 });
  });

  it('bids cannot be raised: after the dealer speaks the high bidder names trump', () => {
    let s = fresh({ auction: 'oneBid' });
    s = act(s, bid(7)); // 0
    s = act(s, pass);
    s = act(s, pass);
    s = act(s, pass); // dealer passes
    expect(s.phase).toBe('trump');
    expect(s.turn).toBe(0);
  });

  it('a 13 does not stop the dealer from equalling it', () => {
    let s = fresh({ auction: 'oneBid' });
    s = act(s, bid(13));
    expect(s.phase).toBe('bidding');
    s = act(s, pass);
    s = act(s, pass);
    expect(E.legalActions(s, s.turn)).toEqual([pass, bid(13)]);
  });

  it('all pass → same dealer; dealer-must-bid forces the dealer', () => {
    let s = fresh({ auction: 'oneBid' });
    for (let i = 0; i < 4; i++) s = act(s, pass);
    expect(s.phase).toBe('bidding');
    expect(s.dealer).toBe(3);
    let f = fresh({ auction: 'oneBid', dealerMustBid: true });
    for (let i = 0; i < 3; i++) f = act(f, pass);
    expect(legalTypes(f).has('pass')).toBe(false);
    f = act(f, bid(7));
    expect(f.phase).toBe('trump');
  });
});

describe('No trump in the classic game (house rule)', () => {
  it('the declarer may name No trump only when the rule is on', () => {
    let s = act(fresh(), bid(13));
    expect(E.legalActions(s, s.turn).some((a) => a.type === 'trump' && a.suit === 'NT')).toBe(false);
    s = act(fresh({ noTrump: true }), bid(13));
    s = act(s, { type: 'trump', suit: 'NT' });
    expect(s.phase).toBe('playing');
    expect(s.trump).toBe('NT');
  });
});

describe('throw-ins (pagat, house rule)', () => {
  it('recognises a worthless hand and a 10-card suit', () => {
    expect(isWorthlessHand(WEAK)).toBe(true);
    expect(isWorthlessHand(['KS', ...WEAK.slice(1, 12), 'AS'] as Card[])).toBe(false);
    expect(isWorthlessHand(['KS', '2S', ...WEAK.slice(2)] as Card[])).toBe(false); // Kx guards
    expect(hasLongSuit(LONG)).toBe(true);
    expect(hasLongSuit(WEAK)).toBe(false);
  });

  it('off by default', () => {
    const s = withHands(fresh(), throwInHands());
    expect(throwInReason(s, 0)).toBeNull();
    expect(legalTypes(s).has('throwIn')).toBe(false);
  });

  it('a worthless hand may be thrown in before speaking; the next dealer deals', () => {
    const s = withHands(fresh({ throwIns: true }), throwInHands());
    expect(throwInReason(s, 0)).toBe('weak');
    const after = act(s, { type: 'throwIn' });
    expect(after.phase).toBe('bidding');
    expect(after.dealer).toBe(0);
    expect(after.thrownIn).toEqual({ seat: 0, reason: 'weak' });
    expect(after.bids).toEqual([]);
  });

  it('only before your first call', () => {
    let s = withHands(fresh({ throwIns: true }), throwInHands());
    s = act(s, bid(7));
    s = act(s, pass);
    s = act(s, pass);
    s = act(s, bid(8)); // seat 3
    expect(s.turn).toBe(0);
    expect(legalTypes(s).has('throwIn')).toBe(false);
  });

  it('10+ of a suit: only pass, bid 13 or throw in (same dealer redeals)', () => {
    let s = withHands(fresh({ throwIns: true }), throwInHands());
    s = act(s, pass); // seat 0
    expect(E.legalActions(s, 1)).toEqual([pass, bid(13), { type: 'throwIn' }]);
    s = act(s, { type: 'throwIn' });
    expect(s.dealer).toBe(3);
    expect(s.redeals).toBe(1);
    expect(s.thrownIn).toEqual({ seat: 1, reason: 'long' });
    s = act(s, pass);
    expect(s.thrownIn).toBeNull(); // notice clears on the next call
  });

  it('Egyptian: the long hand may only bid 13 (any suit) or pass/double', () => {
    let s = withHands(egy({ throwIns: true }), throwInHands());
    s = act(s, bid(8, 'C')); // seat 0
    const legal = E.legalActions(s, 1);
    expect(legal.filter((a) => a.type === 'bid').every((a) => a.type === 'bid' && a.bid === 13)).toBe(true);
    expect(legal.some((a) => a.type === 'double')).toBe(true);
  });
});

describe('bot in the variants', () => {
  it('values No trump only with stoppers everywhere', () => {
    const balanced: Card[] = ['AS', 'KS', '5S', 'AH', 'KH', '4H', 'AD', 'QD', '3D', '2D', 'AC', 'JC', '7C'];
    expect(bestContract(balanced, true).suit).toBe('NT');
    const voidish: Card[] = ['AS', 'KS', 'QS', 'JS', 'TS', '9S', 'AH', 'KH', '4H', '3H', '2H', '3D', '2D'];
    expect(estimateNoTrump(voidish)).toBeLessThan(bestContract(voidish, false).tricks);
  });

  it('throws in a worthless hand and plays legal Egyptian / one-bid / throw-in games to the end', () => {
    const s = withHands(fresh({ throwIns: true }), throwInHands());
    expect(tarneebBot(s, 0)).toEqual({ type: 'throwIn' });
    const configs: Partial<TarneebConfig>[] = [
      { variant: 'egyptian', redouble: true, throwIns: true },
      { auction: 'oneBid', noTrump: true, throwIns: true, dealerMustBid: true },
      { variant: 'egyptian', dealerMustBid: true },
    ];
    let nt = 0;
    for (const cfg of configs) {
      for (let seed = 1; seed <= 15; seed++) {
        let st = E.init({ ...cfg, targetScore: 31 }, seed);
        let guard = 0;
        while (st.phase !== 'gameOver' && guard++ < 5000) {
          const seat = E.pendingSeats(st)[0];
          const a = tarneebBot(st, seat);
          st = E.apply(st, seat, a); // throws if illegal
        }
        expect(st.phase).toBe('gameOver');
        const total = st.history.reduce((acc, r) => [acc[0] + r.awarded[0], acc[1] + r.awarded[1]], [0, 0]);
        expect(total).toEqual(st.scores);
        nt += st.history.filter((r) => r.trump === 'NT').length;
        for (const r of st.history) expect(r.trump === 'NT' || suitOf(`2${r.trump}` as Card) === r.trump).toBe(true);
      }
    }
    expect(nt).toBeGreaterThan(0);
  });

  it('doubles an opponent contract it expects to set, and never its own side', () => {
    // Seat 1 holds all four aces and kings in three suits; seat 0 bids 11♥.
    const strong: Card[] = ['AS', 'KS', 'QS', 'AH', 'KH', 'QH', 'AD', 'KD', 'QD', 'AC', 'KC', '2C', '3C'];
    const others = buildDeck().filter((c) => !strong.includes(c));
    let s = withHands(egy(), [others.slice(0, 13), strong, others.slice(13, 26), others.slice(26)]);
    s = act(s, bid(11, 'H'));
    expect(tarneebBot(s, 1)).toEqual({ type: 'double' });
    s = act(s, pass); // seat 1 passes instead
    expect(tarneebBot(s, 2).type).not.toBe('double');
  });
});
