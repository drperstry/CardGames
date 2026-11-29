import { type Card } from '../../../engine/cards';
import { balootBot, type BotLevel } from '../bot';
import { balootEngine as E, strictPlays, type BalootState } from '../engine';
import { cardMemory, isBoss, mayRuff, opponentsMayHaveTrumps, trumpsOut } from '../tracker';

/** Play one deal to the end with `levels[team]` bots; returns points awarded per team. */
function playDeal(seed: number, levels: [BotLevel, BotLevel]): [number, number] {
  let s = E.init({ firstDealer: 3, allowCheating: false }, seed);
  while (s.phase === 'bidding' || s.phase === 'doubling' || s.phase === 'playing') {
    const seat = E.pendingSeats(s)[0];
    const a = balootBot(s, seat, levels[seat % 2]);
    expect(E.legalActions(s, seat).length).toBeGreaterThan(0);
    s = E.apply(s, seat, a);
    if (s.round > 0) return [0, 0]; // all passed → redeal; skip this seed
  }
  return s.lastRound!.awarded;
}

/** Hand-build a mid-play Hokum position. */
function hokumState(seed: number): BalootState {
  let s = E.init({ firstDealer: 3, allowDoubling: false, allowCheating: false }, seed);
  s = E.apply(s, 0, { type: 'bid', call: 'hokum', suit: s.buyerCard![1] as never });
  while (s.phase === 'bidding') s = E.apply(s, s.turn, { type: 'bid', call: 'pass' });
  return s;
}

describe('card memory', () => {
  it('tracks outstanding cards and voids from the play', () => {
    let s = hokumState(5);
    const m0 = cardMemory(s, 0);
    expect(m0.outstanding).toHaveLength(24);
    expect(m0.outstanding.some((c) => s.hands[0].includes(c))).toBe(false);
    // Play a few tricks; any off-suit follower must be recorded as void.
    for (let i = 0; i < 12 && s.phase === 'playing'; i++) {
      s = E.apply(s, s.turn, balootBot(s, s.turn));
    }
    const m = cardMemory(s, 1);
    for (const t of [...s.tricks.map((x) => x.plays), s.trick]) {
      if (!t.length) continue;
      const led = t[0].card[1];
      for (const p of t.slice(1)) if (p.card[1] !== led) expect(m.voids[p.seat].has(led as never)).toBe(true);
    }
    expect(m.outstanding.length).toBe(32 - m.played.length - s.hands[1].length);
  });

  it('marks everyone void in a suit once all of it is accounted for', () => {
    const s = hokumState(9);
    const mine = s.hands[0];
    const suit = mine[0][1];
    const others = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'].map((r) => `${r}${suit}` as Card).filter((c) => !mine.includes(c));
    // Pretend every other card of that suit was already played in earlier tricks.
    const fake: BalootState = { ...s, tricks: [{ plays: others.map((card, i) => ({ seat: (i % 3) + 1, card })), winner: 1, points: 0 }] };
    const m = cardMemory(fake, 0);
    for (const p of [1, 2, 3]) expect(m.voids[p].has(suit as never)).toBe(true);
    expect(mayRuff(m, 1, suit as never)).toBe(suit !== s.contract!.trump && m.outstanding.some((c) => c[1] === s.contract!.trump));
  });

  it('isBoss accounts for my own hand, and trump count matches', () => {
    const s = hokumState(3);
    const m = cardMemory(s, 0);
    const trump = s.contract!.trump!;
    const myTrumps = s.hands[0].filter((c) => c[1] === trump).length;
    expect(trumpsOut(m)).toHaveLength(8 - myTrumps);
    expect(opponentsMayHaveTrumps(m)).toBe(myTrumps < 8);
    if (s.hands[0].includes(`J${trump}` as Card)) expect(isBoss(m, `J${trump}` as Card)).toBe(true);
  });
});

describe('card-counting bot', () => {
  it('always returns a legal action through whole matches', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = E.init({ allowCheating: false }, seed);
      let steps = 0;
      while (!E.isOver(s) && steps++ < 5000) {
        const seat = E.pendingSeats(s)[0];
        const a = balootBot(s, seat);
        if (a.type === 'play') expect(strictPlays(s, seat)).toContain(a.card);
        s = E.apply(s, seat, a);
      }
      expect(E.isOver(s)).toBe(true);
    }
  });

  it('does not lead trumps once the opponents are out of them', () => {
    let checked = 0;
    for (let seed = 1; seed <= 120 && checked < 15; seed++) {
      let s = hokumState(seed);
      while (s.phase === 'playing') {
        const seat = s.turn;
        if (s.trick.length === 0 && seat % 2 === 0) {
          const m = cardMemory(s, seat);
          const trump = s.contract!.trump!;
          const hasSide = s.hands[seat].some((c) => c[1] !== trump);
          if (!opponentsMayHaveTrumps(m) && hasSide && s.hands[seat].some((c) => c[1] === trump)) {
            const a = balootBot(s, seat);
            expect(a.type === 'play' && a.card[1] !== trump).toBe(true);
            checked++;
          }
        }
        s = E.apply(s, seat, balootBot(s, seat));
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('beats the easy (no memory) bot over the same deals', () => {
    let smart = 0;
    let easy = 0;
    for (let seed = 1; seed <= Number(process.env.BENCH ?? 150); seed++) {
      const a = playDeal(seed, ['normal', 'easy']);
      const b = playDeal(seed, ['easy', 'normal']);
      smart += a[0] + b[1];
      easy += a[1] + b[0];
    }
    expect(smart).toBeGreaterThan(easy);
  });
});
