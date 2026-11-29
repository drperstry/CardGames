import { suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { chooseMoon, choosePass, heartsBot } from '../bot';
import {
  cardPoints,
  decideWinner,
  heartsEngine as E,
  legalCards,
  nextSeat,
  passDirFor,
  passTarget,
  pointsPerSeat,
  QUEEN,
  scoreHand,
  TWO_CLUBS,
  winningIndex,
  type HeartsAction,
  type HeartsConfig,
  type HeartsState,
} from '../engine';

const fresh = (seed = 1, cfg: Partial<HeartsConfig> = {}) => E.init({ firstDealer: 1, ...cfg }, seed);
const P = (seat: number, card: string) => ({ seat, card: card as Card });
const C = (...xs: string[]) => xs as Card[];

/** Every seat passes what the bot would pass. */
function passAll(s: HeartsState): HeartsState {
  for (const seat of [0, 1, 2, 3]) if (s.phase === 'passing') s = E.apply(s, seat, heartsBot(s, seat));
  return s;
}
function playOut(s: HeartsState): HeartsState {
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 100) s = E.apply(s, s.turn, heartsBot(s, s.turn));
  return s;
}
function playHand(s: HeartsState): HeartsState {
  return playOut(passAll(s));
}
function nextRound(s: HeartsState): HeartsState {
  return E.apply(s, s.turn, { type: 'nextRound' });
}
/** A playing state with hand-picked cards. */
function custom(hands: string[][], over: Partial<HeartsState> = {}): HeartsState {
  const base = fresh();
  const s: HeartsState = { ...base, hands: hands.map((h) => h as Card[]), phase: 'playing', ...over };
  return s;
}

describe('deal & passing', () => {
  it('deals 13 cards each, deterministically per seed', () => {
    const s = fresh();
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(fresh(5).hands).toEqual(fresh(5).hands);
    expect(fresh(5).hands).not.toEqual(fresh(6).hands);
  });

  it('play is clockwise (next = the player on the left, seat + 3)', () => {
    expect([0, 1, 2, 3].map(nextSeat)).toEqual([3, 0, 1, 2]);
  });

  it('passing cycles left, right, across, keep', () => {
    expect([0, 1, 2, 3, 4, 5].map(passDirFor)).toEqual(['left', 'right', 'across', 'none', 'left', 'right']);
    expect([0, 1, 2, 3].map((s) => passTarget(s, 'left'))).toEqual([3, 0, 1, 2]);
    expect([0, 1, 2, 3].map((s) => passTarget(s, 'right'))).toEqual([1, 2, 3, 0]);
    expect([0, 1, 2, 3].map((s) => passTarget(s, 'across'))).toEqual([2, 3, 0, 1]);
  });

  it('everyone passes at the same time; cards move only after all four have chosen', () => {
    let s = fresh(2);
    expect(s.phase).toBe('passing');
    expect(E.pendingSeats(s)).toEqual([0, 1, 2, 3]);
    const before = s.hands.map((h) => h.slice());
    const picks = before.map((h) => h.slice(0, 3));
    s = E.apply(s, 2, { type: 'pass', cards: picks[2] });
    expect(E.pendingSeats(s)).toEqual([0, 1, 3]);
    expect(s.hands[2]).toEqual(before[2]); // nothing moves yet
    // Others can't see the chosen cards.
    expect(E.view(s, 0).myPass).toBeNull();
    expect(E.view(s, 0).passed).toEqual([false, false, true, false]);
    expect(E.view(s, 2).myPass).toEqual(picks[2]);
    for (const seat of [0, 1, 3]) s = E.apply(s, seat, { type: 'pass', cards: picks[seat] });
    expect(s.phase).toBe('playing');
    // Round 0 passes left: seat 0 → seat 3.
    for (let from = 0; from < 4; from++) {
      const to = passTarget(from, 'left');
      expect(s.received[to]).toEqual(picks[from]);
      for (const c of picks[from]) expect(s.hands[to]).toContain(c);
      for (const c of picks[from]) expect(s.hands[from]).not.toContain(c);
    }
    expect(s.hands.every((h) => h.length === 13)).toBe(true);
  });

  it('rejects bad passes: wrong count, duplicates, cards not held, passing twice', () => {
    const s = fresh(3);
    const h = s.hands[0];
    const other = s.hands[1][0];
    const bad: unknown[] = [h.slice(0, 2), h.slice(0, 4), [h[0], h[0], h[1]], [h[0], h[1], other], 'xx', [1, 2, 3]];
    for (const cards of bad) expect(() => E.apply(s, 0, { type: 'pass', cards } as HeartsAction)).toThrow(IllegalActionError);
    const s2 = E.apply(s, 0, { type: 'pass', cards: h.slice(0, 3) });
    expect(() => E.apply(s2, 0, { type: 'pass', cards: s2.hands[0].slice(3, 6) })).toThrow(IllegalActionError);
    // No playing during the pass.
    expect(() => E.apply(s, 0, { type: 'play', card: h[0] })).toThrow(IllegalActionError);
  });

  it('the fourth hand is a keeper: no passing, play starts straight away', () => {
    let s = fresh(4);
    for (let r = 0; r < 3; r++) s = nextRound(playHand(s));
    expect(s.round).toBe(3);
    expect(s.phase).toBe('playing');
    expect(s.received).toEqual([[], [], [], []]);
    s = nextRound(playHand(s));
    expect(s.phase).toBe('passing'); // round 4 passes left again
  });

  it('the holder of the 2♣ leads it to the first trick', () => {
    const s = passAll(fresh(6));
    expect(s.hands[s.turn]).toContain(TWO_CLUBS);
    expect(E.legalActions(s, s.turn)).toEqual([{ type: 'play', card: TWO_CLUBS }]);
    expect(E.legalActions(s, (s.turn + 1) % 4)).toEqual([]);
  });

  it('the deal passes clockwise and the next dealer presses Deal', () => {
    let s = playHand(fresh(7));
    expect(s.phase).toBe('roundOver');
    expect(E.pendingSeats(s)).toEqual([nextSeat(1)]);
    s = nextRound(s);
    expect(s.dealer).toBe(0);
    expect(s.round).toBe(1);
  });

  it('view hides other hands and does not enumerate the 286 pass options', () => {
    const s = fresh(8);
    const v = E.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(v.handCounts).toEqual([13, 13, 13, 13]);
    expect(v.mustPass).toBe(true);
    expect(v.legal).toEqual([]);
    expect(E.legalActions(s, 1)).toHaveLength(286);
    expect(JSON.stringify(v)).not.toContain(s.hands[0].join('","'));
  });
});

describe('play rules', () => {
  const ctx = (o: Partial<Parameters<typeof legalCards>[1]> = {}) => ({ trick: [], heartsBroken: false, firstTrick: false, noPointsFirstTrick: true, ...o });

  it('must follow suit; highest card of the led suit wins (no trumps)', () => {
    expect(legalCards(C('2C', 'KC', 'AH'), ctx({ trick: [P(0, '5C')] }))).toEqual(['2C', 'KC']);
    expect(winningIndex([P(0, '5C'), P(3, 'AH'), P(2, 'KC'), P(1, 'QS')])).toBe(2);
    expect(winningIndex([P(0, '5D'), P(3, '2D'), P(2, 'AS'), P(1, '4D')])).toBe(0);
  });

  it('hearts cannot be led until broken, unless the leader has only hearts', () => {
    expect(legalCards(C('2H', 'KH', '3D'), ctx())).toEqual(['3D']);
    expect(legalCards(C('2H', 'KH'), ctx())).toEqual(['2H', 'KH']);
    expect(legalCards(C('2H', 'KH', '3D'), ctx({ heartsBroken: true }))).toEqual(['2H', 'KH', '3D']);
  });

  it('the Q♠ (and any spade) may be led before hearts are broken', () => {
    expect(legalCards(C('QS', 'KH'), ctx())).toEqual(['QS']);
  });

  it('no hearts or Q♠ on the first trick when void in clubs (house rule on)…', () => {
    expect(legalCards(C('QS', 'AH', '4D', 'KS'), ctx({ firstTrick: true, trick: [P(0, '2C')] }))).toEqual(['4D', 'KS']);
  });

  it('…unless the hand is all penalty cards', () => {
    expect(legalCards(C('QS', 'AH', '4H'), ctx({ firstTrick: true, trick: [P(0, '2C')] }))).toEqual(['QS', 'AH', '4H']);
  });

  it('with the house rule off, points may be dropped on the first trick', () => {
    expect(legalCards(C('QS', 'AH', '4D'), ctx({ firstTrick: true, trick: [P(0, '2C')], noPointsFirstTrick: false }))).toEqual(['QS', 'AH', '4D']);
  });

  it('discarding a heart breaks hearts; the Q♠ does not by default', () => {
    // Seat 0 leads 3D; seat 3 is void in diamonds.
    let s = custom([['3D', '4D'], ['5D', '6D'], ['7D', '8D'], ['QS', '2H']], { tricks: [{ plays: [], winner: 0 }], turn: 0 });
    s = E.apply(s, 0, { type: 'play', card: '3D' as Card });
    s = E.apply(s, 3, { type: 'play', card: QUEEN });
    expect(s.heartsBroken).toBe(false);
    s = E.apply(s, 3 - 1, { type: 'play', card: '7D' as Card });
    s = E.apply(s, 1, { type: 'play', card: '5D' as Card });
    expect(s.tricks[1].winner).toBe(2);
    let t = custom([['3D', '4D'], ['5D', '6D'], ['7D', '8D'], ['QS', '2H']], { tricks: [{ plays: [], winner: 0 }], turn: 0 });
    t = E.apply(t, 0, { type: 'play', card: '3D' as Card });
    t = E.apply(t, 3, { type: 'play', card: '2H' as Card });
    expect(t.heartsBroken).toBe(true);
  });

  it('with "queen breaks hearts" the Q♠ breaks them too', () => {
    let s = custom([['3D', '4D'], ['5D', '6D'], ['7D', '8D'], ['QS', '2H']], { tricks: [{ plays: [], winner: 0 }], turn: 0 });
    s = { ...s, config: { ...s.config, queenBreaksHearts: true } };
    s = E.apply(s, 0, { type: 'play', card: '3D' as Card });
    s = E.apply(s, 3, { type: 'play', card: QUEEN });
    expect(s.heartsBroken).toBe(true);
  });

  it('rejects out-of-turn and illegal plays', () => {
    const s = passAll(fresh(9));
    const other = (s.turn + 1) % 4;
    expect(() => E.apply(s, other, { type: 'play', card: s.hands[other][0] })).toThrow(IllegalActionError);
    const notTwo = s.hands[s.turn].find((c) => c !== TWO_CLUBS)!;
    expect(() => E.apply(s, s.turn, { type: 'play', card: notTwo })).toThrow(IllegalActionError);
  });

  it('the trick winner leads the next trick', () => {
    let s = passAll(fresh(10));
    for (let i = 0; i < 4; i++) s = E.apply(s, s.turn, heartsBot(s, s.turn));
    expect(s.tricks).toHaveLength(1);
    expect(s.turn).toBe(s.tricks[0].winner);
  });
});

describe('scoring', () => {
  it('hearts are 1 point each and the Q♠ 13; 26 per hand', () => {
    expect(cardPoints('AH')).toBe(1);
    expect(cardPoints(QUEEN)).toBe(13);
    expect(cardPoints('KS')).toBe(0);
    expect(pointsPerSeat([{ plays: [P(0, '2H'), P(1, 'QS'), P(2, '3H'), P(3, '4C')], winner: 2 }])).toEqual([0, 0, 15, 0]);
  });

  it('shooting the moon: others +26 (default) or shooter −26', () => {
    expect(scoreHand([0, 26, 0, 0], 'addOthers')).toEqual({ deltas: [26, 0, 26, 26], moon: 1 });
    expect(scoreHand([0, 26, 0, 0], 'subtractSelf')).toEqual({ deltas: [0, -26, 0, 0], moon: 1 });
    expect(scoreHand([13, 5, 8, 0], 'addOthers')).toEqual({ deltas: [13, 5, 8, 0], moon: null });
  });

  it('every hand distributes 26 points (or a moon shot) over many bot hands', () => {
    let s = fresh(11);
    for (let r = 0; r < 12 && s.phase !== 'gameOver'; r++) {
      s = playHand(s);
      const lr = s.lastRound!;
      expect(lr.taken.reduce((a, b) => a + b, 0)).toBe(26);
      const sum = lr.deltas.reduce((a, b) => a + b, 0);
      expect(lr.moon === null ? sum === 26 : sum === 78).toBe(true);
      if (s.phase === 'roundOver') s = nextRound(s);
    }
  });

  it('game ends once anyone reaches the target; lowest score wins; tie for lowest plays on', () => {
    expect(decideWinner([99, 40, 60, 20], 100)).toBeNull();
    expect(decideWinner([100, 40, 60, 20], 100)).toBe(3);
    expect(decideWinner([104, 20, 60, 20], 100)).toBeNull();
    expect(decideWinner([54, 20, 60, 30], 50)).toBe(1);
  });

  it('a full bot game finishes with a single lowest scorer', () => {
    for (const seed of [21, 22, 23]) {
      let s = fresh(seed);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 60) {
        s = playHand(s);
        if (s.phase === 'roundOver') s = nextRound(s);
      }
      expect(s.phase).toBe('gameOver');
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(100);
      const low = Math.min(...s.scores);
      expect(s.scores[s.winner!]).toBe(low);
      expect(s.scores.filter((x) => x === low)).toHaveLength(1);
      expect(E.pendingSeats(s)).toEqual([]);
      // Score history adds up.
      const sums = [0, 1, 2, 3].map((i) => s.history.reduce((a, h) => a + h.deltas[i], 0));
      expect(sums).toEqual(s.scores);
    }
  });
});

describe('bot', () => {
  it('passes the Q♠ and high spades when short in spades', () => {
    const pass = choosePass(C('QS', 'AS', '3S', '2C', '5C', '9C', 'TC', '4D', '6D', '8D', 'JD', '2H', '3H'));
    expect(pass).toContain('QS');
    expect(pass).toContain('AS');
    expect(pass).toHaveLength(3);
  });

  it('keeps the Q♠ when it is protected by four low spades', () => {
    const pass = choosePass(C('QS', '2S', '3S', '4S', '5S', 'AC', 'KC', 'QC', 'AH', 'KH', '4D', '6D', '8D'));
    expect(pass).not.toContain('QS');
  });

  it('dumps the Q♠ when void in the led suit', () => {
    const s = custom([['3D', '4D'], ['5D', '6D'], ['7D', '8D'], ['QS', '2H', 'KC']], { tricks: [{ plays: [], winner: 0 }], turn: 3, trick: [P(0, '3D')] });
    expect(heartsBot(s, 3)).toEqual({ type: 'play', card: QUEEN });
  });

  it('drops the Q♠ under a winning K♠ or A♠', () => {
    const s = custom([['KS', '4D'], ['QS', '2S', '6D'], ['7D', '8D'], ['2H', 'KC']], { tricks: [{ plays: [], winner: 0 }], turn: 1, trick: [P(0, 'KS')] });
    expect(heartsBot(s, 1)).toEqual({ type: 'play', card: QUEEN });
  });

  it('ducks under the current winner when following', () => {
    const s = custom([['9D', '4C'], ['5D', 'TD', 'KD'], ['7D', '8D'], ['2H', 'KC']], { tricks: [{ plays: [], winner: 0 }], turn: 1, trick: [P(0, 'JD'), P(3, '2H')], heartsBroken: true });
    expect(heartsBot(s, 1)).toEqual({ type: 'play', card: 'TD' });
  });

  it('every bot pass and play is legal over many hands', () => {
    let s = fresh(31);
    for (let r = 0; r < 8 && s.phase !== 'gameOver'; r++) {
      for (const seat of [0, 1, 2, 3]) {
        if (s.phase !== 'passing') break;
        const a = heartsBot(s, seat) as { type: 'pass'; cards: Card[] };
        expect(new Set(a.cards).size).toBe(3);
        s = E.apply(s, seat, a);
      }
      while (s.phase === 'playing') {
        const a = heartsBot(s, s.turn);
        expect(E.legalActions(s, s.turn)).toContainEqual(a);
        s = E.apply(s, s.turn, a);
      }
      if (s.phase === 'roundOver') s = nextRound(s);
    }
    expect(suitOf(TWO_CLUBS)).toBe('C');
  });
});

describe("moon shooter's choice (pagat)", () => {
  /** Seat 1 has taken every point in 12 tricks; one trick left, seat 1 leads the A♣. */
  function lastTrick(cfg: Partial<HeartsConfig>, scores = [10, 20, 30, 40]): HeartsState {
    const s = fresh(3, cfg);
    const last = C('AC', '2C', '3C', '4C');
    const rest = s.hands.flat().filter((c) => !last.includes(c));
    const tricks = Array.from({ length: 12 }, (_, i) => ({ plays: rest.slice(i * 4, i * 4 + 4).map((card, j) => P(j, card)), winner: 1 }));
    return { ...s, phase: 'playing', tricks, trick: [], turn: 1, scores, heartsBroken: true, hands: [C('2C'), C('AC'), C('3C'), C('4C')] };
  }
  const finish = (s: HeartsState) => {
    for (let i = 0; i < 4; i++) s = E.apply(s, s.turn, { type: 'play', card: s.hands[s.turn][0] });
    return s;
  };

  it('with the fixed rules the hand is scored straight away', () => {
    const s = finish(lastTrick({ moon: 'subtractSelf' }));
    expect(s.phase).toBe('roundOver');
    expect(s.lastRound!.moon).toBe(1);
    expect(s.lastRound!.moonScoring).toBe('subtractSelf');
    expect(s.scores).toEqual([10, -6, 30, 40]);
  });

  it("with 'choice' the shooter decides, and only the shooter", () => {
    let s = finish(lastTrick({ moon: 'choice' }));
    expect(s.phase).toBe('moonChoice');
    expect(s.turn).toBe(1);
    expect(E.pendingSeats(s)).toEqual([1]);
    expect(E.legalActions(s, 0)).toEqual([]);
    expect(() => E.apply(s, 0, { type: 'moon', choice: 'addOthers' })).toThrow(IllegalActionError);
    expect(E.view(s, 2).phase).toBe('moonChoice');
    s = E.apply(s, 1, { type: 'moon', choice: 'addOthers' });
    expect(s.phase).toBe('roundOver');
    expect(s.scores).toEqual([36, 20, 56, 66]);
    expect(s.lastRound!.moonScoring).toBe('addOthers');
    expect(s.history).toHaveLength(1);
  });

  it('a hand without a moon shot is scored normally even with the choice rule', () => {
    let s = fresh(4, { moon: 'choice' });
    s = playHand(s);
    if (s.lastRound!.moon === null) expect(s.phase).toBe('roundOver');
  });

  it('the bot takes the option that wins, avoids handing someone else the win, else maximises its lead', () => {
    // +26 to the others pushes seat 3 to 101 while the shooter (seat 1) is lowest → game won.
    expect(chooseMoon([60, 50, 70, 75], 1, 100)).toBe('addOthers');
    // +26 would end the game with seat 0 lower than the shooter → subtract instead.
    expect(chooseMoon([10, 50, 70, 80], 1, 100)).toBe('subtractSelf');
    // Nobody near the target: both options change the gap by 26; ties go to adding.
    expect(chooseMoon([10, 20, 30, 40], 1, 100)).toBe('addOthers');
    const s = finish(lastTrick({ moon: 'choice' }, [10, 50, 70, 80]));
    expect(heartsBot(s, 1)).toEqual({ type: 'moon', choice: 'subtractSelf' });
  });
});
