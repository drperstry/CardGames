import { fourHundredBot, type BotLevel } from '../bot';
import { fourHundredEngine as E } from '../engine';

/** One deal (after any throw-ins) with `levels[team]` bots; returns team 0's points minus team 1's. */
function playDeal(seed: number, levels: [BotLevel, BotLevel]): number {
  let s = E.init({ firstDealer: seed % 4 }, seed);
  while (s.phase === 'bidding' || s.phase === 'playing') {
    const seat = E.pendingSeats(s)[0];
    s = E.apply(s, seat, fourHundredBot(s, seat, levels[seat % 2]));
  }
  const a = s.lastRound!.awarded;
  return a[0] + a[2] - a[1] - a[3];
}

describe('400 bot levels', () => {
  it('the card-counting bot beats the basic bot on identical deals', () => {
    let edge = 0;
    const N = 1000;
    for (let seed = 7001; seed <= 7000 + N; seed++) {
      // Same deal twice with the teams swapped, so the cards cancel out.
      edge += playDeal(seed, ['normal', 'easy']) - playDeal(seed, ['easy', 'normal']);
    }
    expect(edge).toBeGreaterThan(0);
  });
});
