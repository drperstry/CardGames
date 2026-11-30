import { rankOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { shayebBot } from '../bot';
import {
  DEFAULT_SHAYEB_CONFIG,
  giverOf,
  pairCards,
  SHAYEB,
  shayebDeck,
  shayebEngine as E,
  type ShayebConfig,
  type ShayebState,
} from '../engine';

const fresh = (seed = 1, c: Partial<ShayebConfig> = {}) => E.init({ firstDealer: 3, ...c }, seed); // seat 0 is dealer's right

/** A hand-built state in the draw phase. */
function rig(hands: Card[][], turn: number, c: Partial<ShayebConfig> = {}): ShayebState {
  const s = fresh(1, c);
  return { ...s, hands, phase: 'draw', turn, opened: [true, true, true, true], out: hands.map((h, i) => (h.length ? -1 : i)).filter((i) => i >= 0) };
}

/** Let bots play (every pending seat) until the predicate holds. */
function run(s: ShayebState, until: (s: ShayebState) => boolean, max = 2000): ShayebState {
  let guard = 0;
  while (!until(s) && guard++ < max) {
    const seat = E.pendingSeats(s)[0];
    if (seat === undefined) break;
    s = E.apply(s, seat, shayebBot(s, seat));
  }
  return s;
}

const roundDone = (s: ShayebState) => s.phase === 'roundOver' || s.phase === 'gameOver';

describe('pack and deal', () => {
  it('49 cards: K♠ K♦ K♣ removed, K♥ kept', () => {
    const d = shayebDeck();
    expect(d).toHaveLength(49);
    expect(d.filter((c) => rankOf(c) === 'K')).toEqual([SHAYEB]);
    expect(new Set(d).size).toBe(49);
  });

  it('auto pairs: the opening throw keeps every card accounted for; deterministic', () => {
    const s = fresh(9, { autoPairs: true });
    expect(s.hands.flat().length + s.discards.length).toBe(49);
    expect(fresh(9, { autoPairs: true })).toEqual(s);
    expect(s.dealer).toBe(3);
  });

  it('exact deal sizes before any throw', () => {
    // With autoPairs off nobody has thrown yet.
    for (let seed = 1; seed <= 20; seed++) {
      const s = fresh(seed);
      expect(s.discards).toHaveLength(0);
      expect(s.hands.map((h) => h.length)).toEqual([13, 12, 12, 12]);
      expect(new Set(s.hands.flat()).size).toBe(49);
    }
    const s = E.init({ firstDealer: 1 }, 4);
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 13, 12]);
  });
});

describe('pairs', () => {
  it('pairs by rank regardless of suit; three of a kind keeps one; four makes two pairs', () => {
    expect(pairCards(['5S', '5H', '9C'])).toEqual(['5S', '5H']);
    expect(pairCards(['5S', '5H', '5D']).length).toBe(2);
    expect(pairCards(['5S', '5H', '5D', '5C']).length).toBe(4);
    expect(pairCards(['KH', 'QS', 'JD'])).toEqual([]);
  });

  it('opening: every seat with pairs must throw or keep; seats without pairs are not asked', () => {
    const s = fresh(3);
    const pending = E.pendingSeats(s);
    expect(pending.length).toBeGreaterThan(0);
    for (const p of pending) expect(pairCards(s.hands[p]).length).toBeGreaterThan(0);
    expect(E.legalActions(s, pending[0])).toEqual(expect.arrayContaining([{ type: 'throwPairs' }, { type: 'keep' }]));
  });

  it('after the opening throw nobody holds a pair and play starts with the dealer’s right', () => {
    let s = fresh(5);
    for (const p of E.pendingSeats(s)) s = E.apply(s, p, { type: 'throwPairs' });
    expect(s.phase).toBe('draw');
    expect(s.turn).toBe(0);
    for (const h of s.hands) expect(pairCards(h)).toEqual([]);
    expect(s.hands.flat().length + s.discards.length).toBe(49);
    // Every rank except K is left an even number of times overall → odd total in hands = 1 (the K♥) mod 2.
    expect(s.hands.flat().length % 2).toBe(1);
  });

  it('keeping pairs is allowed (they stay in the hand)', () => {
    let s = fresh(5);
    const p = E.pendingSeats(s)[0];
    const before = s.hands[p].length;
    s = E.apply(s, p, { type: 'keep' });
    expect(s.hands[p]).toHaveLength(before);
    expect(s.opened[p]).toBe(true);
  });

  it('auto pairs house rule throws for everyone and goes straight to play', () => {
    const s = fresh(5, { autoPairs: true });
    expect(s.phase).toBe('draw');
    for (const h of s.hands) expect(pairCards(h)).toEqual([]);
  });
});

describe('drawing', () => {
  it('you draw from the previous player by position; the drawn card leaves their fan', () => {
    let s = rig([['2S', '3S'], ['2H', '4H'], ['5C', 'KH'], ['6D', '7D']], 1);
    expect(giverOf(s, 1)).toBe(0);
    expect(E.legalActions(s, 1).filter((a) => a.type === 'draw')).toHaveLength(2);
    s = E.apply(s, 1, { type: 'draw', index: 0 });
    expect(s.hands[0]).toEqual(['3S']);
    expect(s.hands[1].sort()).toEqual(['2H', '2S', '4H']);
    expect(s.phase).toBe('pairs'); // made a pair of 2s
    expect(s.lastDraw).toMatchObject({ from: 0, to: 1, index: 0, card: '2S' });
  });

  it('only the turn player may draw; others can only fan their cards', () => {
    const s = rig([['2S', '3S'], ['2H', '4H'], ['5C', 'KH'], ['6D', '7D']], 1);
    expect(() => E.apply(s, 2, { type: 'draw', index: 0 })).toThrow(IllegalActionError);
    expect(() => E.apply(s, 1, { type: 'draw', index: 2 })).toThrow(IllegalActionError);
    expect(E.legalActions(s, 2)).toEqual([{ type: 'shuffle' }]);
  });

  it('no pair → the turn passes right at once', () => {
    let s = rig([['2S', '3S'], ['5H', '4H'], ['5C', 'KH'], ['6D', '7D']], 1);
    s = E.apply(s, 1, { type: 'draw', index: 1 }); // 3S: no pair
    expect(s.phase).toBe('draw');
    expect(s.turn).toBe(2);
  });

  it('throwing pairs ends the turn; the pair is public', () => {
    let s = rig([['2S', '3S'], ['2H', '4H'], ['5C', 'KH'], ['6D', '7D']], 1);
    s = E.apply(s, 1, { type: 'draw', index: 0 });
    s = E.apply(s, 1, { type: 'throwPairs' });
    expect(s.hands[1]).toEqual(['4H']);
    expect(s.discards.slice().sort()).toEqual(['2H', '2S']);
    expect(s.lastThrow?.seat).toBe(1);
    expect(s.turn).toBe(2);
    expect(s.phase).toBe('draw');
  });

  it('skips players who are out: you draw from the nearest previous player with cards', () => {
    let s = rig([['2S', '3S'], [], ['5C', 'KH'], ['6D', '7D']], 2);
    expect(giverOf(s, 2)).toBe(0);
    s = E.apply(s, 2, { type: 'draw', index: 1 }); // 3S, no pair
    expect(s.turn).toBe(3); // seat 3 then draws from seat 2
    expect(giverOf(s, 3)).toBe(2);
  });

  it('drawing someone’s last card puts them out (safe), before the drawer', () => {
    let s = rig([['2S'], ['2H', '4H'], ['4C', 'KH'], ['6D', '6S']], 1, { scoring: 'placement' });
    s = { ...s, hands: [['2S'], ['2H', '4H'], ['4C', 'KH'], ['9D', '9S']], out: [] };
    s = E.apply(s, 1, { type: 'draw', index: 0 }); // takes the 2S, seat 0 out
    expect(s.out).toEqual([0]);
    s = E.apply(s, 1, { type: 'throwPairs' });
    expect(s.hands[1]).toEqual(['4H']);
  });

  it('the round ends when only the K♥ holder has cards; placement scoring 300/150/75/25', () => {
    // Seat 3 holds 9s (a kept pair) — order: seat 0 out first, then the rest.
    let s = rig([['2S'], ['2H'], ['KH'], []], 1);
    s = { ...s, out: [3] };
    s = E.apply(s, 1, { type: 'draw', index: 0 }); // seat 0 out (2nd), seat 1 has a pair
    s = E.apply(s, 1, { type: 'throwPairs' }); // seat 1 out (3rd) → only K♥ left
    expect(s.phase).toBe('roundOver');
    expect(s.lastRound).toMatchObject({ order: [3, 0, 1], shayeb: 2, points: [150, 75, 25, 300] });
    expect(s.scores).toEqual([150, 75, 25, 300]);
  });

  it('penalty scoring: the Shayeb takes a point', () => {
    let s = rig([['2S'], ['2H'], ['KH'], []], 1, { scoring: 'penalty' });
    s = { ...s, out: [3] };
    s = E.apply(s, 1, { type: 'draw', index: 0 });
    s = E.apply(s, 1, { type: 'throwPairs' });
    expect(s.lastRound?.points).toEqual([0, 0, 1, 0]);
  });

  it('the K♥ moves with the draw and the drawn card is hidden from the other players', () => {
    let s = rig([['KH', '3S'], ['5H', '4H'], ['5C', '3C'], ['6D', '7D']], 1);
    s = E.apply(s, 1, { type: 'draw', index: 0 });
    expect(s.hands[1]).toContain('KH');
    expect(E.view(s, 1).lastDraw?.card).toBe('KH');
    expect(E.view(s, 0).lastDraw?.card).toBe('KH');
    expect(E.view(s, 2).lastDraw?.card).toBeNull();
    expect(E.view(s, 3).lastDraw).toMatchObject({ from: 0, to: 1, index: 0, card: null });
  });

  it('views never show other hands', () => {
    const s = fresh(2, { autoPairs: true });
    const v = E.view(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.hands[0]));
    expect(v.handCounts).toEqual(s.hands.map((h) => h.length));
  });
});

describe('fanning the cards', () => {
  it('swap and shuffle rearrange only your own fan, any time during play', () => {
    let s = rig([['2S', '3S', '4S'], ['5H', '4H'], ['5C', 'KH'], ['6D', '7D']], 1);
    s = E.apply(s, 2, { type: 'swap', i: 0, j: 1 });
    expect(s.hands[2]).toEqual(['KH', '5C']);
    expect(s.turn).toBe(1);
    const sh = E.apply(s, 0, { type: 'shuffle' });
    expect(sh.hands[0].slice().sort()).toEqual(['2S', '3S', '4S']);
    expect(sh.nonce).toBe(s.nonce + 1);
    expect(() => E.apply(s, 2, { type: 'swap', i: 0, j: 5 })).toThrow(IllegalActionError);
    expect(() => E.apply(s, 2, { type: 'swap', i: 1, j: 1 })).toThrow(IllegalActionError);
    expect(E.isSideAction({ type: 'swap' })).toBe(true);
    expect(E.isSideAction({ type: 'draw' })).toBe(false);
  });

  it('the giver’s order decides what you get', () => {
    let s = rig([['KH', '3S'], ['5H', '4H'], ['5C', '3C'], ['6D', '7D']], 1);
    s = E.apply(s, 0, { type: 'swap', i: 0, j: 1 });
    s = E.apply(s, 1, { type: 'draw', index: 0 });
    expect(s.lastDraw?.card).toBe('3S');
  });
});

describe('match', () => {
  it('placement: five rounds, the deal passes right, highest total wins', () => {
    let s = fresh(11);
    const dealers: number[] = [];
    for (let r = 0; r < 5; r++) {
      dealers.push(s.dealer);
      s = run(s, roundDone);
      expect(roundDone(s)).toBe(true);
      if (s.phase === 'roundOver') s = E.apply(s, s.turn, { type: 'nextRound' });
    }
    expect(dealers).toEqual([3, 0, 1, 2, 3]);
    expect(s.phase).toBe('gameOver');
    expect(s.history).toHaveLength(5);
    const best = Math.max(...s.scores);
    expect(s.winners).toEqual(s.scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0));
    // Every round hands out exactly 300 + 150 + 75 + 25.
    for (const h of s.history) expect(h.points.reduce((a, b) => a + b, 0)).toBe(550);
  });

  it('penalty: ends when someone reaches the limit; fewest points wins', () => {
    let s = fresh(4, { scoring: 'penalty', penaltyLimit: 3 });
    let guard = 0;
    while (s.phase !== 'gameOver' && guard++ < 50) {
      s = run(s, roundDone);
      if (s.phase === 'roundOver') s = E.apply(s, s.turn, { type: 'nextRound' });
    }
    expect(s.phase).toBe('gameOver');
    expect(Math.max(...s.scores)).toBe(3);
    expect(s.history.length).toBe(s.scores.reduce((a, b) => a + b, 0));
    const least = Math.min(...s.scores);
    expect(s.winners).toEqual(s.scores.map((v, i) => (v === least ? i : -1)).filter((i) => i >= 0));
  });

  it('300 bot rounds: cards are conserved, the Shayeb is always the last holder', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let s = fresh(seed, { autoPairs: seed % 2 === 0 });
      s = run(s, (x) => {
        expect(x.hands.flat().length + x.discards.length).toBe(49);
        return roundDone(x);
      });
      expect(roundDone(s)).toBe(true);
      const r = s.lastRound!;
      expect(s.hands[r.shayeb]).toEqual([SHAYEB]);
      expect([...r.order, r.shayeb].sort()).toEqual([0, 1, 2, 3]);
      expect(r.order).toEqual(s.out);
    }
  });

  it('only the next dealer deals the next round', () => {
    let s = run(fresh(8), roundDone);
    expect(E.pendingSeats(s)).toEqual([0]);
    expect(() => E.apply(s, 1, { type: 'nextRound' })).toThrow(IllegalActionError);
    s = E.apply(s, 0, { type: 'nextRound' });
    expect(s.dealer).toBe(0);
    expect(s.hands[1]).toHaveLength(13);
  });

  it('defaults', () => {
    expect(DEFAULT_SHAYEB_CONFIG).toEqual({ scoring: 'placement', rounds: 5, penaltyLimit: 5, autoPairs: false });
  });
});

describe('bot', () => {
  it('always throws pairs and never shuffles on its turn', () => {
    let s = fresh(6);
    for (const p of E.pendingSeats(s)) expect(shayebBot(s, p)).toEqual({ type: 'throwPairs' });
    s = run(s, (x) => x.phase === 'draw');
    const a = shayebBot(s, s.turn);
    expect(a.type).toBe('draw');
  });

  it('draw picks are spread over the fan', () => {
    const picks = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = fresh(seed, { autoPairs: true });
      const a = shayebBot(s, s.turn);
      if (a.type === 'draw') picks.add(a.index);
    }
    expect(picks.size).toBeGreaterThan(3);
  });
});
