import { scoreRound, toGamePoints, type RoundInput } from '../scoring';

const base = (o: Partial<RoundInput>): RoundInput => ({
  mode: 'hokum',
  declarerTeam: 0,
  multiplier: 1,
  countingTeam: 1,
  raw: [81, 81],
  tricksWon: [4, 4],
  projects: [0, 0],
  baloot: [0, 0],
  ...o,
});

describe('toGamePoints', () => {
  it('Hokum: 5 rounds down', () => {
    expect([55, 56, 65, 66, 81, 82, 162].map((n) => toGamePoints(n, 'hokum'))).toEqual([5, 6, 6, 7, 8, 8, 16]);
  });
  it('Sun: nearest ten ×2, units 5 not rounded', () => {
    expect([56, 64, 65, 66, 74, 39, 130].map((n) => toGamePoints(n, 'sun'))).toEqual([12, 12, 13, 14, 14, 8, 26]);
  });
});

describe('scoreRound (pagat examples)', () => {
  it('Hokum 81:81 → declarer wins, 8 each', () => {
    const r = scoreRound(base({ raw: [81, 81] }));
    expect(r.winnerTeam).toBe(0);
    expect(r.awarded).toEqual([8, 8]);
  });
  it('Hokum opponents 82 → opponents take 16', () => {
    const r = scoreRound(base({ raw: [80, 82] }));
    expect(r.winnerTeam).toBe(1);
    expect(r.declarerFailed).toBe(true);
    expect(r.awarded).toEqual([0, 16]);
  });
  it('Hokum opponents 80 → declarer wins 8:8', () => {
    const r = scoreRound(base({ raw: [82, 80] }));
    expect(r.winnerTeam).toBe(0);
    expect(r.awarded).toEqual([8, 8]);
  });
  it('Sun 91:39 with a fifty for the 39 side → tie broken for declarer', () => {
    const r = scoreRound(base({ mode: 'sun', raw: [91, 39], projects: [0, 10] }));
    expect(r.winnerTeam).toBe(0);
    expect(r.awarded).toEqual([18, 18]);
  });
  it('Sun 89:41 with a fifty for the 41 side → opponents take 26 + 10', () => {
    const r = scoreRound(base({ mode: 'sun', raw: [89, 41], projects: [0, 10] }));
    expect(r.winnerTeam).toBe(1);
    expect(r.awarded).toEqual([0, 36]);
  });
  it('Khasara takes Baloot and the declarer projects too', () => {
    // 40 raw → 4 + 5 + 2 = 11 vs opponents' 12 → declarer fails.
    const r = scoreRound(base({ raw: [40, 122], projects: [5, 0], baloot: [2, 0] }));
    expect(r.winnerTeam).toBe(1);
    expect(r.awarded).toEqual([0, 16 + 5 + 2]);
  });
  it('Doubled Hokum: winner takes 32 + projects×2 + Baloot', () => {
    const r = scoreRound(base({ multiplier: 2, countingTeam: 0, raw: [100, 62], projects: [2, 0], baloot: [0, 2] }));
    expect(r.winnerTeam).toBe(0);
    expect(r.awarded).toEqual([32 + 4 + 2, 0]);
  });
  it('Kaboot: 25 Hokum / 44 Sun, multiplied when doubled', () => {
    expect(scoreRound(base({ raw: [162, 0], tricksWon: [8, 0] })).awarded).toEqual([25, 0]);
    expect(scoreRound(base({ mode: 'sun', raw: [130, 0], tricksWon: [8, 0], projects: [4, 0] })).awarded).toEqual([48, 0]);
    expect(scoreRound(base({ multiplier: 2, raw: [0, 162], tricksWon: [0, 8], projects: [0, 5] })).awarded).toEqual([0, 60]);
  });
});
