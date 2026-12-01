import { buildDeck, rankOf, suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { chooseDiscard, chooseKeep, hokmBot } from '../bot';
import { drawForHakem, hokmEngine as E, leftOf, tricksWon, TWO_DEAL, type HokmAction, type HokmState } from '../engine';

const fresh = (seed = 1, cfg = {}) => E.init({ players: 2, firstHakem: 0, ...cfg }, seed);
const botStep = (s: HokmState) => {
  const seat = E.pendingSeats(s)[0];
  return E.apply(s, seat, hokmBot(s, seat));
};
/** Run bot moves until `stop` holds. */
function until(s: HokmState, stop: (s: HokmState) => boolean): HokmState {
  let st = s;
  for (let i = 0; i < 500 && !stop(st); i++) st = botStep(st);
  return st;
}
const allCards = (s: HokmState) => [...s.hands.flat(), ...s.stock, ...s.discards.flat(), ...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...s.trick.map((p) => p.card)];

describe('two-player Hokm: setup', () => {
  it('first Hakem: face-up cards alternate between the two players until the first ace', () => {
    for (const seed of [1, 2, 7, 42]) {
      const draw = drawForHakem(seed, 2);
      draw.forEach((p, i) => expect(p.seat).toBe(i % 2));
      expect(rankOf(draw[draw.length - 1].card)).toBe('A');
      const s = E.init({ players: 2 }, seed);
      expect(s.hakem).toBe(draw[draw.length - 1].seat);
      expect(s.dealer).toBe(1 - s.hakem);
    }
  });

  it('the dealer gives five cards each; the other 42 form the stock; only two seats', () => {
    const s = fresh(5, { firstHakem: 1 });
    expect(s.hands).toHaveLength(2);
    expect(s.hands[0]).toHaveLength(TWO_DEAL);
    expect(s.hands[1]).toHaveLength(TWO_DEAL);
    expect(s.stock).toHaveLength(42);
    expect(new Set(allCards(s)).size).toBe(52);
    expect(s.dealer).toBe(0);
    expect(leftOf(1, 2)).toBe(0);
    expect(E.pendingSeats(s)).toEqual([1]);
    expect(E.legalActions(s, 0)).toEqual([]);
  });

  it('the Hakem names trump from their five, then both discard face down (Hakem 3, other 2)', () => {
    let s = fresh(3);
    s = E.apply(s, 0, { type: 'trump', suit: 'H' });
    expect(s.phase).toBe('discard');
    expect(E.pendingSeats(s).sort()).toEqual([0, 1]);
    expect(E.legalActions(s, 0)).toHaveLength(10); // C(5,3)
    expect(E.legalActions(s, 1)).toHaveLength(10); // C(5,2)
    expect(E.view(s, 0).discardNeed).toBe(3);
    expect(E.view(s, 1).discardNeed).toBe(2);
    // Wrong number, duplicates or a card not held are refused.
    expect(() => E.apply(s, 0, { type: 'discard', cards: s.hands[0].slice(0, 2) })).toThrow(IllegalActionError);
    expect(() => E.apply(s, 1, { type: 'discard', cards: [s.hands[1][0], s.hands[1][0]] })).toThrow(IllegalActionError);
    expect(() => E.apply(s, 1, { type: 'discard', cards: [s.hands[1][0], s.hands[0][0]] })).toThrow(IllegalActionError);
    // Any order is accepted; the other player discards independently.
    const mine = s.hands[1].slice(0, 2);
    s = E.apply(s, 1, { type: 'discard', cards: [mine[1], mine[0]] });
    expect(E.pendingSeats(s)).toEqual([0]);
    expect(() => E.apply(s, 1, { type: 'discard', cards: s.hands[1].slice(0, 2) })).toThrow(IllegalActionError);
    s = E.apply(s, 0, { type: 'discard', cards: s.hands[0].slice(2) });
    expect(s.phase).toBe('draw');
    expect(s.turn).toBe(0);
    expect(s.hands[0]).toHaveLength(2);
    expect(s.hands[1]).toHaveLength(3);
    expect(s.discards[0]).toHaveLength(3);
    expect(s.discards[1].slice().sort()).toEqual(mine.slice().sort());
  });
});

describe('two-player Hokm: drawing from the stock', () => {
  const toDraw = (seed = 4) => {
    let s = fresh(seed);
    s = E.apply(s, 0, { type: 'trump', suit: 'S' });
    s = E.apply(s, 0, { type: 'discard', cards: s.hands[0].slice(0, 3) });
    return E.apply(s, 1, { type: 'discard', cards: s.hands[1].slice(0, 2) });
  };

  it('keep the top card: the next one is discarded; refuse it: the next one must be kept', () => {
    let s = toDraw();
    const [a, b, c, d] = s.stock;
    s = E.apply(s, 0, { type: 'draw', keep: true });
    expect(s.hands[0]).toContain(a);
    expect(s.discards[0]).toContain(b);
    expect(s.turn).toBe(1);
    s = E.apply(s, 1, { type: 'draw', keep: false });
    expect(s.hands[1]).toContain(d);
    expect(s.hands[1]).not.toContain(c);
    expect(s.discards[1]).toContain(c);
    expect(s.stock).toHaveLength(38);
    expect(() => E.apply(s, 1, { type: 'draw', keep: true })).toThrow(IllegalActionError); // not your turn
  });

  it('only the player on turn sees the top card; the other sees which card was kept, not what', () => {
    let s = toDraw();
    expect(E.view(s, 0).peek).toBe(s.stock[0]);
    expect(E.view(s, 1).peek).toBeNull();
    s = E.apply(s, 0, { type: 'draw', keep: false });
    const mine = E.view(s, 0).lastDraw!;
    const theirs = E.view(s, 1).lastDraw!;
    expect(mine.kept).not.toBeNull();
    expect(mine.thrown).not.toBeNull();
    expect(theirs).toEqual({ seat: 0, keptFirst: false, kept: null, thrown: null });
    expect(E.view(s, 1).myDiscards).toHaveLength(2);
    expect(E.view(s, 1).hand).toHaveLength(3);
    expect(E.view(s, 1).handCounts).toEqual([3, 3]);
  });

  it('alternates from the Hakem until the stock is gone; both hold 13 and the Hakem leads', () => {
    let s = toDraw(9);
    let turns = 0;
    while (s.phase === 'draw') {
      expect(s.turn).toBe(turns % 2 === 0 ? 0 : 1);
      s = E.apply(s, s.turn, { type: 'draw', keep: turns % 3 === 0 });
      turns++;
    }
    expect(turns).toBe(21);
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
    expect(s.hands[0]).toHaveLength(13);
    expect(s.hands[1]).toHaveLength(13);
    expect(s.discards[0].length + s.discards[1].length).toBe(26);
    expect(new Set(allCards(s)).size).toBe(52);
  });
});

describe('two-player Hokm: play and scoring', () => {
  /** A playing state with scripted 13-card hands. */
  function scripted(h0: Card[], h1: Card[], patch: Partial<HokmState> = {}): HokmState {
    const s = fresh(1);
    return { ...s, hands: [h0, h1], stock: [], trump: 'S', phase: 'playing', turn: 0, ...patch };
  }
  const suit = (su: string, ranks: string) => ranks.split(' ').map((r) => `${r}${su}` as Card);

  it('two cards per trick: follow suit if able, else anything; trump wins', () => {
    let s = scripted(suit('H', 'A K'), [...suit('H', '2'), ...suit('S', '2')]);
    s = E.apply(s, 0, { type: 'play', card: 'AH' as Card });
    expect(E.legalActions(s, 1)).toEqual([{ type: 'play', card: '2H' }]);
    s = E.apply(s, 1, { type: 'play', card: '2H' as Card });
    expect(s.tricks).toHaveLength(1);
    expect(s.tricks[0].winner).toBe(0);
    s = E.apply(s, 0, { type: 'play', card: 'KH' as Card });
    expect(E.legalActions(s, 1)).toEqual([{ type: 'play', card: '2S' }]);
    s = E.apply(s, 1, { type: 'play', card: '2S' as Card });
    expect(s.tricks[1].winner).toBe(1);
    expect(s.turn).toBe(1);
  });

  it('first to 7 tricks wins 1 point; the hand stops there', () => {
    const deck = buildDeck();
    const h0 = deck.filter((c) => suitOf(c) === 'H'); // 13 hearts
    const h1 = deck.filter((c) => suitOf(c) === 'D'); // 13 diamonds
    // Hakem (0) leads hearts and wins until the opponent... make it 1-7 by letting seat 1 win the first trick.
    let s = scripted(h0, h1, { turn: 1, trump: 'D' });
    s = E.apply(s, 1, { type: 'play', card: '2D' as Card });
    s = E.apply(s, 0, { type: 'play', card: 'AH' as Card });
    expect(tricksWon(s)).toEqual([0, 1]);
    // Seat 1 leads diamonds (trump) every time and wins.
    s = until(s, (x) => x.phase !== 'playing');
    expect(s.lastHand!.tricks).toEqual([0, 7]);
    expect(s.lastHand!.result).toBe('hakemKot');
    expect(s.scores).toEqual([0, 3]);
    expect(s.lastHand!.nextHakem).toBe(1);
    expect(s.turn).toBe(0); // the old Hakem deals
    s = E.apply(s, 0, { type: 'nextRound' });
    expect(s.hakem).toBe(1);
    expect(s.dealer).toBe(0);
    expect(s.phase).toBe('trump');
  });

  it('a Hakem who takes the first 7 scores a kot (2) and stays Hakem', () => {
    const deck = buildDeck();
    let s = scripted(
      deck.filter((c) => suitOf(c) === 'S'),
      deck.filter((c) => suitOf(c) === 'D'),
    );
    s = until(s, (x) => x.phase !== 'playing');
    expect(s.lastHand!.result).toBe('kot');
    expect(s.scores).toEqual([2, 0]);
    expect(s.lastHand!.nextHakem).toBe(0);
  });

  it('bots finish 20 two-player matches with legal moves and 52 cards always accounted for', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = E.init({ players: 2 }, seed);
      let steps = 0;
      while (!E.isOver(s) && steps < 5000) {
        expect(new Set(allCards(s)).size).toBe(52);
        const seats = E.pendingSeats(s);
        expect(seats.length).toBeGreaterThan(0);
        const seat = seats[0];
        const a: HokmAction = hokmBot(s, seat);
        s = E.apply(s, seat, a);
        steps++;
      }
      expect(E.isOver(s)).toBe(true);
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(7);
      for (const h of s.history) expect(Math.max(...h.tricks)).toBe(7);
    }
  });
});

describe('two-player Hokm: bot', () => {
  it('discards low off-suit cards and keeps trumps and honours', () => {
    const hand = ['AS', '3S', '2H', '4D', 'KC'] as Card[];
    // Any trump beats a king outside trumps in a two-player hand.
    expect(chooseDiscard(hand, 'S', 3).sort()).toEqual(['2H', '4D', 'KC']);
    expect(chooseDiscard(hand, 'S', 2).sort()).toEqual(['2H', '4D']);
  });

  it('keeps trumps and high cards from the stock, refuses small off-suit cards', () => {
    const hand = ['AS', 'KH'] as Card[];
    expect(chooseKeep('2S' as Card, hand, 'S')).toBe(true);
    expect(chooseKeep('QD' as Card, hand, 'S')).toBe(true);
    expect(chooseKeep('5D' as Card, hand, 'S')).toBe(false);
  });

  it('the Hakem with a good trump draw wins clearly more hands than it loses', () => {
    let hakemWins = 0;
    let hands = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = until(E.init({ players: 2, firstHakem: seed % 2 }, seed), (x) => x.phase === 'handOver' || x.phase === 'gameOver');
      hands++;
      if (s.lastHand!.winnerTeam === s.lastHand!.hakem) hakemWins++;
    }
    expect(hakemWins / hands).toBeGreaterThan(0.5);
  });
});

describe('two-player Hokm: view', () => {
  it('never shows the opponent’s hand, discards or the top of the stock', () => {
    let s = fresh(11);
    for (let i = 0; i < 40; i++) {
      for (const seat of [0, 1]) {
        const v = E.view(s, seat);
        expect(v.players).toBe(2);
        const json = JSON.stringify({ ...v, legal: [] });
        for (const c of s.hands[1 - seat]) expect(json.includes(`"${c}"`) && !s.tricks.some((t) => t.plays.some((p) => p.card === c))).toBe(false);
        for (const c of s.discards[1 - seat]) expect(v.myDiscards).not.toContain(c);
        if (s.turn !== seat || s.phase !== 'draw') expect(v.peek).toBeNull();
      }
      s = botStep(s);
    }
  });
});
