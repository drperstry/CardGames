import { buildDeck, rankOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { basraBot, basraRisk } from '../bot';
import {
  basraEngine as E,
  basraFor,
  captureFor,
  cardPoints,
  DEFAULT_BASRA_CONFIG as D,
  numeralValue,
  scoreDeal,
  type BasraConfig,
  type BasraState,
} from '../engine';

const cfg = (p: Partial<BasraConfig> = {}): BasraConfig => ({ ...D, ...p });
const fresh = (seed = 1, c: Partial<BasraConfig> = {}) => E.init({ firstDealer: 3, ...c }, seed); // seat 0 leads
const sorted = (xs: readonly Card[]) => xs.slice().sort();

/** A hand-built mid-deal state (stock empty unless given). */
function rig(p: { hands: Card[][]; floor: Card[]; stock?: Card[]; turn?: number; config?: Partial<BasraConfig> }): BasraState {
  const s = fresh(1, p.config);
  return { ...s, hands: p.hands, floor: p.floor, stock: p.stock ?? [], turn: p.turn ?? 0, piles: [[], []], basras: [[], []], lastCapturer: null };
}

/** Play bots until the deal (or game) ends. */
function playDeal(s: BasraState): BasraState {
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 100) s = E.apply(s, s.turn, basraBot(s, s.turn));
  return s;
}

describe('deal', () => {
  it('4 cards each and 4 face up; 32 left; dealer-right leads; deterministic', () => {
    const s = fresh(5);
    expect(s.hands.map((h) => h.length)).toEqual([4, 4, 4, 4]);
    expect(s.floor).toHaveLength(4);
    expect(s.stock).toHaveLength(32);
    expect(new Set([...s.hands.flat(), ...s.floor, ...s.stock]).size).toBe(52);
    expect(s.turn).toBe(0);
    expect(fresh(5).floor).toEqual(s.floor);
  });

  it('jacks and the 7♦ never start on the floor (buried and replaced)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = fresh(seed);
      expect(s.floor.some((c) => rankOf(c) === 'J' || c === '7D')).toBe(false);
      expect(s.floor).toHaveLength(4);
      expect(new Set([...s.hands.flat(), ...s.floor, ...s.stock]).size).toBe(52);
    }
  });

  it('without the special komi, the 7♦ may start on the floor (jacks still may not)', () => {
    let seen = false;
    for (let seed = 1; seed <= 400 && !seen; seed++) {
      const s = fresh(seed, { sevenDiamonds: false });
      expect(s.floor.some((c) => rankOf(c) === 'J')).toBe(false);
      seen = s.floor.includes('7D');
    }
    expect(seen).toBe(true);
  });

  it('after four plays each, four more cards each and none to the floor; same rotation continues', () => {
    let s = fresh(3);
    for (let i = 0; i < 16; i++) {
      const floor = s.floor.length;
      s = E.apply(s, s.turn, basraBot(s, s.turn));
      const lp = s.lastPlay!;
      // The floor only changes by the played card or the captured cards.
      expect(s.floor.length).toBe(lp.captured.length ? floor - lp.captured.length : floor + 1);
    }
    expect(s.hands.map((h) => h.length)).toEqual([4, 4, 4, 4]);
    expect(s.stock).toHaveLength(16);
    expect(s.turn).toBe(0);
  });
});

describe('card values', () => {
  it('numerals count face value, ace 1; court cards have none', () => {
    expect(numeralValue('AS')).toBe(1);
    expect(numeralValue('TH')).toBe(10);
    expect(numeralValue('7D')).toBe(7);
    expect(numeralValue('JS')).toBeNull();
    expect(numeralValue('QS')).toBeNull();
    expect(numeralValue('KS')).toBeNull();
  });
  it('points: jacks and aces 1, 2♣ 2, 10♦ 3, others 0', () => {
    expect(cardPoints('JH')).toBe(1);
    expect(cardPoints('AC')).toBe(1);
    expect(cardPoints('2C')).toBe(2);
    expect(cardPoints('2D')).toBe(0);
    expect(cardPoints('TD')).toBe(3);
    expect(cardPoints('TS')).toBe(0);
    expect(buildDeck().reduce((a, c) => a + cardPoints(c), 0)).toBe(13); // 43 with the 30 majority
  });
});

describe('capturing', () => {
  const c = cfg();
  it('matching rank takes the card', () => {
    expect(captureFor('7S', ['7H', '3C'], c)).toEqual(['7H']);
    expect(captureFor('QS', ['QH', '3C'], c)).toEqual(['QH']);
  });
  it('a numeral takes groups that add up to it (ace = 1)', () => {
    expect(sorted(captureFor('9S', ['5H', '4C', 'KD'], c))).toEqual(sorted(['5H', '4C']));
    expect(sorted(captureFor('3S', ['AH', '2C'], c))).toEqual(sorted(['AH', '2C']));
    expect(sorted(captureFor('7S', ['AH', '6C', 'QD'], c))).toEqual(sorted(['AH', '6C']));
  });
  it('several groups and matches at once: a 10 over 4, 6, 10 takes all three', () => {
    expect(sorted(captureFor('TS', ['4H', '6C', 'TD'], c))).toEqual(sorted(['4H', '6C', 'TD']));
    expect(sorted(captureFor('7S', ['AH', '6C', '3D', '4S', '7C', '2H'], c))).toEqual(sorted(['AH', '6C', '3D', '4S', '7C']));
  });
  it('takes the largest disjoint packing, and on equal size the one with more points', () => {
    // 6 over 3,3,2,4: {3,3} + nothing, or {2,4} + nothing, or {2,4} and {3,3} → all four.
    expect(sorted(captureFor('6S', ['3H', '3C', '2D', '4S'], c))).toEqual(sorted(['3H', '3C', '2D', '4S']));
    // 3 over A + 2♣ or A + 2♦ (one ace): takes the 2♣.
    expect(sorted(captureFor('3S', ['AH', '2D', '2C'], c))).toEqual(sorted(['AH', '2C']));
  });
  it('court cards are only taken by the same rank (or a sweeper)', () => {
    expect(captureFor('QS', ['KH', 'QD', 'QC'], c).sort()).toEqual(['QC', 'QD']);
    expect(captureFor('KS', ['QH'], c)).toEqual([]);
    expect(captureFor('9S', ['QH', 'KD'], c)).toEqual([]);
  });
  it('a card that captures nothing stays on the floor', () => {
    expect(captureFor('8S', ['3H', '4C'], c)).toEqual([]);
    expect(captureFor('8S', [], c)).toEqual([]);
  });
  it('a jack takes the whole floor; on an empty floor it stays', () => {
    expect(sorted(captureFor('JS', ['3H', 'KC', 'QD'], c))).toEqual(sorted(['3H', 'KC', 'QD']));
    expect(captureFor('JS', [], c)).toEqual([]);
    expect(captureFor('JS', ['JH'], c)).toEqual(['JH']);
  });
  it('the 7♦ takes everything when special; otherwise it is an ordinary 7', () => {
    expect(sorted(captureFor('7D', ['3H', 'KC', '9D'], c))).toEqual(sorted(['3H', 'KC', '9D']));
    expect(sorted(captureFor('7D', ['3H', 'KC', '4D'], cfg({ sevenDiamonds: false })))).toEqual(sorted(['3H', '4D']));
    // On the floor the 7♦ is taken like any seven.
    expect(captureFor('7S', ['7D'], c)).toEqual(['7D']);
  });
  it('a jack lying on the floor can only be taken by a jack or the komi', () => {
    expect(captureFor('5S', ['JH', '5C'], c)).toEqual(['5C']);
    expect(sorted(captureFor('7D', ['JH', '5C'], c))).toEqual(sorted(['JH', '5C']));
  });
});

describe('basra', () => {
  const c = cfg();
  it('clearing the floor with a numeral or court card is a basra (10)', () => {
    expect(basraFor('7S', ['7H'], c)).toBe(10);
    expect(basraFor('9S', ['5H', '4C'], c)).toBe(10);
    expect(basraFor('QS', ['QH'], c)).toBe(10);
    expect(basraFor('9S', ['5H', '4C', '3D'], c)).toBe(0); // 3 remains
  });
  it('a jack clearing the floor is never a basra', () => {
    expect(basraFor('JS', ['5H', '4C'], c)).toBe(0);
    expect(basraFor('JS', ['JH'], c)).toBe(0);
  });
  it('house rule: a jack on a lone jack is a double basra (20)', () => {
    const j = cfg({ jackDoubleBasra: true });
    expect(basraFor('JS', ['JH'], j)).toBe(20);
    expect(basraFor('JS', ['JH', '2C'], j)).toBe(0);
    expect(basraFor('JS', ['5H'], j)).toBe(0);
  });
  it('the komi is a basra only on numerals totalling 10 or less', () => {
    expect(basraFor('7D', ['3H', '4C', '2S'], c)).toBe(10); // 9
    expect(basraFor('7D', ['6H', '4C'], c)).toBe(10); // 10
    expect(basraFor('7D', ['6H', '5C'], c)).toBe(0); // 11
    expect(basraFor('7D', ['2H', 'QC'], c)).toBe(0); // picture card
    expect(basraFor('7D', ['JH'], c)).toBe(0);
    expect(basraFor('7D', [], c)).toBe(0);
  });
  it('a basra is recorded for the team and the capturer takes the card too', () => {
    let s = rig({ hands: [['9S', '2H'], ['3C', '4D'], ['5S', '6D'], ['8C', '8D']], floor: ['5H', '4C'], stock: [] });
    s = E.apply(s, 0, { type: 'play', card: '9S' });
    expect(s.floor).toEqual([]);
    expect(s.basras[0]).toEqual([10]);
    expect(sorted(s.piles[0])).toEqual(sorted(['5H', '4C', '9S']));
    expect(s.lastPlay).toEqual({ seat: 0, card: '9S', captured: ['5H', '4C'], basra: 10 });
    expect(s.turn).toBe(1);
  });
});

describe('playing', () => {
  it('any card in hand may be played, only by the player to move', () => {
    const s = fresh(2);
    expect(E.legalActions(s, 0)).toHaveLength(4);
    expect(E.legalActions(s, 1)).toEqual([]);
    expect(() => E.apply(s, 1, { type: 'play', card: s.hands[1][0] })).toThrow(IllegalActionError);
    expect(() => E.apply(s, 0, { type: 'play', card: s.hands[1][0] })).toThrow(IllegalActionError);
  });
  it('a capture is compulsory: the card takes what it can', () => {
    let s = rig({ hands: [['5S', 'KH'], ['3C'], ['2S'], ['8C']], floor: ['5H', '9C'] });
    s = E.apply(s, 0, { type: 'play', card: '5S' });
    expect(s.floor).toEqual(['9C']);
    expect(s.basras[0]).toEqual([]);
  });
  it('a non-capturing card joins the floor', () => {
    let s = rig({ hands: [['KS', '5S'], ['3C'], ['2S'], ['8C']], floor: ['5H', '9C'] });
    s = E.apply(s, 0, { type: 'play', card: 'KS' });
    expect(s.floor).toEqual(['5H', '9C', 'KS']);
    expect(s.lastPlay!.captured).toEqual([]);
  });
});

describe('end of deal and scoring', () => {
  it('cards left on the floor go to the last capturer (no basra)', () => {
    let s = rig({ hands: [['5S'], ['KC'], ['2S'], ['8C']], floor: ['5H', '9C'] });
    s = E.apply(s, 0, { type: 'play', card: '5S' }); // team 0 captures
    s = E.apply(s, 1, { type: 'play', card: 'KC' });
    s = E.apply(s, 2, { type: 'play', card: '2S' });
    s = E.apply(s, 3, { type: 'play', card: '8C' });
    expect(s.phase).toBe('roundOver');
    expect(s.lastRound!.lastTakerTeam).toBe(0);
    expect(s.lastRound!.teams[0].cards).toBe(2 + 4);
    expect(s.lastRound!.teams[0].basras).toBe(0);
    expect(s.floor).toEqual([]);
  });

  it('27+ cards = 30; jacks/aces 1, 2♣ 2, 10♦ 3, basras 10', () => {
    const deck = buildDeck();
    const p0 = deck.slice(0, 30);
    const p1 = deck.slice(30);
    const { teams, carryAfter } = scoreDeal([p0, p1], [[10, 10], [20]], 0);
    const pts = (xs: Card[]) => xs.reduce((a, c) => a + cardPoints(c), 0);
    expect(teams[0].majority).toBe(30);
    expect(teams[1].majority).toBe(0);
    expect(teams[0].total).toBe(30 + pts(p0) + 20);
    expect(teams[1].total).toBe(pts(p1) + 20);
    expect(teams[0].total + teams[1].total).toBe(43 + 40);
    expect(carryAfter).toBe(0);
  });

  it('26–26: the 30 carries over to the next majority (60), and keeps growing', () => {
    const deck = buildDeck();
    const tie = scoreDeal([deck.slice(0, 26), deck.slice(26)], [[], []], 0);
    expect(tie.teams[0].majority + tie.teams[1].majority).toBe(0);
    expect(tie.carryAfter).toBe(30);
    expect(scoreDeal([deck.slice(0, 26), deck.slice(26)], [[], []], 30).carryAfter).toBe(60);
    const won = scoreDeal([deck.slice(0, 20), deck.slice(20)], [[], []], 30);
    expect(won.teams[1].majority).toBe(60);
    expect(won.carryAfter).toBe(0);
  });

  it('the deal passes to the right and the new dealer-right leads', () => {
    let s = playDeal(fresh(4));
    expect(s.phase).toBe('roundOver');
    expect(E.legalActions(s, 0)).toEqual([{ type: 'nextRound' }]);
    s = E.apply(s, 0, { type: 'nextRound' });
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(1);
    expect(s.round).toBe(1);
    expect(s.floor).toHaveLength(4);
    expect(s.piles).toEqual([[], []]);
  });

  it('first side to the target wins; both over → higher; equal → play on', () => {
    const near = (scores: [number, number]) => {
      const s = rig({ hands: [['5S'], ['KC'], ['2S'], ['8C']], floor: ['5H', '9C'] });
      return { ...s, scores };
    };
    let s = near([100, 0]);
    for (const seat of [0, 1, 2, 3]) s = E.apply(s, seat, { type: 'play', card: s.hands[seat][0] });
    expect(s.phase).toBe('gameOver');
    expect(s.winnerTeam).toBe(0);
    expect(E.isOver(s)).toBe(true);
    expect(E.pendingSeats(s)).toEqual([]);

    // Team 1 gets nothing but both already over: higher wins.
    s = near([99, 120]);
    for (const seat of [0, 1, 2, 3]) s = E.apply(s, seat, { type: 'play', card: s.hands[seat][0] });
    expect(s.winnerTeam).toBe(s.scores[0] > s.scores[1] ? 0 : 1);

    // Equal scores over the target: keep playing.
    const tied = near([0, 0]);
    let t = tied;
    for (const seat of [0, 1, 2, 3]) t = E.apply(t, seat, { type: 'play', card: t.hands[seat][0] });
    const gained = t.lastRound!.teams.map((x) => x.total);
    t = near([200 - gained[0], 200 - gained[1]]);
    for (const seat of [0, 1, 2, 3]) t = E.apply(t, seat, { type: 'play', card: t.hands[seat][0] });
    expect(t.scores).toEqual([200, 200]);
    expect(t.phase).toBe('roundOver');
  });
});

describe('view', () => {
  it('hides other hands and previews what each of my cards takes', () => {
    const s = rig({ hands: [['9S', 'JD', 'KS'], ['3C'], ['2S'], ['8C']], floor: ['5H', '4C'] });
    const v = E.view(s, 0);
    expect(v.hand).toEqual(['9S', 'JD', 'KS']);
    expect(v.handCounts).toEqual([3, 1, 1, 1]);
    expect(JSON.stringify(v)).not.toContain('3C');
    expect(v.previews['9S']).toEqual({ take: ['5H', '4C'], basra: 10 });
    expect(v.previews.JD).toEqual({ take: ['5H', '4C'], basra: 0 });
    expect(v.previews.KS).toEqual({ take: [], basra: 0 });
    expect(E.view(s, 1).previews).toEqual({ '3C': { take: [], basra: 0 } });
  });
});

describe('bot', () => {
  it('takes a basra when it has one', () => {
    const s = rig({ hands: [['9S', '2H', 'KS', 'JD'], ['3C'], ['2S'], ['8C']], floor: ['5H', '4C'] });
    expect(basraBot(s, 0)).toEqual({ type: 'play', card: '9S' });
  });
  it('does not waste a jack on an empty floor', () => {
    const s = rig({ hands: [['JS', '8H'], ['3C'], ['2S'], ['8C']], floor: [] });
    expect(basraBot(s, 0)).toEqual({ type: 'play', card: '8H' });
  });
  it('prefers taking the 10♦ over a plain card', () => {
    const s = rig({ hands: [['TS', '3H'], ['3C'], ['2S'], ['8C']], floor: ['TD', '3D', 'KC'] });
    expect(basraBot(s, 0)).toEqual({ type: 'play', card: 'TS' });
  });
  it('rates a lone small floor card as a basra risk', () => {
    const unseen = buildDeck().filter((c) => c !== '5H');
    expect(basraRisk(['5H'], unseen, 4, cfg())).toBeGreaterThan(2); // three 5s + the komi
    expect(basraRisk(['5H', 'KC'], unseen, 4, cfg())).toBe(0); // only a jack clears it (no basra)
    expect(basraRisk([], unseen, 4, cfg())).toBe(0);
  });
});

describe('full games', () => {
  it('bots finish whole matches; every deal accounts for all 52 cards and 43 + basra points', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let s = fresh(seed, { jackDoubleBasra: seed % 2 === 0, sevenDiamonds: seed !== 3 });
      let guard = 0;
      while (!E.isOver(s) && guard++ < 5000) {
        const seat = E.pendingSeats(s)[0];
        const before = s.phase;
        s = E.apply(s, seat, basraBot(s, seat));
        if (before === 'playing' && s.phase !== 'playing') {
          const r = s.lastRound!;
          expect(r.teams[0].cards + r.teams[1].cards).toBe(52);
          const basra = r.teams[0].basraPoints + r.teams[1].basraPoints;
          const majority = r.teams[0].majority + r.teams[1].majority;
          expect(r.teams[0].total + r.teams[1].total - majority - basra).toBe(13);
        }
      }
      expect(E.isOver(s)).toBe(true);
      expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(101);
      expect(s.winnerTeam).toBe(s.scores[0] > s.scores[1] ? 0 : 1);
    }
  });
});

describe('two players (Jawaker; pagat: "two or four players")', () => {
  const two = (seed = 1, c: Partial<BasraConfig> = {}) => E.init({ players: 2, ...c }, seed);

  it('deals 4 each + 4 to the floor; dealer is seat 1 so seat 0 leads; 40 left = six hands per deal', () => {
    const s = two(7);
    expect(s.hands.map((h) => h.length)).toEqual([4, 4]);
    expect(s.floor).toHaveLength(4);
    expect(s.stock).toHaveLength(40);
    expect(s.dealer).toBe(1);
    expect(s.turn).toBe(0);
    expect(new Set([...s.hands.flat(), ...s.floor, ...s.stock]).size).toBe(52);
  });

  it('players alternate; after both play four, four more each (no floor cards); six hands in all', () => {
    let s = two(3);
    let refills = 0;
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 100) {
      const seat = s.turn;
      expect(E.pendingSeats(s)).toEqual([seat]);
      const before = s.stock.length;
      s = E.apply(s, seat, basraBot(s, seat));
      if (s.phase === 'playing') expect(s.turn).toBe(1 - seat);
      if (s.stock.length < before) {
        refills++;
        expect(before - s.stock.length).toBe(8);
        expect(s.hands.map((h) => h.length)).toEqual([4, 4]);
      }
    }
    expect(refills).toBe(5);
    expect(guard).toBe(48);
    expect(s.phase).toBe('roundOver');
    const r = s.lastRound!;
    expect(r.teams[0].cards + r.teams[1].cards).toBe(52);
  });

  it('each player keeps their own pile and scores alone; the deal alternates', () => {
    let s = two(11);
    while (s.phase === 'playing') s = E.apply(s, s.turn, basraBot(s, s.turn));
    expect(s.turn).toBe(0); // the next dealer (seat 0) presses Deal
    expect(E.legalActions(s, 0)).toEqual([{ type: 'nextRound' }]);
    expect(E.legalActions(s, 1)).toEqual([]);
    s = E.apply(s, 0, { type: 'nextRound' });
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(1);
  });

  it('a capture goes to the capturing player\'s own pile', () => {
    const base = two(1);
    const s: BasraState = { ...base, hands: [['9S'], ['3C']], floor: ['5H', '4C'], stock: [], turn: 0, piles: [[], []], basras: [[], []], lastCapturer: null };
    const after = E.apply(s, 0, { type: 'play', card: '9S' });
    expect(sorted(after.piles[0])).toEqual(sorted(['9S', '5H', '4C']));
    expect(after.basras).toEqual([[10], []]);
    expect(after.turn).toBe(1);
  });

  it('view says two players and shows one opponent hand count', () => {
    const v = E.view(two(2), 0);
    expect(v.players).toBe(2);
    expect(v.handCounts).toEqual([4, 4]);
    expect(E.view(fresh(2), 0).players).toBe(4);
  });

  it('a bad player count falls back to four', () => {
    expect(E.init({ players: 3 as 2 }, 1).hands).toHaveLength(4);
  });

  it('bots finish whole two-player matches with all 52 cards accounted for each deal', () => {
    for (const seed of [1, 2, 3, 4]) {
      let s = two(seed, { targetScore: seed % 2 ? 101 : 121 });
      let guard = 0;
      while (!E.isOver(s) && guard++ < 5000) {
        const seat = E.pendingSeats(s)[0];
        const before = s.phase;
        s = E.apply(s, seat, basraBot(s, seat));
        if (before === 'playing' && s.phase !== 'playing') {
          const r = s.lastRound!;
          expect(r.teams[0].cards + r.teams[1].cards).toBe(52);
        }
      }
      expect(E.isOver(s)).toBe(true);
      expect(s.winnerTeam).toBe(s.scores[0] > s.scores[1] ? 0 : 1);
    }
  });
});
