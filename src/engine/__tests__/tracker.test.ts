import { RANKS, type Card } from '../cards';
import { goodLeadForPartnerRuff, isBoss, mayHold, mayRuff, opponentsMayHaveTrumps, secureAgainstLater, stillToPlay, trickMemory, type TrickPlay } from '../tracker';

const P = (seat: number, card: string): TrickPlay => ({ seat, card: card as Card });
const C = (xs: string[]) => xs as Card[];

describe('trick-game card memory', () => {
  it('outstanding = deck minus played minus my hand', () => {
    const hand = C(['AS', 'KH', '2C']);
    const m = trickMemory(hand, [[P(1, '3D'), P(2, '4D'), P(3, '5D'), P(0, '6D')]], [P(1, '7D')], 0, 'S');
    expect(m.outstanding).toHaveLength(52 - 5 - 3);
    expect(m.outstanding).not.toContain('AS');
    expect(m.outstanding).not.toContain('7D');
    expect(m.played.has('7D')).toBe(true);
  });

  it('records a void when a player does not follow suit', () => {
    const m = trickMemory(C(['2C']), [[P(1, '3D'), P(2, '4H'), P(3, '5D'), P(0, '6D')]], [], 0, 'S');
    expect(m.voids[2].has('D')).toBe(true);
    expect(m.voids[3].has('D')).toBe(false);
    expect(mayHold(m, 2, 'D')).toBe(false);
    expect(mayHold(m, 3, 'D')).toBe(true);
    expect(mayRuff(m, 2, 'D')).toBe(true); // void in ♦, spades still out
    expect(mayRuff(m, 2, 'S')).toBe(false); // a trump lead can't be ruffed
  });

  it('a suit with nothing left outside my hand counts as a void for everyone else', () => {
    const allButMine = RANKS.filter((r) => r !== 'A').map((r) => `${r}H`);
    const tricks = [0, 1, 2].map((i) => allButMine.slice(i * 4, i * 4 + 4).map((c, j) => P(j, c)));
    const m = trickMemory(C(['AH', '2C']), tricks, [], 0, 'S');
    for (const p of [1, 2, 3]) expect(m.voids[p].has('H')).toBe(true);
    expect(isBoss(m, 'AH')).toBe(true);
    // The opponents may still ruff my last heart.
    expect(secureAgainstLater(m, 'AH', [])).toBe(false);
  });

  it('isBoss and secureAgainstLater account for higher cards and ruffs from later opponents', () => {
    // Seat 0 holds K♦; the A♦ is out.
    const m = trickMemory(C(['KD', '3S']), [], [], 0, 'S');
    expect(isBoss(m, 'KD')).toBe(false);
    expect(secureAgainstLater(m, 'KD', [])).toBe(false);
    // Once the A♦ is played, K♦ is boss and safe while nobody is known void.
    const m2 = trickMemory(C(['KD', '3S']), [[P(1, 'AD'), P(2, '2D'), P(3, '4D'), P(0, '5D')]], [], 0, 'S');
    expect(isBoss(m2, 'KD')).toBe(true);
    expect(secureAgainstLater(m2, 'KD', [])).toBe(true);
    // Seat 1 (opponent) still to play and void in ♦ → may ruff → not secure.
    const m3 = trickMemory(C(['KD', '3S']), [[P(2, 'AD'), P(1, '2C'), P(3, '4D'), P(0, '5D')]], [], 0, 'S');
    expect(secureAgainstLater(m3, 'KD', [])).toBe(false);
    // …but if seat 1 already played to this trick, it can't.
    expect(secureAgainstLater(m3, 'KD', [P(3, '6D'), P(1, '7C')])).toBe(true);
    // A partner's void doesn't matter.
    const m4 = trickMemory(C(['KD', '3S']), [[P(1, 'AD'), P(2, '2C'), P(3, '4D'), P(0, '5D')]], [], 0, 'S');
    expect(secureAgainstLater(m4, 'KD', [])).toBe(true);
    expect(goodLeadForPartnerRuff(m4, 'D')).toBe(true);
    expect(goodLeadForPartnerRuff(m3, 'D')).toBe(false);
  });

  it('a discard never wins and a trump is beaten only by a higher trump from a void opponent', () => {
    const m = trickMemory(C(['5S', '2C']), [[P(1, 'AD'), P(2, '2D'), P(3, '4H'), P(0, '5D')]], [], 0, 'S');
    // Ruffing a diamond trick: seat 3 (opponent) is void in ♦ and may overruff.
    expect(secureAgainstLater(m, '5S', [P(2, '9D')])).toBe(false);
    // Seat 1 (opponent) follows diamonds: can't overruff.
    expect(secureAgainstLater(m, '5S', [P(3, '9D')])).toBe(true);
    expect(secureAgainstLater(m, '2C', [P(3, '9D')])).toBe(false);
    expect(stillToPlay(m, [P(3, '9D')])).toEqual([1, 2]);
  });

  it('knows when the opponents are out of trumps', () => {
    const spades = RANKS.map((r) => `${r}S`);
    // Seats 1 and 3 discard on every spade lead; partner (2) and I follow.
    const tricks = [0, 1, 2, 3, 4, 5].map((i) => [P(0, spades[2 * i]), P(1, `${RANKS[i]}H`), P(2, spades[2 * i + 1]), P(3, `${RANKS[i]}D`)]);
    const m = trickMemory(C(['AS', '2C']), tricks, [], 0, 'S');
    expect(opponentsMayHaveTrumps(m)).toBe(false);
    expect(opponentsMayHaveTrumps(trickMemory(C(['AS']), [], [], 0, 'S'))).toBe(true);
    expect(opponentsMayHaveTrumps(trickMemory(C(['AS']), [], [], 0, null))).toBe(false);
  });
});
