import { suitOf, type Card } from '../../../engine/cards';
import { IllegalActionError } from '../../../engine/types';
import { balootBot, balootBotInterrupt, provenCheaters } from '../bot';
import { balootEngine as E, strictPlays, type BalootAction, type BalootConfig, type BalootState } from '../engine';
import { team } from '../rules';

const pass: BalootAction = { type: 'bid', call: 'pass' };

/** Seat 0 buys Sun immediately; Sun at 0:0 cannot be doubled so play starts. */
function sunGame(seed: number, cfg: Partial<BalootConfig> = {}): BalootState {
  let s = E.init({ firstDealer: 3, ...cfg }, seed);
  s = E.apply(s, 0, { type: 'bid', call: 'sun' });
  expect(s.phase).toBe('playing');
  return s;
}

/** Find a seed/state where the seat to act holds a card it may not legally play. */
function findCheatChance(cfg: Partial<BalootConfig> = {}) {
  for (let seed = 1; seed < 500; seed++) {
    let s = sunGame(seed, cfg);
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

describe('real-table mode (cheating allowed)', () => {
  it('without the house rule, illegal cards are rejected', () => {
    const { s, seat, illegal } = findCheatChance({ allowCheating: false });
    expect(() => E.apply(s, seat, { type: 'play', card: illegal })).toThrow(IllegalActionError);
    expect(E.legalActions(s, (seat + 1) % 4).some((a) => a.type === 'accuse')).toBe(false);
  });

  it('an illegal card can be played and is recorded secretly', () => {
    const { s, seat, illegal } = findCheatChance();
    const next = E.apply(s, seat, { type: 'play', card: illegal });
    expect(next.violations).toEqual([{ seat, trick: s.tricks.length, card: illegal }]);
    for (let v = 0; v < 4; v++) expect(JSON.stringify(E.view(next, v))).not.toContain('violations');
    // The UI is told which cards are by-the-rules so it can warn the player.
    expect(E.view(s, seat).rulePlays).not.toContain(illegal);
  });

  it('opponents can catch the cheat mid-round: they take the whole round', () => {
    const { s, seat, illegal } = findCheatChance();
    const cheated = E.apply(s, seat, { type: 'play', card: illegal });
    const accuser = (seat + 1) % 4;
    const after = E.apply(cheated, accuser, { type: 'accuse', target: seat });
    const r = after.lastRound!;
    expect(after.phase).toBe('roundOver');
    expect(r.cheat).toMatchObject({ accuser, accused: seat, caught: true, midRound: true });
    expect(r.cheat!.evidence).toEqual([{ seat, trick: s.tricks.length, card: illegal }]);
    expect(r.winnerTeam).toBe(team(accuser));
    expect(r.awarded[team(accuser)]).toBeGreaterThanOrEqual(26);
    expect(r.awarded[team(seat)]).toBe(0);
    expect(after.scores).toEqual(r.awarded);
  });

  it('a false accusation gives the round to the accused team', () => {
    let s = sunGame(7);
    s = E.apply(s, s.turn, balootBot(s, s.turn)); // one honest card
    const target = s.tricks.length === 0 ? s.trick[0].seat : 0;
    const accuser = (target + 1) % 4;
    const after = E.apply(s, accuser, { type: 'accuse', target });
    expect(after.lastRound!.cheat).toMatchObject({ caught: false });
    expect(after.lastRound!.winnerTeam).toBe(team(target));
    expect(after.scores[team(accuser)]).toBe(0);
  });

  it('only opponents can be accused, and not before any card is played', () => {
    const s = sunGame(3);
    expect(E.legalActions(s, 1).some((a) => a.type === 'accuse')).toBe(false);
    const s2 = E.apply(s, 0, balootBot(s, 0));
    const targets = E.legalActions(s2, 1).flatMap((a) => (a.type === 'accuse' ? [a.target] : []));
    expect(targets.sort()).toEqual([0, 2]);
  });

  it('a cheat can still be caught on the round summary, overturning the score', () => {
    const { s, seat, illegal } = findCheatChance();
    let st = E.apply(s, seat, { type: 'play', card: illegal });
    while (st.phase === 'playing') st = E.apply(st, st.turn, balootBot(st, st.turn));
    expect(st.phase).toBe('roundOver');
    expect(st.lastRound!.cheat).toBeNull();
    const accuser = (seat + 1) % 4;
    const after = E.apply(st, accuser, { type: 'accuse', target: seat });
    expect(after.lastRound!.cheat).toMatchObject({ caught: true, midRound: false });
    expect(after.history).toHaveLength(st.history.length); // replaced, not appended
    expect(after.scores[team(seat)]).toBe(0);
    // Only one accusation per round.
    expect(E.legalActions(after, accuser).some((a) => a.type === 'accuse')).toBe(false);
  });

  it('match end waits for the review window, then Continue ends it', () => {
    let s = E.init({}, 11);
    while (!E.isOver(s)) {
      const [seat] = E.pendingSeats(s);
      const a = balootBot(s, seat);
      if (a.type === 'nextRound' && E.view(s, seat).matchWillEnd) {
        expect(s.phase).toBe('roundOver');
      }
      s = E.apply(s, seat, a);
    }
    expect(s.winnerTeam).not.toBeNull();
    expect(s.violations).toEqual([]); // bots never cheat
  });
});

describe('bots catching cheats from table evidence', () => {
  /** Build a Sun state from explicit tricks (hands irrelevant for evidence). */
  const stateWith = (tricks: Card[][], mode: 'sun' | 'hokum' = 'sun', trump: 'H' | null = null): BalootState => {
    const base = sunGame(1);
    return {
      ...base,
      contract: { ...base.contract!, mode, trump },
      tricks: tricks.map((cards) => ({ plays: cards.map((card, seat) => ({ seat, card })), winner: 0, points: 0 })),
      trick: [],
    };
  };

  it('proves a revoke: showed out of spades, later played a spade', () => {
    const s = stateWith([
      ['AS', '7D', 'KS', 'QS'], // seat 1 shows out of spades
      ['8C', '9S', '7C', 'TC'], // seat 1 plays a spade later
    ]);
    expect(provenCheaters(s, 0)).toEqual([1]);
    expect(provenCheaters(s, 1)).toEqual([]); // own team is never accused
  });

  it('proves a Hokum failure to trump when a trump appears later', () => {
    const s = stateWith(
      [
        ['AS', '7D', 'KS', 'QS'], // seat 1 void in spades, opponent winning with AS, discards a diamond
        ['8C', '9H', '7C', 'TC'], // seat 1 later plays a heart (trump)
      ],
      'hokum',
      'H',
    );
    expect(provenCheaters(s, 0)).toEqual([1]);
  });

  it('no accusation without proof', () => {
    const s = stateWith([['AS', '7D', 'KS', 'QS']]);
    expect(provenCheaters(s, 0)).toEqual([]);
    expect(balootBotInterrupt(s, 0)).toBeNull();
  });

  it('bot interrupt accuses a real cheater found during play', () => {
    // Play until someone can cheat, cheat with a suit they must follow, then play on until proof appears.
    for (let seed = 1; seed < 300; seed++) {
      let s = sunGame(seed);
      let cheater = -1;
      for (let step = 0; step < 32 && s.phase === 'playing'; step++) {
        const seat = s.turn;
        const legal = strictPlays(s, seat);
        const led = s.trick[0] ? suitOf(s.trick[0].card) : null;
        const revoke = cheater < 0 && led ? s.hands[seat].find((c) => !legal.includes(c) && suitOf(c) !== led) : undefined;
        if (revoke) {
          cheater = seat;
          s = E.apply(s, seat, { type: 'play', card: revoke });
        } else {
          s = E.apply(s, seat, balootBot(s, seat));
        }
        if (cheater >= 0) {
          const catcher = (cheater + 1) % 4;
          const a = balootBotInterrupt(s, catcher);
          if (a) {
            expect(a).toEqual({ type: 'accuse', target: cheater });
            const after = E.apply(s, catcher, a);
            expect(after.lastRound!.cheat!.caught).toBe(true);
            return;
          }
        }
      }
    }
    throw new Error('no provable revoke found');
  });
});
