import { buildDeck, rankOf, removeCard, RANKS, suitOf, type Card } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Hearts — four players, no partners, no trumps; avoid hearts (1 each) and the Q♠ (13).
 * Rules: docs/rules/hearts.md (pagat "Hearts", Bicycle "Hearts").
 * Seats 0–3 sit in the app's usual order (seat + 1 is on your right). Hearts is played
 * CLOCKWISE, so the next player is the one on the left: seat + 3.
 */

export interface HeartsConfig {
  /** The game ends when someone reaches this score: 100 (standard) or 50 (short). */
  targetScore: number;
  /** No hearts or Q♠ on the first trick unless the player has nothing else (Bicycle; pagat lists it as a variation). */
  noPointsFirstTrick: boolean;
  /** Playing the Q♠ also breaks hearts (Bicycle; pagat lists it as a variation). */
  queenBreaksHearts: boolean;
  /**
   * Shooting the moon: everyone else +26 (Bicycle), the shooter −26, or the shooter chooses
   * at the end of the hand (pagat's standard rule).
   */
  moon: MoonRule;
  firstDealer?: number;
}

export const DEFAULT_HEARTS_CONFIG: HeartsConfig = {
  targetScore: 100,
  noPointsFirstTrick: true,
  queenBreaksHearts: false,
  moon: 'addOthers',
};

export const QUEEN: Card = 'QS';
export const TWO_CLUBS: Card = '2C';
export const MOON_POINTS = 26;
export const PASS_COUNT = 3;

/** Passing cycle (pagat): left, right, across, keep. */
export type PassDir = 'left' | 'right' | 'across' | 'none';
export const PASS_CYCLE: PassDir[] = ['left', 'right', 'across', 'none'];
export const passDirFor = (round: number): PassDir => PASS_CYCLE[round % 4];

export type MoonScoring = 'addOthers' | 'subtractSelf';
export type MoonRule = MoonScoring | 'choice';

export type HeartsAction =
  | { type: 'pass'; cards: Card[] }
  | { type: 'play'; card: Card }
  /** The moon shooter picks how to score it (moon rule 'choice'). */
  | { type: 'moon'; choice: MoonScoring }
  | { type: 'nextRound' };

export interface Play {
  seat: number;
  card: Card;
}

export interface HeartsRoundSummary {
  round: number;
  passDir: PassDir;
  /** Penalty points taken in tricks this hand, per seat. */
  taken: number[];
  /** Seat that took all 26 points, if any. */
  moon: number | null;
  /** How the moon shot was scored. */
  moonScoring?: MoonScoring;
  /** What was added to each seat's score. */
  deltas: number[];
  scoresAfter: number[];
}

export type HeartsPhase = 'passing' | 'playing' | 'moonChoice' | 'roundOver' | 'gameOver';

export interface HeartsState {
  config: HeartsConfig;
  seed: Seed;
  round: number;
  dealer: number;
  phase: HeartsPhase;
  hands: Card[][];
  /** Cards each seat has chosen to pass (hidden from the others until the exchange). */
  passes: (Card[] | null)[];
  /** Cards each seat received in this hand's exchange. */
  received: Card[][];
  turn: number;
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  heartsBroken: boolean;
  scores: number[];
  history: HeartsRoundSummary[];
  lastRound: HeartsRoundSummary | null;
  winner: number | null;
}

/** Clockwise: the player on the left. */
export const nextSeat = (seat: number) => (seat + 3) % 4;
/** Who a seat passes to in a given direction. */
export function passTarget(seat: number, dir: PassDir): number {
  switch (dir) {
    case 'left':
      return (seat + 3) % 4;
    case 'right':
      return (seat + 1) % 4;
    case 'across':
      return (seat + 2) % 4;
    case 'none':
      return seat;
  }
}

const strength = (c: Card) => RANKS.indexOf(rankOf(c)); // 2 low … A high
export const isPenalty = (c: Card) => suitOf(c) === 'H' || c === QUEEN;
export const cardPoints = (c: Card) => (c === QUEEN ? 13 : suitOf(c) === 'H' ? 1 : 0);

// ───────────────────────── Rules helpers ─────────────────────────

/** Highest card of the led suit wins (no trumps). */
export function winningIndex(plays: readonly Play[]): number {
  const led = suitOf(plays[0].card);
  let best = 0;
  for (let i = 1; i < plays.length; i++) {
    if (suitOf(plays[i].card) === led && strength(plays[i].card) > strength(plays[best].card)) best = i;
  }
  return best;
}

export interface PlayContext {
  trick: readonly Play[];
  heartsBroken: boolean;
  firstTrick: boolean;
  noPointsFirstTrick: boolean;
}

export function legalCards(hand: readonly Card[], ctx: PlayContext): Card[] {
  if (ctx.trick.length === 0) {
    // The 2♣ opens the hand.
    if (ctx.firstTrick && hand.includes(TWO_CLUBS)) return [TWO_CLUBS];
    if (ctx.heartsBroken) return hand.slice();
    const nonHearts = hand.filter((c) => suitOf(c) !== 'H');
    return nonHearts.length ? nonHearts : hand.slice();
  }
  const led = suitOf(ctx.trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) return follow;
  if (ctx.firstTrick && ctx.noPointsFirstTrick) {
    const safe = hand.filter((c) => !isPenalty(c));
    if (safe.length) return safe;
  }
  return hand.slice();
}

export function pointsPerSeat(tricks: readonly { plays: readonly Play[]; winner: number }[]): number[] {
  const n = [0, 0, 0, 0];
  for (const t of tricks) for (const p of t.plays) n[t.winner] += cardPoints(p.card);
  return n;
}

/** Turn the points taken into score changes, applying the shoot-the-moon rule. */
export function scoreHand(taken: readonly number[], moon: MoonScoring): { deltas: number[]; moon: number | null } {
  const shooter = taken.findIndex((p) => p === MOON_POINTS);
  if (shooter < 0) return { deltas: taken.slice(), moon: null };
  const deltas = taken.map((_, i) => (moon === 'addOthers' ? (i === shooter ? 0 : MOON_POINTS) : i === shooter ? -MOON_POINTS : 0));
  return { deltas, moon: shooter };
}

/** Once anyone reaches the target the lowest score wins; a tie for lowest plays another hand. */
export function decideWinner(scores: readonly number[], target: number): number | null {
  if (!scores.some((s) => s >= target)) return null;
  const low = Math.min(...scores);
  const lows = scores.flatMap((s, i) => (s === low ? [i] : []));
  return lows.length === 1 ? lows[0] : null;
}

// ───────────────────────── Setup ─────────────────────────

function startPlay(s: HeartsState): HeartsState {
  const leader = s.hands.findIndex((h) => h.includes(TWO_CLUBS));
  return { ...s, phase: 'playing', turn: leader };
}

function deal(prev: HeartsState, dealer: number): HeartsState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1)));
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  // One at a time, clockwise, starting on the dealer's left (pagat, Bicycle).
  let seat = nextSeat(dealer);
  for (const c of deck) {
    hands[seat].push(c);
    seat = nextSeat(seat);
  }
  const st: HeartsState = {
    ...prev,
    dealer,
    phase: 'passing',
    hands,
    passes: [null, null, null, null],
    received: [[], [], [], []],
    turn: nextSeat(dealer),
    trick: [],
    tricks: [],
    heartsBroken: false,
  };
  return passDirFor(prev.round) === 'none' ? startPlay(st) : st;
}

function init(config: Partial<HeartsConfig>, seed: Seed): HeartsState {
  const cfg = { ...DEFAULT_HEARTS_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 1;
  const blank: HeartsState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    dealer,
    phase: 'passing',
    hands: [[], [], [], []],
    passes: [null, null, null, null],
    received: [[], [], [], []],
    turn: nextSeat(dealer),
    trick: [],
    tricks: [],
    heartsBroken: false,
    scores: [0, 0, 0, 0],
    history: [],
    lastRound: null,
    winner: null,
  };
  return deal(blank, dealer);
}

// ───────────────────────── Actions ─────────────────────────

const ctxOf = (s: HeartsState): PlayContext => ({
  trick: s.trick,
  heartsBroken: s.heartsBroken,
  firstTrick: s.tricks.length === 0,
  noPointsFirstTrick: s.config.noPointsFirstTrick,
});

function pendingSeats(s: HeartsState): number[] {
  switch (s.phase) {
    case 'passing':
      return [0, 1, 2, 3].filter((i) => s.passes[i] === null);
    case 'playing':
    case 'moonChoice':
    case 'roundOver':
      return [s.turn];
    case 'gameOver':
      return [];
  }
}

function passCombos(hand: readonly Card[]): HeartsAction[] {
  const out: HeartsAction[] = [];
  for (let a = 0; a < hand.length; a++)
    for (let b = a + 1; b < hand.length; b++)
      for (let c = b + 1; c < hand.length; c++) out.push({ type: 'pass', cards: [hand[a], hand[b], hand[c]] });
  return out;
}

function legalActions(s: HeartsState, seat: number): HeartsAction[] {
  if (!pendingSeats(s).includes(seat)) return [];
  switch (s.phase) {
    case 'passing':
      return passCombos(s.hands[seat]);
    case 'playing':
      return legalCards(s.hands[seat], ctxOf(s)).map((card) => ({ type: 'play', card }));
    case 'moonChoice':
      return [
        { type: 'moon', choice: 'addOthers' },
        { type: 'moon', choice: 'subtractSelf' },
      ];
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

/** Validates a pass without enumerating all 286 combinations (input may come off the network). */
function isValidPass(s: HeartsState, seat: number, cards: unknown): cards is Card[] {
  if (s.phase !== 'passing' || s.passes[seat] !== null || !Array.isArray(cards) || cards.length !== PASS_COUNT) return false;
  if (new Set(cards).size !== PASS_COUNT) return false;
  return cards.every((c) => typeof c === 'string' && s.hands[seat].includes(c as Card));
}

function applyPass(s: HeartsState, seat: number, cards: Card[]): HeartsState {
  const passes = s.passes.slice();
  passes[seat] = cards.slice();
  if (passes.some((p) => p === null)) return { ...s, passes };
  // Everyone has chosen: exchange simultaneously.
  const dir = passDirFor(s.round);
  const hands = s.hands.map((h, i) => h.filter((c) => !passes[i]!.includes(c)));
  const received: Card[][] = [[], [], [], []];
  passes.forEach((p, from) => {
    const to = passTarget(from, dir);
    hands[to] = [...hands[to], ...p!];
    received[to] = p!.slice();
  });
  return startPlay({ ...s, passes, hands, received });
}

function applyPlay(s: HeartsState, seat: number, card: Card): HeartsState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  const heartsBroken = s.heartsBroken || suitOf(card) === 'H' || (s.config.queenBreaksHearts && card === QUEEN);
  if (trick.length < 4) return { ...s, hands, trick, heartsBroken, turn: nextSeat(seat) };
  const winner = trick[winningIndex(trick)].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: HeartsState = { ...s, hands, trick: [], tricks, heartsBroken, turn: winner };
  if (tricks.length < 13) return st;
  const shooter = pointsPerSeat(tricks).indexOf(MOON_POINTS);
  // pagat: the shooter decides how to score the moon before the hand is scored.
  if (shooter >= 0 && st.config.moon === 'choice') return { ...st, phase: 'moonChoice', turn: shooter };
  return finishRound(st, st.config.moon === 'choice' ? 'addOthers' : st.config.moon);
}

function finishRound(s: HeartsState, moonScoring: MoonScoring): HeartsState {
  const taken = pointsPerSeat(s.tricks);
  const { deltas, moon } = scoreHand(taken, moonScoring);
  const scores = s.scores.map((v, i) => v + deltas[i]);
  const summary: HeartsRoundSummary = {
    round: s.round,
    passDir: passDirFor(s.round),
    taken,
    moon,
    ...(moon !== null ? { moonScoring } : {}),
    deltas,
    scoresAfter: scores,
  };
  const winner = decideWinner(scores, s.config.targetScore);
  return {
    ...s,
    scores,
    history: [...s.history, summary],
    lastRound: summary,
    winner,
    phase: winner === null ? 'roundOver' : 'gameOver',
    turn: nextSeat(s.dealer), // the next dealer presses "Deal"
  };
}

function apply(s: HeartsState, seat: number, a: HeartsAction): HeartsState {
  if (a && typeof a === 'object' && a.type === 'pass') {
    if (!pendingSeats(s).includes(seat) || !isValidPass(s, seat, a.cards)) {
      throw new IllegalActionError(`Illegal pass ${JSON.stringify(a)} for seat ${seat}`);
    }
    return applyPass(s, seat, a.cards);
  }
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'moon':
      return finishRound(s, a.choice);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, nextSeat(s.dealer));
    default:
      throw new IllegalActionError(`Unknown action for seat ${seat}`);
  }
}

// ───────────────────────── View ─────────────────────────

export interface HeartsView {
  game: 'hearts';
  seat: number;
  phase: HeartsPhase;
  round: number;
  dealer: number;
  turn: number;
  passDir: PassDir;
  hand: Card[];
  handCounts: number[];
  /** Who has already chosen their cards to pass. */
  passed: boolean[];
  /** Your own chosen pass (null until you pass). */
  myPass: Card[] | null;
  /** Cards you received in the exchange this hand. */
  received: Card[];
  mustPass: boolean;
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricksPlayed: number;
  heartsBroken: boolean;
  /** Penalty points taken so far this hand (tricks are public). */
  taken: number[];
  scores: number[];
  history: HeartsRoundSummary[];
  lastRound: HeartsRoundSummary | null;
  winner: number | null;
  targetScore: number;
  /** Legal plays / deal (passing is described by `mustPass`, not enumerated). */
  legal: HeartsAction[];
}

function view(s: HeartsState, seat: number): HeartsView {
  const mustPass = s.phase === 'passing' && s.passes[seat] === null;
  return {
    game: 'hearts',
    seat,
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    passDir: passDirFor(s.round),
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    passed: s.passes.map((p) => p !== null),
    myPass: s.passes[seat] ? s.passes[seat]!.slice() : null,
    received: s.received[seat].slice(),
    mustPass,
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksPlayed: s.tricks.length,
    heartsBroken: s.heartsBroken,
    taken: pointsPerSeat(s.tricks),
    scores: s.scores.slice(),
    history: s.history,
    lastRound: s.lastRound,
    winner: s.winner,
    targetScore: s.config.targetScore,
    legal: s.phase === 'passing' ? [] : legalActions(s, seat),
  };
}

export const heartsEngine: GameEngine<HeartsState, HeartsAction, HeartsView, Partial<HeartsConfig>> = {
  id: 'hearts',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats,
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
