import type { Card } from '../../../engine/cards';
import { balootSwallowed, bestProjects, resolveProjects, type Project } from '../projects';

const kinds = (ps: Project[]) => ps.map((p) => p.kind);

describe('project detection', () => {
  it('finds sira, fifty, hundred sequences (A K Q J 10 9 8 7 order)', () => {
    expect(kinds(bestProjects(['AS', 'KS', 'QS', '7H', '9D', 'TC', '8C', 'JH'], 'sun'))).toEqual(['sira']);
    expect(kinds(bestProjects(['KS', 'QS', 'JS', 'TS', '7H', '9D', 'TC', '8C'], 'sun'))).toEqual(['fifty']);
    expect(kinds(bestProjects(['TS', '9S', '8S', '7S', 'JS', '9D', 'TC', '8C'], 'hokum'))).toEqual(['hundred']);
  });
  it('A-10-K is not a sequence', () => {
    expect(bestProjects(['AS', 'TS', 'KS', '7H', '9D', 'JC', '8C', 'QH'], 'sun')).toEqual([]);
  });
  it('four aces: 400 in Sun, 100 in Hokum; four 9s worthless', () => {
    const aces: Card[] = ['AS', 'AH', 'AD', 'AC', '7S', '9D', 'JC', '8H'];
    expect(kinds(bestProjects(aces, 'sun'))).toEqual(['fourHundred']);
    expect(kinds(bestProjects(aces, 'hokum'))).toEqual(['hundred']);
    expect(bestProjects(['9S', '9H', '9D', '9C', '7S', 'JD', 'AC', 'QH'], 'sun')).toEqual([]);
  });
  it('picks two disjoint projects maximizing value', () => {
    // Four kings + Q J 10 of spades → hundred (kings) + sira (Q J 10)
    const hand: Card[] = ['KS', 'KH', 'KD', 'KC', 'QS', 'JS', 'TS', '7H'];
    expect(kinds(bestProjects(hand, 'sun'))).toEqual(['hundred', 'sira']);
  });
  it('splits a run of six into hundred? no: 6-run is one hundred (better than two siras in value)', () => {
    const hand: Card[] = ['AS', 'KS', 'QS', 'JS', 'TS', '9S', '7H', '8D'];
    expect(kinds(bestProjects(hand, 'sun'))).toEqual(['hundred']);
  });
});

describe('project comparison', () => {
  const seq = (top: Project['top'], len: number): Project => ({
    kind: len >= 5 ? 'hundred' : len === 4 ? 'fifty' : 'sira',
    shape: 'seq',
    cards: [],
    top,
  });
  it('higher kind wins; set beats sequence at 100; higher top card; earlier seat', () => {
    expect(resolveProjects([{ seat: 0, projects: [seq('A', 3)] }, { seat: 1, projects: [seq('9', 4)] }], 'sun', 3)).toBe(1);
    const set: Project = { kind: 'hundred', shape: 'set', cards: [], top: 'T' };
    expect(resolveProjects([{ seat: 0, projects: [seq('A', 5)] }, { seat: 1, projects: [set] }], 'sun', 3)).toBe(1);
    expect(resolveProjects([{ seat: 0, projects: [seq('Q', 3)] }, { seat: 1, projects: [seq('K', 3)] }], 'sun', 3)).toBe(1);
    // Identical: earliest from dealer's right wins. Dealer 0 → seat 1 is P1.
    expect(resolveProjects([{ seat: 2, projects: [seq('K', 3)] }, { seat: 1, projects: [seq('K', 3)] }], 'sun', 0)).toBe(1);
  });
  it('no declarations → null', () => {
    expect(resolveProjects([], 'hokum', 0)).toBeNull();
  });
});

describe('Baloot swallowing', () => {
  const p = (shape: 'seq' | 'set', kind: Project['kind'], cards: Card[]): Project => ({ shape, kind, cards, top: 'A' });
  it('a hundred run containing K and Q of trump swallows Baloot', () => {
    expect(balootSwallowed([p('seq', 'hundred', ['AH', 'KH', 'QH', 'JH', 'TH'])], 'H')).toBe(true);
  });
  it('a hundred run with only the Q does not', () => {
    expect(balootSwallowed([p('seq', 'hundred', ['QH', 'JH', 'TH', '9H', '8H'])], 'H')).toBe(false);
  });
  it('four kings swallows; sira/fifty do not', () => {
    expect(balootSwallowed([p('set', 'hundred', ['KS', 'KH', 'KD', 'KC'])], 'H')).toBe(true);
    expect(balootSwallowed([p('seq', 'fifty', ['AH', 'KH', 'QH', 'JH'])], 'H')).toBe(false);
  });
});
