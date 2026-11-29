import { tarneebBot, type BotLevel } from '../bot';
import { tarneebEngine as E } from '../engine';

/** One deal with `levels[team]` bots; returns the net points (team 0 − team 1). */
function playDeal(seed: number, levels: [BotLevel, BotLevel]): number {
  let s = E.init({ firstDealer: seed % 4 }, seed);
  while (s.phase === 'bidding' || s.phase === 'trump' || s.phase === 'playing') {
    const seat = E.pendingSeats(s)[0];
    s = E.apply(s, seat, tarneebBot(s, seat, levels[seat % 2]));
  }
  const [a, b] = s.lastRound!.awarded;
  return a - b;
}

describe('Tarneeb bot levels', () => {
  it('the card-counting bot beats the basic bot on identical deals', () => {
    let edge = 0;
    const N = 1000;
    for (let seed = 5001; seed <= 5000 + N; seed++) {
      // Same deal twice with the teams swapped, so the cards cancel out.
      edge += playDeal(seed, ['normal', 'easy']) - playDeal(seed, ['easy', 'normal']);
    }
    expect(edge).toBeGreaterThan(0);
  });
});
