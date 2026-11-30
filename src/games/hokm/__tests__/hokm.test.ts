import { rankOf, suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { chooseTrump, hokmBot } from '../bot';
import {
  beats,
  drawForHakem,
  hokmEngine as E,
  leftOf,
  legalCards,
  scoreHokmHand,
  tricksWon,
  winningIndex,
  type HokmAction,
  type HokmState,
} from '../engine';

const act = (s: HokmState, a: HokmAction) => E.apply(s, s.turn, a);
const fresh = (seed = 1, cfg = {}) => E.init({ firstHakem: 0, ...cfg }, seed);

/** Play the current hand with the bot until it ends. */
function playOut(s: HokmState): HokmState {
  let st = s;
  for (let i = 0; i < 200 && st.phase !== 'handOver' && st.phase !== 'gameOver'; i++) st = act(st, hokmBot(st, st.turn));
  return st;
}

/**
 * A playing state with fixed hands: seat i holds `hands[i]`, Hakem 0, trump as given.
 * Hands may be shorter than 13 to script a few tricks.
 */
function scripted(hands: Card[][], trump: 'S' | 'H' | 'D' | 'C', patch: Partial<HokmState> = {}): HokmState {
  const s = fresh();
  return { ...s, hands, trump, phase: 'playing', turn: s.hakem, ...patch };
}

describe('choosing the first Hakem', () => {
  it('cards go face up one at a time from seat 0 anticlockwise until the first ace', () => {
    for (const seed of [1, 2, 3, 99, 12345]) {
      const draw = drawForHakem(seed);
      draw.forEach((p, i) => expect(p.seat).toBe(i % 4));
      expect(rankOf(draw[draw.length - 1].card)).toBe('A');
      expect(draw.slice(0, -1).every((p) => rankOf(p.card) !== 'A')).toBe(true);
      const s = E.init({}, seed);
      expect(s.aceDraw).toEqual(draw);
      expect(s.hakem).toBe(draw[draw.length - 1].seat);
    }
  });

  it('the dealer sits to the Hakem’s left and the Hakem speaks first', () => {
    for (let h = 0; h < 4; h++) {
      const s = fresh(3, { firstHakem: h });
      expect(s.dealer).toBe(leftOf(h));
      expect(s.dealer).toBe((h + 3) % 4);
      expect(s.turn).toBe(h);
      expect(s.phase).toBe('trump');
    }
  });

  it('every seat becomes the first Hakem for some seed', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 60; seed++) seen.add(E.init({}, seed).hakem);
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('deal', () => {
  it('13 cards each from one 52-card deck, deterministic per seed', () => {
    const s = fresh(7);
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(fresh(7).hands).toEqual(s.hands);
    expect(fresh(8).hands).not.toEqual(s.hands);
  });

  it('only the Hakem holds cards (their first five) while trump is chosen', () => {
    const s = fresh(4, { firstHakem: 2 });
    const hv = E.view(s, 2);
    expect(hv.hand).toEqual(s.hands[2].slice(0, 5));
    expect(hv.handCounts).toEqual([0, 0, 5, 0]);
    for (const seat of [0, 1, 3]) {
      expect(E.view(s, seat).hand).toEqual([]);
      expect(E.legalActions(s, seat)).toEqual([]);
    }
    expect(E.legalActions(s, 2).map((a) => a.type === 'trump' && a.suit)).toEqual(['S', 'H', 'D', 'C']);
  });

  it('after trump everyone holds 13 and the Hakem leads', () => {
    const s = act(fresh(4, { firstHakem: 1 }), { type: 'trump', suit: 'D' });
    expect(s.phase).toBe('playing');
    expect(s.trump).toBe('D');
    expect(s.turn).toBe(1);
    expect(E.view(s, 3).handCounts).toEqual([13, 13, 13, 13]);
    expect(E.view(s, 3).hand).toEqual(s.hands[3]);
  });
});

describe('trick rules', () => {
  it('must follow suit when able; otherwise anything (no obligation to trump)', () => {
    const hand: Card[] = ['AS', '2S', 'KH', '3D'];
    expect(legalCards(hand, [])).toEqual(hand);
    expect(legalCards(hand, [{ seat: 0, card: '9S' }])).toEqual(['AS', '2S']);
    expect(legalCards(hand, [{ seat: 0, card: '9C' }])).toEqual(hand);
  });

  it('highest trump wins, else highest of the suit led; off-suit discards never win', () => {
    expect(beats('2H', 'AS', 'S', 'H')).toBe(true);
    expect(beats('AS', '2H', 'S', 'H')).toBe(false);
    expect(beats('KS', 'QS', 'S', 'H')).toBe(true);
    expect(beats('AD', '2S', 'S', 'H')).toBe(false);
    const plays = [
      { seat: 0, card: '5S' as Card },
      { seat: 1, card: 'AS' as Card },
      { seat: 2, card: 'AD' as Card },
      { seat: 3, card: '2H' as Card },
    ];
    expect(winningIndex(plays, 'H')).toBe(3);
    expect(winningIndex(plays, 'C')).toBe(1);
  });

  it('rejects off-turn and illegal cards', () => {
    const s = scripted([['AS', '2C'], ['KS', '3C'], ['QS', '4C'], ['JS', '5C']], 'H');
    expect(() => E.apply(s, 1, { type: 'play', card: 'KS' })).toThrow(IllegalActionError);
    const s1 = act(s, { type: 'play', card: 'AS' });
    expect(() => act(s1, { type: 'play', card: '3C' })).toThrow(IllegalActionError); // must follow spades
    expect(() => act(s1, { type: 'nextRound' })).toThrow(IllegalActionError);
  });

  it('the trick winner leads the next trick', () => {
    let s = scripted([['2S', '2C'], ['AS', '3C'], ['QS', '4C'], ['JS', '5C']], 'H');
    for (const c of ['2S', 'AS', 'QS', 'JS'] as Card[]) s = act(s, { type: 'play', card: c });
    expect(s.tricks[0].winner).toBe(1);
    expect(s.turn).toBe(1);
  });
});

describe('end of hand and scoring', () => {
  it('scoreHokmHand: 1 point, kot 2, Hakem kotted 3', () => {
    expect(scoreHokmHand([7, 3], 0)).toEqual({ winnerTeam: 0, result: 'win', points: 1 });
    expect(scoreHokmHand([4, 7], 0)).toEqual({ winnerTeam: 1, result: 'win', points: 1 });
    expect(scoreHokmHand([7, 0], 0)).toEqual({ winnerTeam: 0, result: 'kot', points: 2 });
    expect(scoreHokmHand([0, 7], 1)).toEqual({ winnerTeam: 1, result: 'kot', points: 2 });
    expect(scoreHokmHand([0, 7], 0)).toEqual({ winnerTeam: 1, result: 'hakemKot', points: 3 });
    expect(scoreHokmHand([7, 0], 1)).toEqual({ winnerTeam: 0, result: 'hakemKot', points: 3 });
  });

  /** Hakem 0 holds the 7 top spades (trump); everyone else small cards → 7-0 kot. */
  const kotHands = (): Card[][] => [
    ['AS', 'KS', 'QS', 'JS', 'TS', '9S', '8S', '2H', '3H', '4H', '5H', '6H', '7H'],
    ['2D', '3D', '4D', '5D', '6D', '7D', '8D', '8H', '9H', 'TH', 'JH', 'QH', 'KH'],
    ['2C', '3C', '4C', '5C', '6C', '7C', '8C', '9D', 'TD', 'JD', 'QD', 'KD', 'AD'],
    ['9C', 'TC', 'JC', 'QC', 'KC', 'AC', 'AH', '2S', '3S', '4S', '5S', '6S', '7S'],
  ];

  it('the hand stops as soon as a side has 7 tricks; a 7-0 for the Hakem is a kot (2)', () => {
    let s = scripted(kotHands(), 'S');
    for (let i = 0; i < 7; i++) {
      s = act(s, { type: 'play', card: s.hands[0][0] }); // top spade each time
      for (let k = 0; k < 3; k++) s = act(s, { type: 'play', card: legalCards(s.hands[s.turn], s.trick)[0] });
    }
    expect(s.tricks).toHaveLength(7);
    expect(s.phase).toBe('handOver');
    expect(s.hands[0]).toHaveLength(6); // the rest of the hand is not played
    expect(s.lastHand).toMatchObject({ winnerTeam: 0, result: 'kot', points: 2, tricks: [7, 0], hakem: 0, nextHakem: 0 });
    expect(s.scores).toEqual([2, 0]);
    // Hakem's side won: same Hakem and the same dealer, who presses "Deal".
    expect(s.turn).toBe(leftOf(0));
    const n = act(s, { type: 'nextRound' });
    expect(n.hakem).toBe(0);
    expect(n.dealer).toBe(3);
    expect(n.round).toBe(1);
    expect(n.phase).toBe('trump');
    expect(n.hands).not.toEqual(fresh().hands);
  });

  it('kotting the Hakem scores 3 and the Hakem passes to their right; the old Hakem deals', () => {
    // Same cards, but seat 1 holds the top spades: the opponents of Hakem 0 take 7-0.
    const h = kotHands();
    let s = scripted([h[3], h[0], h[1], h[2]], 'S');
    s = { ...s, turn: 0 };
    for (let i = 0; i < 7; i++) {
      for (let k = 0; k < 4; k++) {
        const legal = legalCards(s.hands[s.turn], s.trick);
        s = act(s, { type: 'play', card: s.turn === 1 ? legal.find((c) => suitOf(c) === 'S') ?? legal[0] : legal[0] });
      }
    }
    expect(tricksWon(s)).toEqual([0, 7]);
    expect(s.lastHand).toMatchObject({ winnerTeam: 1, result: 'hakemKot', points: 3, nextHakem: 1 });
    expect(s.scores).toEqual([0, 3]);
    const n = act(s, { type: 'nextRound' });
    expect(n.hakem).toBe(1);
    expect(n.dealer).toBe(0); // the old Hakem deals
    expect(n.turn).toBe(1);
  });

  it('an ordinary win is 1 point; first to the target wins the match', () => {
    let s = fresh(11, { targetScore: 3 });
    let guard = 0;
    while (s.phase !== 'gameOver' && guard++ < 50) {
      s = playOut(s);
      const h = s.lastHand!;
      expect(h.tricks[h.winnerTeam]).toBe(7);
      expect(h.tricks[1 - h.winnerTeam]).toBeLessThan(7);
      expect(h.points).toBe(h.tricks[1 - h.winnerTeam] > 0 ? 1 : h.winnerTeam === h.hakem % 2 ? 2 : 3);
      if (s.phase === 'handOver') s = act(s, { type: 'nextRound' });
    }
    expect(s.phase).toBe('gameOver');
    expect(s.winnerTeam).not.toBeNull();
    expect(s.scores[s.winnerTeam!]).toBeGreaterThanOrEqual(3);
    expect(s.scores[1 - s.winnerTeam!]).toBeLessThan(3);
    expect(E.pendingSeats(s)).toEqual([]);
    expect(E.isOver(s)).toBe(true);
  });

  it('history keeps every hand with running totals', () => {
    let s = fresh(21);
    for (let i = 0; i < 3 && s.phase !== 'gameOver'; i++) {
      s = playOut(s);
      if (s.phase === 'handOver') s = act(s, { type: 'nextRound' });
    }
    let run: [number, number] = [0, 0];
    for (const h of s.history) {
      run = [run[0] + h.awarded[0], run[1] + h.awarded[1]];
      expect(h.scoresAfter).toEqual(run);
    }
    expect(s.scores).toEqual(run);
  });
});

describe('Hakem rotation over a match', () => {
  it('Hakem stays after a win and moves right after a loss; dealer is always to the Hakem’s left', () => {
    let s = E.init({}, 5);
    for (let guard = 0; guard < 40 && s.phase !== 'gameOver'; guard++) {
      expect(s.dealer).toBe(leftOf(s.hakem));
      const before = s.hakem;
      s = playOut(s);
      const h = s.lastHand!;
      expect(h.nextHakem).toBe(h.winnerTeam === before % 2 ? before : (before + 1) % 4);
      if (s.phase === 'handOver') s = act(s, { type: 'nextRound' });
    }
    expect(s.phase).toBe('gameOver');
  });
});

describe('bot', () => {
  it('chooses trump from its first five: longest suit, honours break ties', () => {
    expect(chooseTrump(['2H', '5H', '9H', 'AS', 'KD'])).toBe('H');
    expect(chooseTrump(['AS', '2S', 'KD', '3D', '4C'])).toBe('S');
    expect(chooseTrump(['QS', '2S', 'KD', '3D', '4C'])).toBe('D');
  });

  it('only ever plays legal moves and finishes 30 matches', () => {
    for (let seed = 100; seed < 130; seed++) {
      let s = E.init({}, seed);
      let steps = 0;
      while (s.phase !== 'gameOver') {
        const a = hokmBot(s, s.turn);
        expect(E.legalActions(s, s.turn).some((x) => JSON.stringify(x) === JSON.stringify(a))).toBe(true);
        s = act(s, a);
        if (++steps > 3000) throw new Error('match did not end');
      }
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(7);
    }
  });

  it('the Hakem side wins more hands than it loses with bots (it picks trump)', () => {
    let hakemWins = 0;
    let hands = 0;
    for (let seed = 0; seed < 150; seed++) {
      const s = playOut(act(fresh(seed), { type: 'trump', suit: chooseTrump(fresh(seed).hands[0].slice(0, 5)) }));
      hands++;
      if (s.lastHand!.winnerTeam === 0) hakemWins++;
    }
    expect(hakemWins / hands).toBeGreaterThan(0.5);
  });
});

describe('view', () => {
  it('never shows other players’ cards', () => {
    const s = act(fresh(9), { type: 'trump', suit: 'C' });
    const v = E.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
    expect(v.legal).toEqual([]);
    expect(E.view(s, 0).legal.length).toBe(13);
  });
});
