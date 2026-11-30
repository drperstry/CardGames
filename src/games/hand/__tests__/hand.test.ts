import { IllegalActionError } from '../../../engine/types';
import { bestPartition, handBot } from '../bot';
import { buildHandDeck, handEngine as E, nextDealer, openingNeeded, scoreRound, type HandConfig, type HandState } from '../engine';
import { formMeld, layoffResult, meldValue, penalty, swapResult, wildStandsFor, type HCard, type Meld, type WildCtx } from '../melds';

const H: WildCtx = { wildSuit: 'H' }; // aces of hearts wild, jokers = natural A♥
const J: WildCtx = { wildSuit: null }; // jokers wild, all aces natural
const fresh = (seed = 1, cfg: Partial<HandConfig> = {}) => E.init({ firstDealer: 3, ...cfg }, seed);
const meld = (shape: ReturnType<typeof formMeld>, id = 1, owner = 0): Meld => ({ ...(shape as NonNullable<typeof shape>), id, owner });

/** A state built by hand: seat hands, stock, wild suit; it's `turn`'s draw step unless said otherwise. */
function rig(hands: HCard[][], opts: Partial<HandState> = {}): HandState {
  const base = fresh(1);
  return {
    ...base,
    hands,
    stock: opts.stock ?? buildHandDeck().slice(0, 30),
    discard: opts.discard ?? ['2C1'],
    wildSuit: opts.wildSuit === undefined ? 'H' : opts.wildSuit,
    indicator: '5H0',
    step: 'draw',
    turn: 0,
    turnsTaken: [1, 1, 1, 1],
    turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: false },
    ...opts,
  };
}
const illegal = (f: () => unknown) => expect(f).toThrow(IllegalActionError);

describe('Hand — deck and deal', () => {
  test('two packs plus two jokers: 106 distinct cards', () => {
    const d = buildHandDeck();
    expect(d).toHaveLength(106);
    expect(new Set(d).size).toBe(106);
  });

  test('14 cards each, 15 to the dealer’s right who discards first; indicator beside the stock', () => {
    const s = fresh(7);
    expect(s.dealer).toBe(3);
    expect(s.turn).toBe(0); // dealer's right (anticlockwise)
    expect(s.hands.map((h) => h.length)).toEqual([15, 14, 14, 14]);
    expect(s.step).toBe('start');
    expect(s.indicator).not.toBeNull();
    expect(s.stock).toHaveLength(106 - 57 - 1);
    const all = [...s.hands.flat(), ...s.stock, s.indicator as string];
    expect(new Set(all).size).toBe(106);
  });

  test('indicator decides the wilds: suit card → that suit’s aces; ace → the jokers; never a joker', () => {
    for (let seed = 1; seed < 400; seed++) {
      const s = fresh(seed);
      expect(s.indicator!.startsWith('JK')).toBe(false);
      if (s.indicator![0] === 'A') expect(s.wildSuit).toBeNull();
      else expect(s.wildSuit).toBe(s.indicator![1]);
    }
  });

  test('jokers-only house rule: no indicator, jokers wild', () => {
    const s = fresh(3, { wilds: 'jokers' });
    expect(s.indicator).toBeNull();
    expect(s.wildSuit).toBeNull();
    expect(s.stock).toHaveLength(106 - 57);
  });

  test('the starter may only discard on the first turn', () => {
    const s = fresh(2);
    expect(E.legalActions(s, 0).every((a) => a.type === 'discard')).toBe(true);
    illegal(() => E.apply(s, 0, { type: 'draw' }));
    illegal(() => E.apply(s, 1, { type: 'discard', card: s.hands[1][0] }));
    const s2 = E.apply(s, 0, { type: 'discard', card: s.hands[0][0] });
    expect(s2.turn).toBe(1);
    expect(s2.step).toBe('draw');
    expect(s2.discard).toEqual([s.hands[0][0]]);
  });
});

describe('Hand — melds', () => {
  test('runs: same suit, consecutive; ace low or high but no wrap', () => {
    expect(formMeld(['3S0', '4S0', '5S1'], H)).toMatchObject({ kind: 'run', suit: 'S', low: 3 });
    expect(formMeld(['AS0', '2S0', '3S0'], H)).toMatchObject({ kind: 'run', low: 1 });
    expect(formMeld(['QS0', 'KS0', 'AS0'], H)).toMatchObject({ kind: 'run', low: 12 });
    expect(formMeld(['KS0', 'AS0', '2S0'], H)).toBeNull();
    expect(formMeld(['3S0', '4S0', '6S0'], H)).toBeNull();
    expect(formMeld(['3S0', '4D0', '5S0'], H)).toBeNull();
    expect(formMeld(['3S0', '3S1', '4S0'], H)).toBeNull();
    expect(formMeld(['3S0', '4S0'], H)).toBeNull();
  });

  test('groups: 3–4 equal ranks, all different suits', () => {
    expect(formMeld(['9S0', '9H0', '9D0'], H)).toMatchObject({ kind: 'group', rank: '9' });
    expect(formMeld(['9S0', '9H0', '9D0', '9C1'], H)).toMatchObject({ kind: 'group' });
    expect(formMeld(['9S0', '9S1', '9D0'], H)).toBeNull();
  });

  test('a meld may hold only one wild; a wild fills a gap or an end', () => {
    expect(formMeld(['3S0', 'AH0', '5S0'], H)).toMatchObject({ kind: 'run', low: 3, cards: ['3S0', 'AH0', '5S0'] });
    expect(formMeld(['3S0', '4S0', 'AH1'], H)).toMatchObject({ low: 3, cards: ['3S0', '4S0', 'AH1'] }); // high end by default
    expect(formMeld(['3S0', '4S0', 'AH1'], H, false)).toMatchObject({ low: 2, cards: ['AH1', '3S0', '4S0'] });
    expect(formMeld(['KS0', 'AS0', 'AH1'], H)).toMatchObject({ low: 12 }); // can't go past the ace
    expect(formMeld(['3S0', 'AH0', 'AH1'], H)).toBeNull();
    expect(formMeld(['9S0', '9D0', 'AH0'], H)).toMatchObject({ kind: 'group', rank: '9' });
    expect(formMeld(['9S0', '9D0', '9C0', 'AH0'], H)).toMatchObject({ kind: 'group' });
  });

  test('with a suit indicator the jokers are natural aces of that suit', () => {
    expect(formMeld(['JK0', '2H0', '3H0'], H)).toMatchObject({ kind: 'run', suit: 'H', low: 1 });
    expect(formMeld(['JK0', 'AS0', 'AD0'], H)).toMatchObject({ kind: 'group', rank: 'A' });
    // ...and with an ace indicator the jokers are the wilds and the A♥ is natural.
    expect(formMeld(['AH0', '2H0', 'JK1'], J)).toMatchObject({ kind: 'run', low: 1 });
    expect(formMeld(['JK0', 'JK1', '5S0'], J)).toBeNull();
  });

  test('values: ace 11 (also in A-2-3 unless the house rule), courts 10, wild = the card it stands for', () => {
    expect(meldValue(formMeld(['AS0', '2S0', '3S0'], H)!)).toBe(16);
    expect(meldValue(formMeld(['AS0', '2S0', '3S0'], H)!, true)).toBe(6);
    expect(meldValue(formMeld(['QS0', 'KS0', 'AS0'], H)!)).toBe(31);
    expect(meldValue(formMeld(['9S0', '9D0', 'AH0'], H)!)).toBe(27);
    expect(meldValue(formMeld(['TS0', 'AH0', 'QS0'], H)!)).toBe(30);
    expect(penalty('AH0', H)).toBe(15);
    expect(penalty('JK0', H)).toBe(11);
    expect(penalty('JK0', J)).toBe(15);
    expect(penalty('KD0', H)).toBe(10);
    expect(penalty('7D0', H)).toBe(7);
  });

  test('laying off: run ends, groups up to four, one wild per meld', () => {
    const run = meld(formMeld(['5S0', '6S0', '7S0'], H));
    expect(layoffResult(run, '8S1', H)!.meld.cards).toEqual(['5S0', '6S0', '7S0', '8S1']);
    expect(layoffResult(run, '4S1', H)!.meld).toMatchObject({ low: 4 });
    expect(layoffResult(run, '9S1', H)).toBeNull();
    expect(layoffResult(run, '8D0', H)).toBeNull();
    expect(layoffResult(run, 'AH0', H)!.meld).toMatchObject({ cards: ['5S0', '6S0', '7S0', 'AH0'] });
    expect(layoffResult(run, 'AH0', H, 'low')!.meld).toMatchObject({ low: 4 });
    const withWild = meld(formMeld(['5S0', 'AH0', '7S0'], H));
    expect(layoffResult(withWild, 'AH1', H)).toBeNull();
    const group = meld(formMeld(['9S0', '9D0', '9C0'], H));
    expect(layoffResult(group, '9H0', H)!.meld.cards).toHaveLength(4);
    expect(layoffResult(group, '9S1', H)).toBeNull();
    expect(layoffResult(meld(formMeld(['9S0', '9D0', '9C0', '9H0'], H)), 'AH0', H)).toBeNull();
    const twoPlusWild = meld(formMeld(['9S0', '9D0', 'AH0'], H));
    expect(layoffResult(twoPlusWild, '9C0', H)).toMatchObject({ twoPlusWild: true });
    // Ace on either end of 2..K: high by default, low on request.
    const long = meld(formMeld(['2S0', '3S0', '4S0', '5S0', '6S0', '7S0', '8S0', '9S0', 'TS0', 'JS0', 'QS0', 'KS0'], H));
    expect(layoffResult(long, 'AS1', H)!.meld.low).toBe(2);
    expect(layoffResult(long, 'AS1', H, 'low')!.meld.low).toBe(1);
    expect(layoffResult(layoffResult(long, 'AS1', H)!.meld, 'AS0', H)).toBeNull(); // 13 cards max, no both aces
  });

  test('exchanging a wild: exact card in a run; missing suit in 3+wild; both missing cards in 2+wild', () => {
    const run = meld(formMeld(['5S0', 'AH0', '7S0'], H));
    expect(wildStandsFor(run, H)).toEqual({ rank: '6', suit: 'S' });
    expect(swapResult(run, ['6S1'], H)).toMatchObject({ wild: 'AH0', meld: { cards: ['5S0', '6S1', '7S0'] } });
    expect(swapResult(run, ['6D1'], H)).toBeNull();
    const g3 = meld(formMeld(['9S0', '9D0', '9C0', 'AH0'], H));
    expect(wildStandsFor(g3, H)).toEqual({ rank: '9', suit: 'H' });
    expect(swapResult(g3, ['9H1'], H)).toMatchObject({ wild: 'AH0' });
    expect(swapResult(g3, ['9S1'], H)).toBeNull();
    const g2 = meld(formMeld(['9S0', '9D0', 'AH0'], H));
    expect(swapResult(g2, ['9H1'], H)).toBeNull();
    expect(swapResult(g2, ['9H1', '9C0'], H)!.meld.cards).toHaveLength(4);
  });
});

describe('Hand — turns', () => {
  const opener: HCard[] = ['QS0', 'KS0', 'AS0', 'TD0', 'TC0', 'TH0', '2C0', '5D0', '7C0', '9S1', '3D0', '4H0', '6S0', '8D0'];

  test('opening needs 51 from your own hand; less is refused', () => {
    const s = E.apply(rig([opener, [], [], []]), 0, { type: 'draw' });
    illegal(() => E.apply(s, 0, { type: 'meld', melds: [{ cards: ['QS0', 'KS0', 'AS0'] }] })); // 31
    const s2 = E.apply(s, 0, { type: 'meld', melds: [{ cards: ['QS0', 'KS0', 'AS0'] }, { cards: ['TD0', 'TC0', 'TH0'] }] }); // 61
    expect(s2.opened[0]).toBe(true);
    expect(s2.melds).toHaveLength(2);
    expect(s2.hands[0]).toHaveLength(15 - 6);
  });

  test('cannot lay off or exchange before opening', () => {
    const table = meld(formMeld(['5S0', '6S0', '7S0'], H), 1, 2);
    const s = { ...rig([['8S0', '2C0', '3D0'], [], [], []], { melds: [table] }), step: 'meld' as const };
    illegal(() => E.apply(s, 0, { type: 'layoff', card: '8S0', meld: 1 }));
    const opened = { ...s, opened: [true, false, false, false] };
    expect(E.apply(opened, 0, { type: 'layoff', card: '8S0', meld: 1 }).melds[0].cards).toHaveLength(4);
  });

  test('taking the discard: it must go into a new meld with two hand cards; unopened, that meld must open', () => {
    const hand: HCard[] = ['QS0', 'KS0', 'TD0', 'TC0', 'TH0', '2C0', '5D0', '7C0', '9S1', '3D0', '4H0', '6S0', '8D0', '9D0'];
    const s = rig([hand, [], [], []], { discard: ['4C0', 'AS1'] });
    illegal(() => E.apply(s, 0, { type: 'take', melds: [{ cards: ['TD0', 'TC0', 'TH0'] }] })); // AS1 unused
    illegal(() => E.apply(s, 0, { type: 'take', melds: [{ cards: ['QS0', 'KS0', 'AS1'] }] })); // 31 < 51
    const t = E.apply(s, 0, { type: 'take', melds: [{ cards: ['QS0', 'KS0', 'AS1'] }, { cards: ['TD0', 'TC0', 'TH0'] }] });
    expect(t.opened[0]).toBe(true);
    expect(t.discard).toEqual(['4C0']);
    expect(t.step).toBe('meld');
    expect(t.lastEvent).toMatchObject({ type: 'take', card: 'AS1' });
  });

  test('you must keep a card to discard; on your first turn you must keep two', () => {
    const hand: HCard[] = ['QS0', 'KS0', 'AS0', 'TD0', 'TC0', 'TH0'];
    const s = { ...rig([hand, [], [], []], { opened: [true, false, false, false] }), step: 'meld' as const };
    illegal(() => E.apply(s, 0, { type: 'meld', melds: [{ cards: ['QS0', 'KS0', 'AS0'] }, { cards: ['TD0', 'TC0', 'TH0'] }] }));
    const first = { ...s, hands: [[...hand, '2C0'], [], [], []], turnsTaken: [0, 1, 1, 1] };
    illegal(() => E.apply(first, 0, { type: 'meld', melds: [{ cards: ['QS0', 'KS0', 'AS0'] }, { cards: ['TD0', 'TC0', 'TH0'] }] }));
  });

  test('going out in one turn may skip the 51 minimum', () => {
    const hand: HCard[] = ['2S0', '3S0', '4S0', '5D0', '5C0', '5H0', '9C0'];
    const s = { ...rig([hand, [], [], []]), step: 'meld' as const };
    const m = E.apply(s, 0, { type: 'meld', melds: [{ cards: ['2S0', '3S0', '4S0'] }, { cards: ['5D0', '5C0', '5H0'] }] }); // 24 points
    expect(m.hands[0]).toEqual(['9C0']);
    const out = E.apply(m, 0, { type: 'discard', card: '9C0' });
    expect(out.phase).toBe('roundOver');
    expect(out.lastRound).toMatchObject({ winner: 0, fullHand: true });
    // ...but not if a card would be left besides the discard.
    const s2 = { ...s, hands: [[...hand, 'KD0'], [], [], []] };
    illegal(() => E.apply(s2, 0, { type: 'meld', melds: [{ cards: ['2S0', '3S0', '4S0'] }, { cards: ['5D0', '5C0', '5H0'] }] }));
  });

  test('a lone card completes a two-plus-wild group only when going out', () => {
    const g = meld(formMeld(['9S0', '9D0', 'AH0'], H), 5, 1);
    const s = { ...rig([['9C0', '2D0', '3D0'], [], [], []], { melds: [g], opened: [true, true, false, false] }), step: 'meld' as const };
    illegal(() => E.apply(s, 0, { type: 'layoff', card: '9C0', meld: 5 }));
    const s2 = { ...s, hands: [['9C0', '2D0'], [], [], []] };
    expect(E.apply(s2, 0, { type: 'layoff', card: '9C0', meld: 5 }).melds[0].cards).toHaveLength(4);
  });

  test('exchanging a wild puts it in your hand', () => {
    const r = meld(formMeld(['5S0', 'AH0', '7S0'], H), 4, 2);
    const s = { ...rig([['6S1', '2D0', '3D0'], [], [], []], { melds: [r], opened: [true, false, true, false] }), step: 'meld' as const };
    const t = E.apply(s, 0, { type: 'swap', meld: 4, cards: ['6S1'] });
    expect(t.hands[0].sort()).toEqual(['2D0', '3D0', 'AH0']);
    expect(t.melds[0].cards).toEqual(['5S0', '6S1', '7S0']);
  });

  test('no going out on your first turn', () => {
    const s = { ...rig([['2D0', '3D0'], [], [], []], { turnsTaken: [0, 1, 1, 1] }), step: 'meld' as const };
    const t = E.apply(s, 0, { type: 'discard', card: '2D0' });
    expect(t.turn).toBe(1);
    const one = { ...s, hands: [['2D0'], [], [], []] };
    illegal(() => E.apply(one, 0, { type: 'discard', card: '2D0' }));
  });

  test('escalating openings (house rule): each must beat the previous by one', () => {
    const s = rig([[], [], [], []], { config: { ...fresh(1).config, escalate: true }, lastOpening: 61 });
    expect(openingNeeded(s)).toBe(62);
    expect(openingNeeded({ ...s, config: { ...s.config, escalate: false } })).toBe(51);
    expect(openingNeeded({ ...s, lastOpening: 0 })).toBe(51);
  });

  test('stock down to one card per player: the round ends without a score, same dealer', () => {
    const s = { ...rig([['2D0', '3D0'], ['4D0'], ['5D0'], ['6D0']], { stock: ['7D0', '8D0', '9D0', 'TD0', 'JD0'] }), step: 'draw' as const };
    const d = E.apply(s, 0, { type: 'draw' });
    const t = E.apply(d, 0, { type: 'discard', card: '2D0' });
    expect(t.phase).toBe('roundOver');
    expect(t.lastRound!.winner).toBeNull();
    expect(t.scores).toEqual([0, 0, 0, 0]);
    expect(t.turn).toBe(t.dealer);
    const r = E.apply(t, t.turn, { type: 'nextRound' });
    expect(r.dealer).toBe(t.dealer);
    expect(r.roundsPlayed).toBe(0);
  });
});

describe('Hand — scoring', () => {
  test('winner −30; unopened 100; opened = cards left (wild 15)', () => {
    const pts = scoreRound([[], ['AH0', '5S0'], ['KD0'], ['2C0', '3C0']], [true, true, false, true], 0, false, H);
    expect(pts).toEqual([-30, 20, 100, 5]);
  });

  test('full hand: winner −60 and everything doubled (unopened 200)', () => {
    expect(scoreRound([[], ['KD0'], ['2C0'], ['3C0']], [true, true, false, true], 0, true, H)).toEqual([-60, 20, 200, 6]);
  });

  test('going out after earlier melds or with lay-offs is not a full hand', () => {
    const table = meld(formMeld(['5S0', '6S0', '7S0'], H), 1, 2);
    const s = {
      ...rig([['8S0', '2C0'], ['KD0'], ['QD0'], ['JD0']], { melds: [table], opened: [true, false, true, false] }),
      step: 'meld' as const,
      turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: true },
    };
    const l = E.apply(s, 0, { type: 'layoff', card: '8S0', meld: 1 });
    const out = E.apply(l, 0, { type: 'discard', card: '2C0' });
    expect(out.lastRound).toMatchObject({ winner: 0, fullHand: false, points: [-30, 100, 10, 100] });
  });

  test('next dealer: worst score of the round; dealer keeps it on a tie, else first tied anticlockwise', () => {
    expect(nextDealer([-30, 40, 100, 20], 3, 'loser')).toBe(2);
    expect(nextDealer([-30, 100, 40, 100], 3, 'loser')).toBe(3);
    expect(nextDealer([-30, 100, 100, 20], 3, 'loser')).toBe(1);
    expect(nextDealer([100, -30, 40, 100], 1, 'loser')).toBe(3);
    expect(nextDealer([100, -30, 40, 100], 1, 'rotate')).toBe(2);
  });

  test('lowest total after the last round wins; a tie for lowest plays on', () => {
    let s = fresh(5, { rounds: 1 });
    s = { ...s, step: 'meld', hands: [['2C0'], ['KD0'], ['QD0'], ['JD0']], turnsTaken: [1, 1, 1, 1], opened: [true, true, true, true], turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: true } };
    const out = E.apply(s, 0, { type: 'discard', card: '2C0' });
    expect(out.phase).toBe('gameOver');
    expect(out.winner).toBe(0);
    const tie = { ...s, scores: [40, 0, 0, 0] };
    const t = E.apply(tie, 0, { type: 'discard', card: '2C0' });
    expect(t.scores).toEqual([10, 10, 10, 10]);
    expect(t.phase).toBe('roundOver');
  });
});

describe('Hand — bot', () => {
  test('partition finds the best melds, using a wild where it helps', () => {
    const p = bestPartition(['QS0', 'KS0', 'AS0', 'TD0', 'TC0', 'TH0', '2C0', '5D0', 'AH0', '9S1'], H, false, 'value');
    expect(p.value).toBeGreaterThanOrEqual(61);
    const used = p.melds.flatMap((m) => m.cards);
    expect(new Set(used).size).toBe(used.length);
    for (const m of p.melds) expect(formMeld(m.cards, H, m.wildHigh)).not.toBeNull();
    const w = bestPartition(['5S0', '7S0', 'AH0', '2D0'], H, false);
    expect(w.melds).toHaveLength(1);
    expect(w.left).toEqual(['2D0']);
  });

  test('partition handles duplicates from the two packs', () => {
    const p = bestPartition(['5S0', '5S1', '6S0', '6S1', '7S0', '7S1'], H, false);
    expect(p.melds).toHaveLength(2);
    expect(p.left).toEqual([]);
  });

  test('bot games run to the end with every action legal and the cards conserved', () => {
    for (const seed of [1, 2, 3]) {
      let s = fresh(seed, { rounds: 2 });
      let guard = 0;
      while (!E.isOver(s) && guard++ < 6000) {
        const seat = E.pendingSeats(s)[0];
        s = E.apply(s, seat, handBot(s, seat));
        if (s.phase === 'playing') {
          const n = s.hands.flat().length + s.stock.length + s.discard.length + s.melds.flatMap((m) => m.cards).length + (s.indicator ? 1 : 0);
          expect(n).toBe(106);
        }
      }
      expect(E.isOver(s)).toBe(true);
      expect(s.history.length).toBeGreaterThanOrEqual(2);
      for (const r of s.history) expect(r.points.filter((p) => p < 0)).toHaveLength(1);
    }
  });

  test('views hide other hands', () => {
    const s = fresh(9);
    const v = E.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(v.handCounts).toEqual([15, 14, 14, 14]);
    expect(JSON.stringify(v)).not.toContain(s.hands[0].filter((c) => !s.hands[1].includes(c))[0]);
  });
});

describe('Hand — 2 and 3 players (pagat: "2, 3 or 4 players playing as individuals")', () => {
  const table = (players: number, seed = 1, cfg: Partial<HandConfig> = {}) => E.init({ players, ...cfg }, seed);

  test.each([2, 3])('%i players: 14 each, 15 to the dealer’s right; dealer is the last seat', (n) => {
    const s = table(n, 4);
    expect(s.hands).toHaveLength(n);
    expect(s.dealer).toBe(n - 1);
    expect(s.turn).toBe(0);
    expect(s.hands.map((h) => h.length)).toEqual([15, ...Array(n - 1).fill(14)]);
    expect(s.stock).toHaveLength(106 - (14 * n + 1) - 1);
    expect(s.scores).toEqual(Array(n).fill(0));
    expect(s.opened).toEqual(Array(n).fill(false));
    expect(E.view(s, 0).handCounts).toHaveLength(n);
  });

  test('turns go round the smaller table', () => {
    let s = table(3, 2);
    s = E.apply(s, 0, { type: 'discard', card: s.hands[0][0] });
    expect(s.turn).toBe(1);
    s = E.apply(s, 1, { type: 'draw' });
    s = E.apply(s, 1, { type: 'discard', card: s.hands[1][0] });
    expect(s.turn).toBe(2);
    s = E.apply(s, 2, { type: 'draw' });
    s = E.apply(s, 2, { type: 'discard', card: s.hands[2][0] });
    expect(s.turn).toBe(0);
  });

  test('the round ends without a score when the stock is down to the number of players (2)', () => {
    let s = table(2, 5);
    s = E.apply(s, 0, { type: 'discard', card: s.hands[0][0] });
    s = { ...s, stock: s.stock.slice(0, 3) };
    s = E.apply(s, 1, { type: 'draw' }); // 2 left = number of players
    s = E.apply(s, 1, { type: 'discard', card: s.hands[1].find((c) => !c.startsWith('JK'))! });
    expect(s.lastEvent).toEqual({ type: 'noScore' });
    expect(s.lastRound!.points).toEqual([0, 0]);
  });

  test('next dealer with fewer players: worst score deals, ties go anticlockwise from the dealer', () => {
    expect(nextDealer([10, 40], 0, 'loser')).toBe(1);
    expect(nextDealer([40, 40, 5], 2, 'loser')).toBe(0);
    expect(nextDealer([5, 5, 5], 1, 'loser')).toBe(1);
    expect(nextDealer([0, 0, 0], 2, 'rotate')).toBe(0);
    expect(nextDealer([0, 0], 1, 'rotate')).toBe(0);
  });

  test('a bad player count falls back to four', () => {
    expect(table(5).hands).toHaveLength(4);
    expect(table(1).hands).toHaveLength(4);
  });

  test.each([2, 3])('%i-player bot games run to the end with the cards conserved', (n) => {
    for (const seed of [1, 2]) {
      let s = table(n, seed, { rounds: 2 });
      let guard = 0;
      while (!E.isOver(s) && guard++ < 6000) {
        const seat = E.pendingSeats(s)[0];
        expect(seat).toBeLessThan(n);
        s = E.apply(s, seat, handBot(s, seat));
        if (s.phase === 'playing') {
          const total = s.hands.flat().length + s.stock.length + s.discard.length + s.melds.flatMap((m) => m.cards).length + (s.indicator ? 1 : 0);
          expect(total).toBe(106);
        }
      }
      expect(E.isOver(s)).toBe(true);
      for (const r of s.history) {
        expect(r.points).toHaveLength(n);
        expect(r.points.filter((p) => p < 0)).toHaveLength(1);
      }
    }
  });
});
