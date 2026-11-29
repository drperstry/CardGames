import { rankOf, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { cardPoints, decideWinner, heartsEngine, MOON_POINTS, type MoonScoring, legalCards, pointsPerSeat, QUEEN, winningIndex, type HeartsAction, type HeartsState } from './engine';

const strength = (c: Card) => RANKS.indexOf(rankOf(c));
const byHigh = (a: Card, b: Card) => strength(b) - strength(a);
const highest = (xs: Card[]) => xs.slice().sort(byHigh)[0];
const lowest = (xs: Card[]) => xs.slice().sort(byHigh)[xs.length - 1];
const Q = RANKS.indexOf('Q');

/**
 * Pick three cards to pass: the Q♠ and its big brothers (unless we hold enough low spades
 * to protect the queen), high hearts, and cards that empty a short side suit.
 */
export function choosePass(hand: readonly Card[]): Card[] {
  const count = (s: Suit) => hand.filter((c) => suitOf(c) === s).length;
  const spades = hand.filter((c) => suitOf(c) === 'S');
  const lowSpades = spades.filter((c) => strength(c) < Q).length;
  const danger = (c: Card): number => {
    const s = suitOf(c);
    const r = strength(c);
    if (s === 'S') {
      if (r >= Q) return lowSpades >= 4 ? r - 4 : c === QUEEN ? 40 : 30 + r - Q;
      return r - 10;
    }
    let d = r;
    if (s === 'H') d += 2;
    // Short clubs/diamonds: passing them creates a void to discard into.
    if (s !== 'H' && count(s) <= 2) d += 6;
    return d;
  };
  return hand
    .slice()
    .sort((a, b) => danger(b) - danger(a) || byHigh(a, b))
    .slice(0, 3);
}

function choosePlay(s: HeartsState, seat: number): Card {
  const hand = s.hands[seat];
  const firstTrick = s.tricks.length === 0;
  const cards = legalCards(hand, { trick: s.trick, heartsBroken: s.heartsBroken, firstTrick, noPointsFirstTrick: s.config.noPointsFirstTrick });
  if (cards.length === 1) return cards[0];
  const played = new Set(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  s.trick.forEach((p) => played.add(p.card));
  const queenOut = !played.has(QUEEN) && !hand.includes(QUEEN);
  const taken = pointsPerSeat(s.tricks);
  const totalTaken = taken.reduce((a, b) => a + b, 0);
  // Someone else has every point so far and plenty of them: they may be shooting the moon.
  const shooter = taken.findIndex((p, i) => i !== seat && p >= 10 && p === totalTaken);
  const notQueen = (xs: Card[]) => (xs.filter((c) => c !== QUEEN).length ? xs.filter((c) => c !== QUEEN) : xs);

  // ── Leading
  if (s.trick.length === 0) {
    // Smoke out the queen with low spades when it is still out and we hold none of the big spades.
    const spades = cards.filter((c) => suitOf(c) === 'S');
    if (queenOut && spades.length && spades.every((c) => strength(c) < Q)) return highest(spades);
    // Otherwise lead the lowest card of the suit where we are least likely to win, avoiding spades above J.
    const safe = cards.filter((c) => !(suitOf(c) === 'S' && strength(c) >= Q && !played.has(QUEEN)));
    const pool = safe.length ? safe : cards;
    const bySuit = SUITS.map((st) => pool.filter((c) => suitOf(c) === st)).filter((xs) => xs.length);
    // Prefer short suits (to void them) with a low card.
    bySuit.sort((a, b) => strength(lowest(a)) - strength(lowest(b)) || a.length - b.length);
    return lowest(bySuit[0]);
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick)];
  const last = s.trick.length === 3;
  const trickPoints = s.trick.reduce((a, p) => a + cardPoints(p.card), 0);
  const following = suitOf(cards[0]) === led;

  if (following) {
    const losers = cards.filter((c) => strength(c) < strength(w.card));
    const winners = cards.filter((c) => strength(c) > strength(w.card));
    // Stop a moon shot: take a trick with points away from the shooter if we can.
    if (shooter >= 0 && w.seat === shooter && trickPoints > 0 && winners.length) return lowest(notQueen(winners));
    // First trick can't carry points (with the house rule), so unload the highest club.
    if (firstTrick && s.config.noPointsFirstTrick) return highest(notQueen(cards));
    if (led === 'S' && hand.includes(QUEEN) && strength(w.card) > Q) return QUEEN; // K/A♠ is winning: drop the queen on it
    if (losers.length) return highest(losers);
    // We are going to win (or may win): if last with no points, win high and keep low cards.
    if (last && trickPoints === 0) return highest(notQueen(cards));
    // Can't duck: we'll probably win this one anyway, so get rid of a high card (never the Q♠).
    return highest(notQueen(cards));
  }

  // ── Discarding (void in the led suit)
  if (shooter >= 0 && w.seat !== shooter) {
    // Give points to anyone but the shooter.
    const pens = cards.filter((c) => cardPoints(c) > 0);
    if (pens.length) return hand.includes(QUEEN) && cards.includes(QUEEN) ? QUEEN : highest(pens);
  }
  if (shooter >= 0 && w.seat === shooter) {
    const clean = cards.filter((c) => cardPoints(c) === 0);
    if (clean.length) return highest(clean);
  }
  if (cards.includes(QUEEN)) return QUEEN;
  const bigSpades = cards.filter((c) => suitOf(c) === 'S' && strength(c) > Q);
  if (bigSpades.length && !played.has(QUEEN)) return highest(bigSpades);
  const hearts = cards.filter((c) => suitOf(c) === 'H');
  if (hearts.length) return highest(hearts);
  // Shed the highest card from the shortest side suit.
  const bySuit = SUITS.map((st) => cards.filter((c) => suitOf(c) === st)).filter((xs) => xs.length);
  bySuit.sort((a, b) => a.length - b.length || strength(highest(b)) - strength(highest(a)));
  return highest(bySuit[0]);
}

/**
 * Moon shooter's choice: take the option that wins the game outright, avoid one that ends it
 * with someone else winning, otherwise the one that leaves us furthest ahead of the best opponent.
 */
export function chooseMoon(scores: readonly number[], seat: number, target: number): MoonScoring {
  const options: MoonScoring[] = ['addOthers', 'subtractSelf'];
  const after = (o: MoonScoring) => scores.map((v, i) => v + (o === 'addOthers' ? (i === seat ? 0 : MOON_POINTS) : i === seat ? -MOON_POINTS : 0));
  const rate = (o: MoonScoring) => {
    const sc = after(o);
    const w = decideWinner(sc, target);
    if (w === seat) return 10000;
    if (w !== null || sc.some((v) => v >= target)) return -10000 + lead(sc);
    return lead(sc);
  };
  const lead = (sc: number[]) => Math.min(...sc.filter((_, i) => i !== seat)) - sc[seat];
  return rate('addOthers') >= rate('subtractSelf') ? options[0] : options[1];
}

export function heartsBot(s: HeartsState, seat: number): HeartsAction {
  switch (s.phase) {
    case 'passing':
      return { type: 'pass', cards: choosePass(s.hands[seat]) };
    case 'playing':
      return { type: 'play', card: choosePlay(s, seat) };
    case 'moonChoice':
      return { type: 'moon', choice: chooseMoon(s.scores, seat, s.config.targetScore) };
    default: {
      const legal = heartsEngine.legalActions(s, seat);
      if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
      return legal[0];
    }
  }
}

export function heartsBotDelay(s: HeartsState): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'moonChoice') return 1500;
  if (s.phase === 'passing') return 900;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
