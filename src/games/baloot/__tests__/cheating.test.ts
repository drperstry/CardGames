import { suitOf, type Card } from '../../../engine/cards';
import { createRng } from '../../../engine/rng';
import { IllegalActionError, sameAction } from '../../../engine/types';
import { balootBot, balootBotInterrupt, provenCheats } from '../bot';
import { balootEngine as E, strictPlays, type BalootAction, type BalootConfig, type BalootState } from '../engine';
import { classifyViolation, plausibleCheats, team, type CheatKind } from '../rules';

type Accuse = Extract<BalootAction, { type: 'accuse' }>;

/** Seat 0 buys Sun (or Hokum) immediately; at 0:0 Sun cannot be doubled so play starts. */
function startGame(seed: number, cfg: Partial<BalootConfig> = {}, call: 'sun' | 'hokum' = 'sun'): BalootState {
  let s = E.init({ firstDealer: 3, allowDoubling: false, ...cfg }, seed);
  s = E.apply(s, 0, call === 'sun' ? { type: 'bid', call: 'sun' } : { type: 'bid', call: 'hokum', suit: suitOf(s.buyerCard!) });
  while (s.phase === 'bidding') s = E.apply(s, s.turn, { type: 'bid', call: 'pass' });
  expect(s.phase).toBe('playing');
  return s;
}

/** Find a state where the seat to act holds a card it may not legally play. */
function findCheatChance(cfg: Partial<BalootConfig> = {}, call: 'sun' | 'hokum' = 'sun') {
  for (let seed = 1; seed < 500; seed++) {
    let s = startGame(seed, cfg, call);
    for (let step = 0; step < 31 && s.phase === 'playing'; step++) {
      const seat = s.turn;
      const legal = strictPlays(s, seat);
      const illegal = s.hands[seat].find((c) => !legal.includes(c));
      if (illegal) return { s, seat, illegal };
      s = E.apply(s, seat, balootBot(s, seat));
    }
  }
  throw new Error('no cheat chance found');
}

const accuseFor = (s: BalootState, accuser: number, target: number, trick: number, card: Card, kind: CheatKind): Accuse => {
  const a: Accuse = { type: 'accuse', target, trick, card, kind };
  expect(E.legalActions(s, accuser).some((x) => sameAction(x, a))).toBe(true);
  return a;
};

describe('real-table mode (cheating allowed)', () => {
  it('without the house rule, illegal cards are rejected and nobody can accuse', () => {
    const { s, seat, illegal } = findCheatChance({ allowCheating: false });
    expect(() => E.apply(s, seat, { type: 'play', card: illegal })).toThrow(IllegalActionError);
    expect(E.legalActions(s, (seat + 1) % 4).some((a) => a.type === 'accuse')).toBe(false);
  });

  it('an illegal card can be played and is recorded secretly with its cheat type', () => {
    const { s, seat, illegal } = findCheatChance();
    const next = E.apply(s, seat, { type: 'play', card: illegal });
    expect(next.violations).toEqual([{ seat, trick: s.tricks.length, card: illegal, kind: 'revoke' }]); // Sun → revoke
    for (let v = 0; v < 4; v++) expect(JSON.stringify(E.view(next, v))).not.toContain('violations');
    expect(E.view(s, seat).rulePlays).not.toContain(illegal);
  });

  it('exact catch mid-round: the catching team takes the whole round', () => {
    const { s, seat, illegal } = findCheatChance();
    const cheated = E.apply(s, seat, { type: 'play', card: illegal });
    const accuser = (seat + 1) % 4;
    const after = E.apply(cheated, accuser, accuseFor(cheated, accuser, seat, s.tricks.length, illegal, 'revoke'));
    const r = after.lastRound!;
    expect(after.phase).toBe('roundOver');
    expect(r.cheat).toMatchObject({ accuser, accused: seat, caught: true, midRound: true });
    expect(r.cheat!.claim).toEqual({ trick: s.tricks.length, card: illegal, kind: 'revoke' });
    expect(r.winnerTeam).toBe(team(accuser));
    expect(r.awarded[team(accuser)]).toBeGreaterThanOrEqual(26);
    expect(r.awarded[team(seat)]).toBe(0);
  });

  it('right cheater but the wrong card counts as a false accusation', () => {
    // Cheater revokes once, later makes an honest off-suit discard; accusing that honest card fails.
    for (let seed = 1; seed < 400; seed++) {
      let s = startGame(seed);
      let cheater = -1;
      while (s.phase === 'playing') {
        const seat = s.turn;
        const legal = strictPlays(s, seat);
        const illegal = s.hands[seat].find((c) => !legal.includes(c));
        if (cheater < 0 && illegal) {
          cheater = seat;
          s = E.apply(s, seat, { type: 'play', card: illegal });
          continue;
        }
        const botAction = balootBot(s, seat);
        if (botAction.type !== 'play') {
          s = E.apply(s, seat, botAction); // e.g. declaring a project
          continue;
        }
        const card = botAction.card;
        const trick = s.tricks.length;
        const offSuit = s.trick.length > 0 && suitOf(card) !== suitOf(s.trick[0].card);
        s = E.apply(s, seat, { type: 'play', card });
        if (seat === cheater && offSuit && s.phase === 'playing') {
          const accuser = (seat + 1) % 4;
          const after = E.apply(s, accuser, accuseFor(s, accuser, seat, trick, card, 'revoke'));
          expect(after.lastRound!.cheat!.caught).toBe(false);
          expect(after.lastRound!.winnerTeam).toBe(team(seat));
          return;
        }
      }
    }
    throw new Error('no honest off-suit play by a cheater found');
  });

  it('right card but the wrong cheat type counts as a false accusation', () => {
    // Need a Hokum revoke: the play offers both "revoke" and "noTrump"/"noOvertrump".
    for (let seed = 1; seed < 400; seed++) {
      let s = startGame(seed, {}, 'hokum');
      for (let step = 0; step < 31 && s.phase === 'playing'; step++) {
        const seat = s.turn;
        const led = s.trick[0] && suitOf(s.trick[0].card);
        const legal = strictPlays(s, seat);
        const revoke = led ? s.hands[seat].find((c) => !legal.includes(c) && suitOf(c) !== led && suitOf(c) !== s.contract!.trump && s.hands[seat].some((h) => suitOf(h) === led)) : undefined;
        if (revoke) {
          const trick = s.tricks.length;
          const st = E.apply(s, seat, { type: 'play', card: revoke });
          expect(st.violations[0].kind).toBe('revoke');
          const accuser = (seat + 1) % 4;
          const wrong = E.legalActions(st, accuser).find(
            (a): a is Accuse => a.type === 'accuse' && a.target === seat && a.card === revoke && a.kind !== 'revoke',
          );
          if (!wrong) break;
          const after = E.apply(st, accuser, wrong);
          expect(after.lastRound!.cheat).toMatchObject({ caught: false, claim: { trick, card: revoke, kind: wrong.kind } });
          expect(after.lastRound!.winnerTeam).toBe(team(seat));
          return;
        }
        s = E.apply(s, seat, balootBot(s, seat));
      }
    }
    throw new Error('no suitable Hokum revoke found');
  });

  it('accusations are offered only for opponents’ plays and only plausible kinds', () => {
    const s = startGame(3);
    expect(E.legalActions(s, 1).some((a) => a.type === 'accuse')).toBe(false); // nothing played yet
    let st = s;
    for (let i = 0; i < 6; i++) st = E.apply(st, st.turn, balootBot(st, st.turn));
    const opts = E.legalActions(st, 1).filter((a): a is Accuse => a.type === 'accuse');
    for (const o of opts) {
      expect(team(o.target)).not.toBe(team(1));
      expect(['revoke']).toContain(o.kind); // Sun: only revokes exist
      // Never offered for a card that followed suit in Sun.
      const plays = o.trick < st.tricks.length ? st.tricks[o.trick].plays : st.trick;
      expect(suitOf(o.card)).not.toBe(suitOf(plays[0].card));
    }
  });

  it('a cheat can be caught on the round summary, overturning the score (once per round)', () => {
    const { s, seat, illegal } = findCheatChance();
    let st = E.apply(s, seat, { type: 'play', card: illegal });
    while (st.phase === 'playing') st = E.apply(st, st.turn, balootBot(st, st.turn));
    expect(st.phase).toBe('roundOver');
    const accuser = (seat + 1) % 4;
    const after = E.apply(st, accuser, accuseFor(st, accuser, seat, s.tricks.length, illegal, 'revoke'));
    expect(after.lastRound!.cheat).toMatchObject({ caught: true, midRound: false });
    expect(after.history).toHaveLength(st.history.length);
    expect(after.scores[team(seat)]).toBe(after.lastRound!.scoresBefore[team(seat)]);
    expect(E.legalActions(after, accuser).some((a) => a.type === 'accuse')).toBe(false);
  });

  it('match end waits for the review window; bots never cheat', () => {
    let s = E.init({}, 11);
    while (!E.isOver(s)) s = E.apply(s, E.pendingSeats(s)[0], balootBot(s, E.pendingSeats(s)[0]));
    expect(s.winnerTeam).not.toBeNull();
    expect(s.violations).toEqual([]);
  });
});

describe('cheat classification', () => {
  it('every real violation is classified into a kind the accuser is offered', () => {
    // Random cheaters in many Hokum and Sun rounds (locked doubles included).
    for (let seed = 1; seed <= 150; seed++) {
      const rng = createRng(seed);
      let s = startGame(seed, {}, seed % 2 ? 'hokum' : 'sun');
      if (seed % 3 === 0) s = { ...s, contract: { ...s.contract!, locked: s.contract!.mode === 'hokum' } };
      while (s.phase === 'playing') {
        const seat = s.turn;
        const legal = strictPlays(s, seat);
        const illegal = s.hands[seat].filter((c) => !legal.includes(c));
        const card = illegal.length && rng() < 0.4 ? illegal[Math.floor(rng() * illegal.length)] : legal[Math.floor(rng() * legal.length)];
        const before = s.trick.slice();
        const trick = s.tricks.length;
        s = E.apply(s, seat, { type: 'play', card });
        const v = s.violations.find((x) => x.trick === trick && x.seat === seat && x.card === card);
        if (v) expect(plausibleCheats(before, seat, card, s.contract!.mode, s.contract!.trump, s.contract!.locked)).toContain(v.kind);
      }
    }
  });

  it('classifies Hokum cases', () => {
    const ctx = { seat: 2, mode: 'hokum' as const, trump: 'H' as const, locked: false, played: [] as Card[] };
    // Opponent (1) winning with a plain card, I'm void in spades, discard a diamond while holding a heart.
    expect(classifyViolation({ ...ctx, hand: ['7D', '8H'], plays: [{ seat: 0, card: '7S' }, { seat: 1, card: 'AS' }] }, '7D')).toBe('noTrump');
    // Opponent trumped; I could over-trump but played a lower trump.
    expect(classifyViolation({ ...ctx, hand: ['7H', 'JH'], plays: [{ seat: 0, card: '7S' }, { seat: 1, card: 'AH' }] }, '7H')).toBe('noOvertrump');
    // Held the led suit but played something else.
    expect(classifyViolation({ ...ctx, hand: ['8S', '7D'], plays: [{ seat: 1, card: 'AS' }] }, '7D')).toBe('revoke');
    // Locked double lead.
    expect(classifyViolation({ ...ctx, locked: true, hand: ['JH', '7S'], plays: [] }, 'JH')).toBe('lockedLead');
  });
});

describe('bots catching cheats from table evidence', () => {
  const stateWith = (tricks: Card[][], mode: 'sun' | 'hokum' = 'sun', trump: 'H' | null = null, observerHand: Card[] = []): BalootState => {
    const base = startGame(1);
    return {
      ...base,
      contract: { ...base.contract!, mode, trump },
      hands: [observerHand, [], [], []],
      tricks: tricks.map((cards) => ({ plays: cards.map((card, seat) => ({ seat, card })), winner: 0, points: 0 })),
      trick: [],
    };
  };

  it('proves a revoke and names the exact play', () => {
    const s = stateWith([
      ['AS', '7D', 'KS', 'QS'], // seat 1 shows out of spades with 7D
      ['8C', '9S', '7C', 'TC'], // seat 1 later plays a spade
    ]);
    expect(provenCheats(s, 0)).toEqual([{ target: 1, trick: 0, card: '7D', kind: 'revoke' }]);
    expect(provenCheats(s, 1)).toEqual([]);
  });

  it('proves a Hokum failure to trump only when the led suit is fully accounted for', () => {
    const tricks: Card[][] = [
      ['AS', '7D', 'KS', 'QS'], // seat 1 discards against an opponent's plain ace
      ['8C', '9H', '7C', 'TC'], // seat 1 later plays a trump
    ];
    // Spades seen so far: A K Q. Unknown spades could still be in seat 1's hand → no proof yet.
    expect(provenCheats(stateWith(tricks, 'hokum', 'H'), 0)).toEqual([]);
    // Observer holds the remaining spades → seat 1 really was void → proof of noTrump.
    const s = stateWith(tricks, 'hokum', 'H', ['JS', 'TS', '9S', '8S', '7S']);
    expect(provenCheats(s, 0)).toEqual([{ target: 1, trick: 0, card: '7D', kind: 'noTrump' }]);
  });

  it('bot interrupt accuses with the exact claim and wins it', () => {
    for (let seed = 1; seed < 300; seed++) {
      let s = startGame(seed);
      let cheater = -1;
      for (let step = 0; step < 32 && s.phase === 'playing'; step++) {
        const seat = s.turn;
        const legal = strictPlays(s, seat);
        const led = s.trick[0] ? suitOf(s.trick[0].card) : null;
        const revoke = cheater < 0 && led ? s.hands[seat].find((c) => !legal.includes(c)) : undefined;
        if (revoke) {
          cheater = seat;
          s = E.apply(s, seat, { type: 'play', card: revoke });
        } else s = E.apply(s, seat, balootBot(s, seat));
        if (cheater >= 0) {
          const catcher = (cheater + 1) % 4;
          const a = balootBotInterrupt(s, catcher);
          if (a) {
            expect(a).toMatchObject({ type: 'accuse', target: cheater, kind: 'revoke' });
            expect(E.apply(s, catcher, a).lastRound!.cheat!.caught).toBe(true);
            return;
          }
        }
      }
    }
    throw new Error('no provable revoke found');
  });
});
