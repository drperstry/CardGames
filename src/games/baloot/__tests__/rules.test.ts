import type { Card } from '../../../engine/cards';
import { legalPlays, winningIndex, type PlayContext } from '../rules';

const ctx = (o: Partial<PlayContext>): PlayContext => ({
  hand: [],
  plays: [],
  seat: 0,
  mode: 'hokum',
  trump: 'H',
  locked: false,
  played: [],
  ...o,
});
const sorted = (cs: Card[]) => cs.slice().sort();

describe('trick winner', () => {
  it('highest of led suit wins in Sun; off-suit never wins', () => {
    const plays = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: 'AH' as Card },
      { seat: 2, card: 'TS' as Card },
      { seat: 3, card: '7S' as Card },
    ];
    expect(winningIndex(plays, 'sun', null)).toBe(2);
  });
  it('trump order J 9 A 10 in Hokum and any trump beats plain', () => {
    const plays = [
      { seat: 0, card: 'AS' as Card },
      { seat: 1, card: '7H' as Card },
      { seat: 2, card: 'AH' as Card },
      { seat: 3, card: '9H' as Card },
    ];
    expect(winningIndex(plays, 'hokum', 'H')).toBe(3);
  });
});

describe('legal plays', () => {
  it('Sun: must follow suit, else anything', () => {
    expect(sorted(legalPlays(ctx({ mode: 'sun', trump: null, hand: ['7S', 'AH', 'KS'], plays: [{ seat: 3, card: 'TS' }] })))).toEqual(['7S', 'KS']);
    expect(sorted(legalPlays(ctx({ mode: 'sun', trump: null, hand: ['7D', 'AH'], plays: [{ seat: 3, card: 'TS' }] })))).toEqual(['7D', 'AH']);
  });

  it('Hokum: following a plain suit need not beat', () => {
    expect(sorted(legalPlays(ctx({ seat: 1, hand: ['7S', 'AS', '9H'], plays: [{ seat: 0, card: 'KS' }] })))).toEqual(['7S', 'AS']);
  });

  it('Hokum: void and opponent winning → must trump', () => {
    expect(legalPlays(ctx({ seat: 1, hand: ['7D', '8H'], plays: [{ seat: 0, card: 'KS' }] }))).toEqual(['8H']);
  });

  it('Hokum: must over-trump an opponent trump when able', () => {
    const plays = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: 'AH' as Card },
    ];
    // seat 2 is partner of 0; opponent (1) is winning with AH.
    expect(sorted(legalPlays(ctx({ seat: 2, hand: ['7H', '9H', '7D'], plays })))).toEqual(['9H']);
  });

  it('Hokum: unable to over-trump → any card (under-trump not forced)', () => {
    const plays = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: 'JH' as Card },
    ];
    expect(sorted(legalPlays(ctx({ seat: 2, hand: ['7H', '7D'], plays })))).toEqual(['7D', '7H']);
  });

  it('Hokum: trump led by opponent → must beat if able', () => {
    expect(sorted(legalPlays(ctx({ seat: 1, hand: ['7H', 'JH', 'AS'], plays: [{ seat: 0, card: 'AH' }] })))).toEqual(['JH']);
  });

  it('Hokum: trump led, partner winning → any trump', () => {
    const plays = [
      { seat: 0, card: 'JH' as Card },
      { seat: 1, card: '7H' as Card },
    ];
    expect(sorted(legalPlays(ctx({ seat: 2, hand: ['8H', '9H', 'AS'], plays })))).toEqual(['8H', '9H']);
  });

  it('Hokum: fourth hand, partner winning, void → free', () => {
    const plays = [
      { seat: 0, card: '7S' as Card },
      { seat: 1, card: 'AS' as Card },
      { seat: 2, card: '8S' as Card },
    ];
    expect(sorted(legalPlays(ctx({ seat: 3, hand: ['8H', 'KD'], plays })))).toEqual(['8H', 'KD']);
  });

  it('Hokum: third hand must trump when partner leads a non-boss card', () => {
    const plays = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: '7S' as Card },
    ];
    expect(legalPlays(ctx({ seat: 2, hand: ['8H', 'KD'], plays }))).toEqual(['8H']);
  });

  it('Hokum: third hand is free when partner led the Ace (or Ekka)', () => {
    const plays = [
      { seat: 0, card: 'AS' as Card },
      { seat: 1, card: '7S' as Card },
    ];
    expect(sorted(legalPlays(ctx({ seat: 2, hand: ['8H', 'KD'], plays })))).toEqual(['8H', 'KD']);
    // Ekka: AS and TS already gone, KS is boss.
    const ekka = [
      { seat: 0, card: 'KS' as Card },
      { seat: 1, card: '7S' as Card },
    ];
    expect(sorted(legalPlays(ctx({ seat: 2, hand: ['8H', 'KD'], plays: ekka, played: ['AS', 'TS'] })))).toEqual(['8H', 'KD']);
  });

  it('Locked double: cannot lead trump unless only trumps', () => {
    expect(legalPlays(ctx({ locked: true, hand: ['JH', '7S'] }))).toEqual(['7S']);
    expect(sorted(legalPlays(ctx({ locked: true, hand: ['JH', '7H'] })))).toEqual(['7H', 'JH']);
  });
});
