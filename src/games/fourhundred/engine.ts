import { buildDeck, rankOf, removeCard, RANKS, suitOf, type Card, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * 400 (أربعمية) — Lebanese/Syrian partnership trick-taking game with individual bids.
 * Rules: docs/rules/fourhundred.md (pagat "Forty-One", Jawaker "Tarneeb 400", Wikipedia "400").
 * Seats 0–3 in play order (anticlockwise); partners sit opposite; team = seat % 2.
 * Hearts are always trump. Every player bids once; scores are kept per player.
 */

export type HighBidTable = 'jawaker' | 'pagat';

export interface FourHundredConfig {
  /** 41 (default) or 44 (pagat variant). */
  targetScore: number;
  /** Values of bids 10–13: Jawaker = 40 each; pagat = 30/33/36 and 13 wins (or loses) the game. */
  highBids: HighBidTable;
  /** A player on 30+ scores a bid of 5 / 6 as 5 / 6 instead of 10 / 12 (Jawaker, Wikipedia). */
  reduceFiveSix: boolean;
  /** Minimum bid rises with the player's own score: 3 at 30+, 4 at 40+, 5 at 50+ (all sources). */
  risingMinBid: boolean;
  /** Minimum bid total rises with the highest score at the table: 12 / 13 / 14 at 30 / 40 / 50 (Jawaker, Wikipedia). */
  risingTotal: boolean;
  firstDealer?: number;
}

export const DEFAULT_FOURHUNDRED_CONFIG: FourHundredConfig = {
  targetScore: 41,
  highBids: 'jawaker',
  reduceFiveSix: true,
  risingMinBid: true,
  risingTotal: false,
};

export const MIN_BID = 2;
export const MAX_BID = 13;
export const TRUMP: Suit = 'H';

export type FourHundredAction = { type: 'bid'; bid: number } | { type: 'play'; card: Card } | { type: 'nextRound' };

export interface Play {
  seat: number;
  card: Card;
}

export interface FourHundredRoundSummary {
  round: number;
  bids: number[];
  tricks: number[];
  made: boolean[];
  awarded: number[];
  scoresAfter: number[];
  /** pagat table: a made bid of 13 wins the game, a failed one loses it. */
  thirteen: { seat: number; made: boolean } | null;
}

export interface Redeal {
  bids: number[];
  total: number;
  required: number;
}

export type FourHundredPhase = 'bidding' | 'playing' | 'roundOver' | 'gameOver';

export interface FourHundredState {
  config: FourHundredConfig;
  seed: Seed;
  round: number;
  /** Deals thrown in because the bids were too low (also feeds the shuffle seed). */
  redeals: number;
  dealer: number;
  phase: FourHundredPhase;
  hands: Card[][];
  turn: number;
  /** Bid per seat this deal (null = not bid yet). */
  bids: (number | null)[];
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  /** Individual scores, one per seat. */
  scores: number[];
  history: FourHundredRoundSummary[];
  lastRound: FourHundredRoundSummary | null;
  /** The last deal that was thrown in for too-low bids (cleared once a deal is played). */
  lastRedeal: Redeal | null;
  winnerTeam: number | null;
}

export const team = (seat: number) => seat % 2;
export const partner = (seat: number) => (seat + 2) % 4;
const next = (seat: number) => (seat + 1) % 4;
const strength = (c: Card) => RANKS.indexOf(rankOf(c)); // 2 low … A high

// ───────────────────────── Rules helpers ─────────────────────────

export function beats(a: Card, b: Card, led: Suit): boolean {
  const at = suitOf(a) === TRUMP;
  const bt = suitOf(b) === TRUMP;
  if (at !== bt) return at;
  if (suitOf(a) !== suitOf(b)) return false; // off-suit discard never wins
  return strength(a) > strength(b);
}

export function winningIndex(plays: readonly Play[]): number {
  const led = suitOf(plays[0].card);
  let best = 0;
  for (let i = 1; i < plays.length; i++) if (beats(plays[i].card, plays[best].card, led)) best = i;
  return best;
}

/** Follow suit if able; otherwise any card (no obligation to trump). */
export function legalCards(hand: readonly Card[], trick: readonly Play[]): Card[] {
  if (trick.length === 0) return hand.slice();
  const led = suitOf(trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

/** Lowest bid a player with `score` may make. */
export function minBidFor(score: number, cfg: Pick<FourHundredConfig, 'risingMinBid'>): number {
  if (!cfg.risingMinBid) return MIN_BID;
  if (score >= 50) return 5;
  if (score >= 40) return 4;
  if (score >= 30) return 3;
  return MIN_BID;
}

/** Lowest total of the four bids for the deal to be played. */
export function requiredTotal(scores: readonly number[], cfg: Pick<FourHundredConfig, 'risingTotal'>): number {
  if (!cfg.risingTotal) return 11;
  const top = Math.max(...scores);
  if (top >= 50) return 14;
  if (top >= 40) return 13;
  if (top >= 30) return 12;
  return 11;
}

/**
 * Points a bid is worth (won if made, lost if failed) for a player whose score before the deal is `score`.
 * Returns null for the pagat 13 (the game is decided instead).
 */
export function bidValue(bid: number, score: number, cfg: Pick<FourHundredConfig, 'highBids' | 'reduceFiveSix'>): number | null {
  if (bid <= 4) return bid;
  if (bid <= 6) return cfg.reduceFiveSix && score >= 30 ? bid : bid * 2;
  if (bid <= 8) return bid * 2;
  if (bid === 9) return 27;
  if (cfg.highBids === 'jawaker') return 40;
  return bid === 13 ? null : bid * 3; // pagat: 10 → 30, 11 → 33, 12 → 36
}

/** A team has won when one partner reaches the target and the other partner is positive. */
export function teamQualifies(scores: readonly number[], tm: number, target: number): boolean {
  const a = scores[tm];
  const b = scores[tm + 2];
  return (a >= target && b > 0) || (b >= target && a > 0);
}

export function scoreRound(
  bids: readonly number[],
  tricks: readonly number[],
  scoresBefore: readonly number[],
  cfg: FourHundredConfig,
): { awarded: number[]; made: boolean[]; thirteen: FourHundredRoundSummary['thirteen'] } {
  const made = bids.map((b, i) => tricks[i] >= b);
  let thirteen: FourHundredRoundSummary['thirteen'] = null;
  const awarded = bids.map((b, i) => {
    const v = bidValue(b, scoresBefore[i], cfg);
    if (v === null) {
      thirteen = { seat: i, made: made[i] };
      return 0;
    }
    return made[i] ? v : -v;
  });
  return { awarded, made, thirteen };
}

// ───────────────────────── Setup ─────────────────────────

function deal(prev: FourHundredState, dealer: number): FourHundredState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1), Math.imul(prev.redeals + 1, 0x85ebca6b)));
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  // Anticlockwise from the dealer's right in packets of 1-2-2-2-2-2-2 (pagat).
  let k = 0;
  for (const size of [1, 2, 2, 2, 2, 2, 2]) {
    for (let p = 0; p < 4; p++) {
      const seat = (dealer + 1 + p) % 4;
      for (let j = 0; j < size; j++) hands[seat].push(deck[k++]);
    }
  }
  return {
    ...prev,
    dealer,
    phase: 'bidding',
    hands,
    turn: next(dealer),
    bids: [null, null, null, null],
    trick: [],
    tricks: [],
  };
}

function init(config: Partial<FourHundredConfig>, seed: Seed): FourHundredState {
  const cfg = { ...DEFAULT_FOURHUNDRED_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  const blank: FourHundredState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    redeals: 0,
    dealer,
    phase: 'bidding',
    hands: [[], [], [], []],
    turn: next(dealer),
    bids: [null, null, null, null],
    trick: [],
    tricks: [],
    scores: [0, 0, 0, 0],
    history: [],
    lastRound: null,
    lastRedeal: null,
    winnerTeam: null,
  };
  return deal(blank, dealer);
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: FourHundredState, seat: number): FourHundredAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'bidding': {
      const out: FourHundredAction[] = [];
      for (let b = minBidFor(s.scores[seat], s.config); b <= MAX_BID; b++) out.push({ type: 'bid', bid: b });
      return out;
    }
    case 'playing':
      return legalCards(s.hands[seat], s.trick).map((card) => ({ type: 'play', card }));
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

function applyBid(s: FourHundredState, seat: number, bid: number): FourHundredState {
  const bids = s.bids.slice();
  bids[seat] = bid;
  if (seat !== s.dealer) return { ...s, bids, turn: next(seat) };
  // The dealer bids last; too low a total throws the deal in and the deal passes on (pagat, Wikipedia).
  const all = bids as number[];
  const total = all.reduce((a, b) => a + b, 0);
  const required = requiredTotal(s.scores, s.config);
  if (total < required) {
    return deal({ ...s, redeals: s.redeals + 1, lastRedeal: { bids: all, total, required } }, next(s.dealer));
  }
  return { ...s, bids, phase: 'playing', turn: next(s.dealer), lastRedeal: null };
}

function applyPlay(s: FourHundredState, seat: number, card: Card): FourHundredState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: next(seat) };
  const winner = trick[winningIndex(trick)].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: FourHundredState = { ...s, hands, trick: [], tricks, turn: winner };
  return tricks.length === 13 ? finishRound(st) : st;
}

export function tricksPerSeat(tricks: readonly { winner: number }[]): number[] {
  const n = [0, 0, 0, 0];
  tricks.forEach((t) => n[t.winner]++);
  return n;
}

function finishRound(s: FourHundredState): FourHundredState {
  const tricks = tricksPerSeat(s.tricks);
  const bids = s.bids as number[];
  const r = scoreRound(bids, tricks, s.scores, s.config);
  const scores = s.scores.map((x, i) => x + r.awarded[i]);
  const summary: FourHundredRoundSummary = { round: s.round, bids, tricks, ...r, scoresAfter: scores };
  let winnerTeam: number | null = null;
  if (r.thirteen) {
    winnerTeam = r.thirteen.made ? team(r.thirteen.seat) : 1 - team(r.thirteen.seat);
  } else {
    const q = [teamQualifies(scores, 0, s.config.targetScore), teamQualifies(scores, 1, s.config.targetScore)];
    if (q[0] !== q[1]) winnerTeam = q[0] ? 0 : 1;
    else if (q[0] && q[1]) {
      // Both sides qualify on the same deal: higher partnership total wins (pagat); equal → play on.
      const t0 = scores[0] + scores[2];
      const t1 = scores[1] + scores[3];
      if (t0 !== t1) winnerTeam = t0 > t1 ? 0 : 1;
    }
  }
  return {
    ...s,
    scores,
    history: [...s.history, summary],
    lastRound: summary,
    winnerTeam,
    phase: winnerTeam === null ? 'roundOver' : 'gameOver',
    turn: next(s.dealer), // next dealer presses "Deal"
  };
}

function apply(s: FourHundredState, seat: number, a: FourHundredAction): FourHundredState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'bid':
      return applyBid(s, seat, a.bid);
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1, lastRedeal: null }, next(s.dealer));
  }
}

// ───────────────────────── View ─────────────────────────

export interface FourHundredView {
  game: 'fourhundred';
  seat: number;
  phase: FourHundredPhase;
  round: number;
  dealer: number;
  turn: number;
  hand: Card[];
  handCounts: number[];
  bids: (number | null)[];
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  /** Tricks per team (for the shared trick-sweep animation). */
  tricksWon: [number, number];
  /** Tricks per seat this deal. */
  seatTricks: number[];
  scores: number[];
  history: FourHundredRoundSummary[];
  lastRound: FourHundredRoundSummary | null;
  lastRedeal: Redeal | null;
  winnerTeam: number | null;
  targetScore: number;
  requiredTotal: number;
  /** What each possible bid of mine is worth right now (bid → points; null = decides the game). */
  bidValues: Record<number, number | null>;
  legal: FourHundredAction[];
}

function view(s: FourHundredState, seat: number): FourHundredView {
  const seatTricks = tricksPerSeat(s.tricks);
  const bidValues: Record<number, number | null> = {};
  for (let b = MIN_BID; b <= MAX_BID; b++) bidValues[b] = bidValue(b, s.scores[seat], s.config);
  return {
    game: 'fourhundred',
    seat,
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    bids: s.bids.slice(),
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksWon: [seatTricks[0] + seatTricks[2], seatTricks[1] + seatTricks[3]],
    seatTricks,
    scores: s.scores.slice(),
    history: s.history,
    lastRound: s.lastRound,
    lastRedeal: s.lastRedeal,
    winnerTeam: s.winnerTeam,
    targetScore: s.config.targetScore,
    requiredTotal: requiredTotal(s.scores, s.config),
    bidValues,
    legal: legalActions(s, seat),
  };
}

export const fourHundredEngine: GameEngine<FourHundredState, FourHundredAction, FourHundredView, Partial<FourHundredConfig>> = {
  id: 'fourhundred',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
