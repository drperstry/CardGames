import { buildDeck, type Card, type Suit } from '../../../engine/cards';
import { balootBot, botSawa } from '../bot';
import { balootEngine as E, strictPlays, type BalootConfig, type BalootState } from '../engine';
import { BALOOT_RANKS, team, type Mode } from '../rules';
import { claimIsSafe, sawaHolds, type SawaPosition } from '../sawa';
import { TOTAL_GAME_POINTS, TOTAL_RAW } from '../scoring';

function pos(hands: Card[][], mode: Mode, trump: Suit | null = null, locked = false, claimer = 0): SawaPosition {
  const held = new Set(hands.flat());
  const played = buildDeck(BALOOT_RANKS).filter((c) => !held.has(c));
  return { hands, claimer, mode, trump, locked, played };
}

describe('Sawa claim check', () => {
  it('Sun: all aces hold', () => {
    expect(sawaHolds(pos([['AS', 'AH'], ['KS', '7H'], ['QS', '8H'], ['JS', '9H']], 'sun'))).toBe(true);
  });

  it('Sun: A-K holds when the only higher card (10) must fall under the ace', () => {
    const p = pos([['AS', 'KS'], ['TS', '7D'], ['8H', '9H'], ['8C', '9C']], 'sun');
    expect(claimIsSafe(p.hands[0], p.hands.slice(1).flat(), 'sun', null, false)).toBe(false);
    expect(sawaHolds(p)).toBe(true);
  });

  it('Sun: A-K fails when the defender can keep the 10 guarded', () => {
    expect(sawaHolds(pos([['AS', 'KS'], ['TS', '9S'], ['8H', '9H'], ['8C', '9C']], 'sun'))).toBe(false);
  });

  it('Hokum: draws the last trump first, then the side ace wins', () => {
    const p = pos([['JH', 'AS'], ['7H', '8C'], ['8D', '9D'], ['9C', 'TC']], 'hokum', 'H');
    expect(claimIsSafe(p.hands[0], p.hands.slice(1).flat(), 'hokum', 'H', false)).toBe(true);
    expect(sawaHolds(p)).toBe(true);
  });

  it('Hokum locked double: trumps may not be led, so the opponent ruffs the ace', () => {
    expect(sawaHolds(pos([['JH', 'AS'], ['7H', '8C'], ['8D', '9D'], ['9C', 'TC']], 'hokum', 'H', true))).toBe(false);
  });

  it('Hokum: an opponent trump beats a side-suit claim', () => {
    expect(sawaHolds(pos([['AS', 'AD'], ['7H', '8C'], ['8D', '9D'], ['9C', 'TC']], 'hokum', 'H'))).toBe(false);
  });

  it('the partner may discard a higher card to keep the claim good', () => {
    const p = pos([['KS', 'AD'], ['8C', '9C'], ['AS', '8H'], ['TC', 'JC']], 'sun');
    expect(claimIsSafe(p.hands[0], p.hands.slice(1).flat(), 'sun', null, false)).toBe(false);
    expect(sawaHolds(p)).toBe(true);
  });

  it('a claim the partner would have to overtake fails (the claimer must win each trick)', () => {
    expect(sawaHolds(pos([['KS', 'AD'], ['8C', '9C'], ['AS', '8D'], ['TC', 'JC']], 'sun'))).toBe(false);
  });

  it('handles full 7-card hands quickly', () => {
    const deck = buildDeck(BALOOT_RANKS);
    const hands = [0, 1, 2, 3].map((i) => deck.slice(i * 7, i * 7 + 7));
    const t = Date.now();
    sawaHolds(pos(hands, 'hokum', 'S'));
    sawaHolds(pos(hands, 'sun'));
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

/** Play with bots (no bot Sawa) until `pred` holds at a fresh trick with the actor on lead. */
function findLead(pred: (s: BalootState, seat: number) => boolean, cfg: Partial<BalootConfig> = {}): BalootState {
  for (let seed = 1; seed < 400; seed++) {
    let s = E.init({ allowCheating: false, ...cfg }, seed);
    for (let step = 0; step < 400 && s.phase !== 'gameOver' && s.round === 0; step++) {
      const seat = s.turn;
      if (s.phase === 'playing' && E.legalActions(s, seat).some((a) => a.type === 'sawa') && pred(s, seat)) return s;
      let a = balootBot(s, seat);
      if (a.type === 'sawa') a = { type: 'play', card: strictPlays(s, seat)[0] };
      s = E.apply(s, seat, a);
    }
  }
  throw new Error('position not found');
}

const position = (s: BalootState, claimer: number): SawaPosition => ({
  hands: s.hands,
  claimer,
  mode: s.contract!.mode,
  trump: s.contract!.trump,
  locked: s.contract!.locked,
  played: s.tricks.flatMap((t) => t.plays.map((p) => p.card)),
});

describe('Sawa in the engine', () => {
  it('is offered only on lead, after the first trick, with 2+ cards', () => {
    let s = E.init({ allowDoubling: false }, 7);
    s = E.apply(s, 0, { type: 'bid', call: 'sun' });
    expect(s.phase).toBe('playing');
    expect(E.legalActions(s, s.turn).some((a) => a.type === 'sawa')).toBe(false); // trick 1
    const s2 = findLead(() => true);
    expect(s2.trick).toHaveLength(0);
    expect(s2.tricks.length).toBeGreaterThanOrEqual(1);
    for (let seat = 0; seat < 4; seat++) {
      expect(E.legalActions(s2, seat).some((a) => a.type === 'sawa')).toBe(seat === s2.turn);
    }
  });

  it('a good claim plays out the remaining tricks for the claimer and scores normally', () => {
    const s = findLead((st, seat) => sawaHolds(position(st, seat)));
    const seat = s.turn;
    const left = s.hands[seat].length;
    const r = E.apply(s, seat, { type: 'sawa' });
    expect(['roundOver', 'gameOver']).toContain(r.phase);
    expect(r.tricks).toHaveLength(8);
    expect(r.tricks.slice(8 - left).every((t) => t.winner === seat)).toBe(true);
    const sum = r.lastRound!;
    expect(sum.sawa).toMatchObject({ seat, valid: true, hand: s.hands[seat] });
    expect(sum.raw[0] + sum.raw[1]).toBe(TOTAL_RAW[sum.contract.mode]);
    expect(r.violations).toEqual([]);
  });

  it('a wrong claim gives the whole round to the opponents', () => {
    const s = findLead((st, seat) => !sawaHolds(position(st, seat)));
    const seat = s.turn;
    const r = E.apply(s, seat, { type: 'sawa' });
    const sum = r.lastRound!;
    const opp = 1 - team(seat);
    expect(sum.sawa).toMatchObject({ seat, valid: false });
    expect(sum.winnerTeam).toBe(opp);
    expect(sum.awarded[team(seat)]).toBe(0);
    expect(sum.awarded[opp]).toBeGreaterThanOrEqual(TOTAL_GAME_POINTS[sum.contract.mode] * sum.contract.multiplier);
    expect(r.scores).toEqual(sum.scoresAfter);
  });

  it('no accusation can overturn a failed claim in real-table mode', () => {
    const s = findLead((st, seat) => !sawaHolds(position(st, seat)), { allowCheating: true });
    const r = E.apply(s, s.turn, { type: 'sawa' });
    expect(r.phase).toBe('roundOver');
    for (let seat = 0; seat < 4; seat++) expect(E.legalActions(r, seat).some((a) => a.type === 'accuse')).toBe(false);
  });

  it('bots claim only certain Sawas and never lose one', () => {
    let claims = 0;
    for (let seed = 1; seed <= 15; seed++) {
      let s = E.init({}, seed);
      for (let step = 0; step < 6000 && !E.isOver(s); step++) {
        const [seat] = E.pendingSeats(s);
        const a = balootBot(s, seat);
        if (a.type === 'sawa') {
          expect(botSawa(s, seat)).toBe(true);
          expect(sawaHolds(position(s, seat))).toBe(true);
          claims++;
        }
        s = E.apply(s, seat, a);
        if (a.type === 'sawa') expect(s.lastRound!.sawa!.valid).toBe(true);
      }
    }
    expect(claims).toBeGreaterThan(0);
  });
});
