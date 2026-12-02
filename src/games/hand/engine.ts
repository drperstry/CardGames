import { RANKS, SUITS, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, type GameEngine } from '../../engine/types';
import {
  formMeld,
  isJoker,
  layoffResult,
  meldValue,
  penalty,
  suitChar,
  swapResult,
  type HCard,
  type Meld,
  type MeldShape,
  type MeldSpec,
  type WildCtx,
} from './melds';

/**
 * Hand (هند) — the Middle-Eastern rummy game, four players each for themselves.
 * Rules: docs/rules/hand.md (pagat "Hand" — Jordan, Lebanon, Palestine; Jawaker "Hand Saudi" differences as house rules).
 * Seats 0–3 in play order: dealing and play go anticlockwise, so the next player is seat + 1 (the player to the right).
 */

export interface HandConfig {
  /** 2, 3 or 4 players, each alone (pagat: "Hand can be played by 2, 3 or 4 players"); same deal and scoring. */
  players: number;
  /** Scored rounds in a match: 7 (pagat) or 5 (Jawaker Saudi Hand). */
  rounds: number;
  /** Minimum value of a player's first meld(s): 51 (pagat, Jawaker); 61/71/91 are pagat variations. */
  openMin: number;
  /** 'indicator': the indicator card's suit makes its two aces wild (an ace indicator makes the jokers wild); 'jokers': only the jokers are wild. */
  wilds: 'indicator' | 'jokers';
  /** Each opening must beat the previous opening this round by at least 1 (Jawaker Saudi Hand; pagat variation). */
  escalate: boolean;
  /** An ace in A-2-3 counts 1 towards the opening (Jawaker Saudi Hand; pagat variation) instead of 11. */
  aceLowOne: boolean;
  /** 'loser': the worst score of the round deals next (pagat); 'rotate': the deal passes to the right (pagat variation). */
  dealerRule: 'loser' | 'rotate';
  firstDealer?: number;
}

export const DEFAULT_HAND_CONFIG: HandConfig = {
  players: 4,
  rounds: 7,
  openMin: 51,
  wilds: 'indicator',
  escalate: false,
  aceLowOne: false,
  dealerRule: 'loser',
};

/** Most players at a Hand table. */
export const PLAYERS = 4;
export const playerCount = (cfg: Pick<HandConfig, 'players'>) => (cfg.players === 2 || cfg.players === 3 ? cfg.players : PLAYERS);
export const HAND_SIZE = 14;
export const WIN_POINTS = -30;
export const FULL_HAND_WIN = -60;
export const UNOPENED_PENALTY = 100;

export type HandAction =
  | { type: 'draw' }
  | { type: 'take'; melds: MeldSpec[] }
  | { type: 'meld'; melds: MeldSpec[] }
  | { type: 'layoff'; card: HCard; meld: number; end?: 'low' | 'high' }
  | { type: 'swap'; meld: number; cards: HCard[] }
  | { type: 'discard'; card: HCard }
  | { type: 'nextRound' };

/** 'start': the player dealt 15 only discards; 'draw': draw or take; 'meld': meld / lay off / swap, then discard. */
export type HandStep = 'start' | 'draw' | 'meld';
export type HandPhase = 'playing' | 'roundOver' | 'gameOver';

export type HandEvent =
  | { type: 'draw'; seat: number }
  | { type: 'take'; seat: number; card: HCard }
  | { type: 'meld'; seat: number; count: number; opened: boolean; value: number }
  | { type: 'layoff'; seat: number; card: HCard }
  | { type: 'swap'; seat: number; wild: HCard }
  | { type: 'discard'; seat: number; card: HCard }
  | { type: 'noScore' };

export interface HandRoundSummary {
  /** Deal number (0-based, counting deals without a score). */
  deal: number;
  /** Seat that went out; null when the stock ran out (no score). */
  winner: number | null;
  /** Went out melding the whole hand in one turn (doubles everything). */
  fullHand: boolean;
  /** Points per seat this round. */
  points: number[];
  /** Cards left in each hand (opened players' penalties). */
  leftover: HCard[][];
  opened: boolean[];
  scoresAfter: number[];
}

export interface TurnInfo {
  tookDiscard: boolean;
  /** Laid off or exchanged a wild on the table this turn. */
  touchedTable: boolean;
  /** Had melds on the table when the turn began. */
  hadMelds: boolean;
}

export interface HandState {
  config: HandConfig;
  seed: Seed;
  /** Deals so far (including deals without a score) — drives the shuffle. */
  dealNo: number;
  /** Rounds that produced a score. */
  roundsPlayed: number;
  /** Deals in a row without a score (three on the last round end the match). */
  noScoreStreak: number;
  dealer: number;
  phase: HandPhase;
  step: HandStep;
  turn: number;
  hands: HCard[][];
  stock: HCard[];
  discard: HCard[];
  /** Face-up card beside the stock (null with the jokers-only rule). */
  indicator: HCard | null;
  wildSuit: Suit | null;
  melds: Meld[];
  nextMeldId: number;
  opened: boolean[];
  /** Turns each player has completed this round (a player can't go out on their first turn). */
  turnsTaken: number[];
  /** Value of the last opening this round (escalating minimum). */
  lastOpening: number;
  turnInfo: TurnInfo;
  scores: number[];
  history: HandRoundSummary[];
  lastRound: HandRoundSummary | null;
  lastEvent: HandEvent | null;
  /** Bumped on every event so identical consecutive events still animate. */
  eventNo: number;
  winner: number | null;
}

const nextOf = (n: number, seat: number) => (seat + 1) % n;
const zeros = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
export const ctxOf = (s: Pick<HandState, 'wildSuit'>): WildCtx => ({ wildSuit: s.wildSuit });

// ───────────────────────── Deck & deal ─────────────────────────

export function buildHandDeck(): HCard[] {
  const deck: HCard[] = [];
  for (const copy of [0, 1]) for (const s of SUITS) for (const r of RANKS) deck.push(`${r}${s}${copy}`);
  deck.push('JK0', 'JK1');
  return deck;
}

function deal(prev: HandState, dealer: number): HandState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.dealNo + 1, 0x9e3779b1)));
  let stock = shuffle(buildHandDeck(), rng);
  const n = playerCount(prev.config);
  const hands: HCard[][] = zeros(n, null).map(() => []);
  const starter = nextOf(n, dealer);
  let k = 0;
  for (let p = 0; p < n; p++) {
    const seat = (starter + p) % n;
    const size = seat === starter ? HAND_SIZE + 1 : HAND_SIZE;
    hands[seat] = stock.slice(k, k + size);
    k += size;
  }
  stock = stock.slice(k);
  let indicator: HCard | null = null;
  let wildSuit: Suit | null = null;
  if (prev.config.wilds === 'indicator') {
    // A joker turned up is buried in the middle of the stock and the next card turned instead (pagat).
    while (isJoker(stock[0])) {
      const j = stock[0];
      stock = stock.slice(1);
      const at = Math.floor(stock.length / 2);
      stock = [...stock.slice(0, at), j, ...stock.slice(at)];
    }
    indicator = stock[0];
    stock = stock.slice(1);
    wildSuit = indicator[0] === 'A' ? null : suitChar(indicator);
  }
  return {
    ...prev,
    dealer,
    phase: 'playing',
    step: 'start',
    turn: starter,
    hands,
    stock,
    discard: [],
    indicator,
    wildSuit,
    melds: [],
    nextMeldId: 1,
    opened: zeros(n, false),
    turnsTaken: zeros(n, 0),
    lastOpening: 0,
    turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: false },
    lastEvent: null,
    eventNo: prev.eventNo + 1,
  };
}

function init(config: Partial<HandConfig>, seed: Seed): HandState {
  const cfg = { ...DEFAULT_HAND_CONFIG, ...config };
  const n = (cfg.players = playerCount(cfg));
  const dealer = (cfg.firstDealer ?? n - 1) % n;
  const blank: HandState = {
    config: cfg,
    seed: normSeed(seed),
    dealNo: 0,
    roundsPlayed: 0,
    noScoreStreak: 0,
    dealer,
    phase: 'playing',
    step: 'start',
    turn: nextOf(n, dealer),
    hands: zeros(n, null).map(() => []),
    stock: [],
    discard: [],
    indicator: null,
    wildSuit: null,
    melds: [],
    nextMeldId: 1,
    opened: zeros(n, false),
    turnsTaken: zeros(n, 0),
    lastOpening: 0,
    turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: false },
    scores: zeros(n, 0),
    history: [],
    lastRound: null,
    lastEvent: null,
    eventNo: 0,
    winner: null,
  };
  return deal(blank, dealer);
}

// ───────────────────────── Rules helpers ─────────────────────────

/** Minimum value an opening needs right now. */
export function openingNeeded(s: Pick<HandState, 'config' | 'lastOpening'>): number {
  return s.config.escalate ? Math.max(s.config.openMin, s.lastOpening + 1) : s.config.openMin;
}

/** Cards that must stay in hand after melding: one to discard — two on a player's first turn (no going out on it). */
export const minKeep = (s: HandState, seat: number) => (s.turnsTaken[seat] === 0 ? 2 : 1);

function illegal(msg: string): never {
  throw new IllegalActionError(msg);
}

function removeAll(hand: readonly HCard[], cards: readonly HCard[]): HCard[] {
  const out = hand.slice();
  for (const c of cards) {
    const i = out.indexOf(c);
    if (i < 0) illegal(`Card ${c} not in hand`);
    out.splice(i, 1);
  }
  return out;
}

/** Validate a batch of new melds against `hand`; returns the shapes and the hand left over. */
export function checkBatch(s: HandState, seat: number, hand: readonly HCard[], specs: readonly MeldSpec[]) {
  if (!Array.isArray(specs) || !specs.length) illegal('No melds');
  const ctx = ctxOf(s);
  const shapes: MeldShape[] = [];
  const used: HCard[] = [];
  for (const sp of specs) {
    if (!sp || !Array.isArray(sp.cards)) illegal('Bad meld');
    const m = formMeld(sp.cards, ctx, sp.wildHigh);
    if (!m) illegal(`Not a valid meld: ${sp.cards.join(' ')}`);
    shapes.push(m);
    used.push(...sp.cards);
  }
  if (new Set(used).size !== used.length) illegal('A card is used twice');
  const left = removeAll(hand, used);
  const value = shapes.reduce((a, m) => a + meldValue(m, s.config.aceLowOne), 0);
  return { shapes, left, value };
}

function applyBatch(s: HandState, seat: number, hand: HCard[], specs: readonly MeldSpec[], tookCard: HCard | null): HandState {
  const { shapes, left, value } = checkBatch(s, seat, hand, specs);
  if (tookCard !== null) {
    if (left.includes(tookCard)) illegal('The card taken from the discard pile must go into a new meld');
  }
  if (left.length < minKeep(s, seat)) illegal('You must keep a card to discard (and cannot go out on your first turn)');
  let opened = s.opened[seat];
  let lastOpening = s.lastOpening;
  let openedNow = false;
  if (!opened) {
    // The opening needs the minimum — unless the player melds everything but the discard in one turn.
    const goingOut = left.length === 1 && s.turnsTaken[seat] > 0;
    if (value < openingNeeded(s) && !goingOut) illegal(`Opening needs ${openingNeeded(s)} points (have ${value})`);
    opened = true;
    openedNow = true;
    if (value >= openingNeeded(s)) lastOpening = Math.max(lastOpening, value);
  }
  let id = s.nextMeldId;
  const melds = [...s.melds, ...shapes.map((m) => ({ ...m, id: id++, owner: seat }))];
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? left : h)),
    melds,
    nextMeldId: id,
    opened: s.opened.map((o, i) => (i === seat ? opened : o)),
    lastOpening,
    lastEvent: { type: 'meld', seat, count: shapes.length, opened: openedNow, value },
    eventNo: s.eventNo + 1,
  };
}

// ───────────────────────── Actions ─────────────────────────

/**
 * A representative list (draw / discard / next round). Melds, lay-offs, exchanges and taking the discard
 * have too many forms to list; `apply` validates them directly.
 */
function legalActions(s: HandState, seat: number): HandAction[] {
  if (s.turn !== seat) return [];
  if (s.phase === 'roundOver') return [{ type: 'nextRound' }];
  if (s.phase !== 'playing') return [];
  if (s.step === 'draw') return [{ type: 'draw' }];
  const hand = s.hands[seat];
  // No going out on the first turn: with one card left, the discard would end the round.
  if (hand.length === 1 && s.turnsTaken[seat] === 0) return [];
  return [...new Set(hand)].map((card) => ({ type: 'discard', card }));
}

function apply(s: HandState, seat: number, a: HandAction): HandState {
  if (!a || typeof a !== 'object') illegal('Bad action');
  if (a.type === 'nextRound') {
    if (s.phase !== 'roundOver' || s.turn !== seat) illegal('Not now');
    return deal({ ...s, dealNo: s.dealNo + 1 }, s.turn);
  }
  if (s.phase !== 'playing' || s.turn !== seat) illegal('Not your turn');
  const ctx = ctxOf(s);
  const hand = s.hands[seat];
  switch (a.type) {
    case 'draw': {
      if (s.step !== 'draw') illegal('Already drew');
      const card = s.stock[0];
      return {
        ...s,
        stock: s.stock.slice(1),
        hands: s.hands.map((h, i) => (i === seat ? [...h, card] : h)),
        step: 'meld',
        lastEvent: { type: 'draw', seat },
        eventNo: s.eventNo + 1,
      };
    }
    case 'take': {
      if (s.step !== 'draw') illegal('Already drew');
      if (!s.discard.length) illegal('Discard pile is empty');
      const card = s.discard[s.discard.length - 1];
      // The top discard must go straight into a new meld with at least two cards from hand (pagat).
      const withCard: HandState = { ...s, discard: s.discard.slice(0, -1), step: 'meld', turnInfo: { ...s.turnInfo, tookDiscard: true } };
      const out = applyBatch(withCard, seat, [...hand, card], a.melds, card);
      return { ...out, lastEvent: { type: 'take', seat, card }, eventNo: out.eventNo + 1 };
    }
    case 'meld': {
      if (s.step !== 'meld') illegal('Draw first');
      return applyBatch(s, seat, hand.slice(), a.melds, null);
    }
    case 'layoff': {
      if (s.step !== 'meld') illegal('Draw first');
      if (!s.opened[seat]) illegal('Open before laying off');
      if (!hand.includes(a.card)) illegal('Card not in hand');
      const target = s.melds.find((m) => m.id === a.meld);
      if (!target) illegal('No such meld');
      const res = layoffResult(target, a.card, ctx, a.end);
      if (!res) illegal('Card does not fit that meld');
      const left = removeAll(hand, [a.card]);
      if (left.length < minKeep(s, seat)) illegal('You must keep a card to discard');
      // A single card on a group of two equal cards and a wild only when it lets the player go out (pagat).
      if (res.twoPlusWild && left.length !== 1) illegal('That group can only be completed when going out');
      return {
        ...s,
        hands: s.hands.map((h, i) => (i === seat ? left : h)),
        melds: s.melds.map((m) => (m.id === target.id ? res.meld : m)),
        turnInfo: { ...s.turnInfo, touchedTable: true },
        lastEvent: { type: 'layoff', seat, card: a.card },
        eventNo: s.eventNo + 1,
      };
    }
    case 'swap': {
      if (s.step !== 'meld') illegal('Draw first');
      if (!s.opened[seat]) illegal('Open before exchanging a wild');
      if (!Array.isArray(a.cards)) illegal('Bad exchange');
      const target = s.melds.find((m) => m.id === a.meld);
      if (!target) illegal('No such meld');
      const res = swapResult(target, a.cards, ctx);
      if (!res) illegal('Those cards cannot replace the wild');
      const left = [...removeAll(hand, a.cards), res.wild];
      return {
        ...s,
        hands: s.hands.map((h, i) => (i === seat ? left : h)),
        melds: s.melds.map((m) => (m.id === target.id ? res.meld : m)),
        turnInfo: { ...s.turnInfo, touchedTable: true },
        lastEvent: { type: 'swap', seat, wild: res.wild },
        eventNo: s.eventNo + 1,
      };
    }
    case 'discard': {
      if (s.step === 'draw') illegal('Draw first');
      if (!hand.includes(a.card)) illegal('Card not in hand');
      if (hand.length === 1 && s.turnsTaken[seat] === 0) illegal('You cannot go out on your first turn');
      const left = removeAll(hand, [a.card]);
      const st: HandState = {
        ...s,
        hands: s.hands.map((h, i) => (i === seat ? left : h)),
        discard: [...s.discard, a.card],
        turnsTaken: s.turnsTaken.map((n, i) => (i === seat ? n + 1 : n)),
        lastEvent: { type: 'discard', seat, card: a.card },
        eventNo: s.eventNo + 1,
      };
      if (!left.length) return finishRound(st, seat);
      // The round ends without a score when only as many cards as players are left in the stock (pagat).
      if (st.stock.length <= st.hands.length) return finishRound(st, null);
      const nx = nextOf(st.hands.length, seat);
      return { ...st, turn: nx, step: 'draw', turnInfo: { tookDiscard: false, touchedTable: false, hadMelds: st.opened[nx] } };
    }
    default:
      return illegal('Unknown action');
  }
}

// ───────────────────────── Scoring ─────────────────────────

/** Points for one finished round (pagat): winner −30 (−60 full hand); unopened 100 (200); opened = cards left (×2). */
export function scoreRound(
  hands: readonly (readonly HCard[])[],
  opened: readonly boolean[],
  winner: number,
  fullHand: boolean,
  ctx: WildCtx,
): number[] {
  const mult = fullHand ? 2 : 1;
  return hands.map((h, p) => {
    if (p === winner) return fullHand ? FULL_HAND_WIN : WIN_POINTS;
    if (!opened[p]) return UNOPENED_PENALTY * mult;
    return h.reduce((a, c) => a + penalty(c, ctx), 0) * mult;
  });
}

/** Seat with the unique lowest total, or null on a tie. */
function uniqueLowest(scores: readonly number[]): number | null {
  const min = Math.min(...scores);
  const at = scores.map((v, i) => (v === min ? i : -1)).filter((i) => i >= 0);
  return at.length === 1 ? at[0] : null;
}

/** Next dealer (pagat): worst score of the round; on a tie the dealer keeps the deal if tied, else the first tied player anticlockwise. */
export function nextDealer(points: readonly number[], dealer: number, rule: HandConfig['dealerRule']): number {
  const n = points.length;
  if (rule === 'rotate') return nextOf(n, dealer);
  const max = Math.max(...points);
  if (points[dealer] === max) return dealer;
  for (let k = 1; k < n; k++) {
    const p = (dealer + k) % n;
    if (points[p] === max) return p;
  }
  return dealer;
}

function finishRound(s: HandState, winner: number | null): HandState {
  const ctx = ctxOf(s);
  if (winner === null) {
    // No score: same dealer deals again. Three such deals on the last round end the match (pagat).
    const streak = s.noScoreStreak + 1;
    const lastRound = s.roundsPlayed === s.config.rounds - 1;
    const summary: HandRoundSummary = {
      deal: s.dealNo,
      winner: null,
      fullHand: false,
      points: zeros(s.hands.length, 0),
      leftover: s.hands.map((h) => h.slice()),
      opened: s.opened.slice(),
      scoresAfter: s.scores.slice(),
    };
    const champ = lastRound && streak >= 3 && s.roundsPlayed > 0 ? uniqueLowest(s.scores) : null;
    return {
      ...s,
      noScoreStreak: streak,
      lastRound: summary,
      lastEvent: { type: 'noScore' },
      eventNo: s.eventNo + 1,
      winner: champ,
      phase: champ === null ? 'roundOver' : 'gameOver',
      turn: s.dealer,
    };
  }
  const fullHand = !s.turnInfo.hadMelds && !s.turnInfo.touchedTable;
  const points = scoreRound(s.hands, s.opened, winner, fullHand, ctx);
  const scores = s.scores.map((v, i) => v + points[i]);
  const roundsPlayed = s.roundsPlayed + 1;
  const summary: HandRoundSummary = {
    deal: s.dealNo,
    winner,
    fullHand,
    points,
    leftover: s.hands.map((h) => h.slice()),
    opened: s.opened.slice(),
    scoresAfter: scores,
  };
  // Lowest total after the last round wins; a tie for lowest plays extra rounds (pagat).
  const champ = roundsPlayed >= s.config.rounds ? uniqueLowest(scores) : null;
  return {
    ...s,
    scores,
    roundsPlayed,
    noScoreStreak: 0,
    history: [...s.history, summary],
    lastRound: summary,
    winner: champ,
    phase: champ === null ? 'roundOver' : 'gameOver',
    turn: nextDealer(points, s.dealer, s.config.dealerRule),
  };
}

// ───────────────────────── View ─────────────────────────

export interface HandView {
  game: 'hand';
  seat: number;
  phase: HandPhase;
  step: HandStep;
  dealNo: number;
  roundsPlayed: number;
  rounds: number;
  dealer: number;
  turn: number;
  hand: HCard[];
  handCounts: number[];
  stockCount: number;
  discardTop: HCard | null;
  discardCount: number;
  indicator: HCard | null;
  wildSuit: Suit | null;
  wildsRule: HandConfig['wilds'];
  melds: Meld[];
  opened: boolean[];
  openNeeded: number;
  aceLowOne: boolean;
  /** I may still not go out this turn (first turn). */
  firstTurn: boolean;
  tookDiscard: boolean;
  scores: number[];
  history: HandRoundSummary[];
  lastRound: HandRoundSummary | null;
  lastEvent: HandEvent | null;
  eventNo: number;
  winner: number | null;
  legal: HandAction[];
}

function view(s: HandState, seat: number): HandView {
  return {
    game: 'hand',
    seat,
    phase: s.phase,
    step: s.step,
    dealNo: s.dealNo,
    roundsPlayed: s.roundsPlayed,
    rounds: s.config.rounds,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    stockCount: s.stock.length,
    discardTop: s.discard.length ? s.discard[s.discard.length - 1] : null,
    discardCount: s.discard.length,
    indicator: s.indicator,
    wildSuit: s.wildSuit,
    wildsRule: s.config.wilds,
    melds: s.melds,
    opened: s.opened.slice(),
    openNeeded: openingNeeded(s),
    aceLowOne: s.config.aceLowOne,
    firstTurn: s.turnsTaken[seat] === 0,
    tookDiscard: s.turn === seat && s.turnInfo.tookDiscard,
    scores: s.scores.slice(),
    history: s.history,
    lastRound: s.lastRound,
    lastEvent: s.lastEvent,
    eventNo: s.eventNo,
    winner: s.winner,
    legal: legalActions(s, seat),
  };
}

export const handEngine: GameEngine<HandState, HandAction, HandView, Partial<HandConfig>> = {
  id: 'hand',
  minPlayers: 2,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
