import { buildDeck, rankOf, removeCard, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, shuffle } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Tarneeb (طرنيب) — Levantine partnership trick-taking game.
 * Rules: docs/rules/tarneeb.md (pagat + Jawaker).
 * Seats 0–3 in play order (anticlockwise); partners sit opposite; team = seat % 2.
 */

export interface TarneebConfig {
  targetScore: number; // 31 (default), 41, 51 or 61
  /** If the first three players pass, the dealer must bid 7 (variant). Off: all-pass → redeal. */
  dealerMustBid: boolean;
  /** Bid 13 failed: opponents score double their tricks (pagat) instead of single (Jawaker). */
  doubleOnFailedThirteen: boolean;
  firstDealer?: number;
}

export const DEFAULT_TARNEEB_CONFIG: TarneebConfig = {
  targetScore: 31,
  dealerMustBid: false,
  doubleOnFailedThirteen: false,
};

export const MIN_BID = 7;
export const MAX_BID = 13;

export type TarneebAction =
  | { type: 'bid'; bid: number }
  | { type: 'pass' }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; card: Card }
  | { type: 'nextRound' };

export interface Play {
  seat: number;
  card: Card;
}

export interface TarneebRoundSummary {
  round: number;
  bidder: number;
  bid: number;
  trump: Suit;
  tricks: [number, number];
  made: boolean;
  kaboot: boolean;
  awarded: [number, number];
  scoresAfter: [number, number];
}

export type TarneebPhase = 'bidding' | 'trump' | 'playing' | 'roundOver' | 'gameOver';

export interface TarneebState {
  config: TarneebConfig;
  seed: number;
  round: number;
  redeals: number;
  dealer: number;
  phase: TarneebPhase;
  hands: Card[][];
  turn: number;
  /** Bidding log in order. */
  bids: { seat: number; bid: number | 'pass' }[];
  passed: boolean[];
  high: { seat: number; bid: number } | null;
  trump: Suit | null;
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  scores: [number, number];
  history: TarneebRoundSummary[];
  lastRound: TarneebRoundSummary | null;
  winnerTeam: number | null;
}

export const team = (seat: number) => seat % 2;
const next = (seat: number) => (seat + 1) % 4;
const strength = (c: Card) => RANKS.indexOf(rankOf(c)); // 2 low … A high

// ───────────────────────── Rules helpers ─────────────────────────

export function winningIndex(plays: readonly Play[], trump: Suit | null): number {
  const led = suitOf(plays[0].card);
  let best = 0;
  for (let i = 1; i < plays.length; i++) if (beats(plays[i].card, plays[best].card, led, trump)) best = i;
  return best;
}

export function beats(a: Card, b: Card, led: Suit, trump: Suit | null): boolean {
  const at = suitOf(a) === trump;
  const bt = suitOf(b) === trump;
  if (at !== bt) return at;
  if (suitOf(a) !== suitOf(b)) return false; // off-suit discard never wins
  return strength(a) > strength(b);
}

/** Follow suit if able; otherwise any card (no obligation to trump). */
export function legalCards(hand: readonly Card[], trick: readonly Play[]): Card[] {
  if (trick.length === 0) return hand.slice();
  const led = suitOf(trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

export function scoreTarneebRound(
  bid: number,
  bidderTeam: number,
  tricks: [number, number],
  cfg: Pick<TarneebConfig, 'doubleOnFailedThirteen'>,
): { awarded: [number, number]; made: boolean; kaboot: boolean } {
  const won = tricks[bidderTeam];
  const other = 1 - bidderTeam;
  const awarded: [number, number] = [0, 0];
  const made = won >= bid;
  const kaboot = won === 13;
  if (bid === 13) {
    if (made) awarded[bidderTeam] = 26;
    else {
      awarded[bidderTeam] = -16;
      awarded[other] = tricks[other] * (cfg.doubleOnFailedThirteen ? 2 : 1);
    }
  } else if (made) {
    awarded[bidderTeam] = kaboot ? 16 : won;
  } else {
    awarded[bidderTeam] = -bid;
    awarded[other] = tricks[other];
  }
  return { awarded, made, kaboot };
}

// ───────────────────────── Setup ─────────────────────────

function deal(prev: TarneebState, dealer: number, redeal: number): TarneebState {
  const rng = createRng((prev.seed ^ Math.imul(prev.round + 1, 0x9e3779b1) ^ Math.imul(redeal + 1, 0x85ebca6b)) >>> 0);
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  // One at a time, starting with the player to the dealer's right.
  deck.forEach((c, i) => hands[(dealer + 1 + i) % 4].push(c));
  return {
    ...prev,
    dealer,
    redeals: redeal,
    phase: 'bidding',
    hands,
    turn: next(dealer),
    bids: [],
    passed: [false, false, false, false],
    high: null,
    trump: null,
    trick: [],
    tricks: [],
  };
}

function init(config: Partial<TarneebConfig>, seed: number): TarneebState {
  const cfg = { ...DEFAULT_TARNEEB_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  const blank: TarneebState = {
    config: cfg,
    seed: seed >>> 0,
    round: 0,
    redeals: 0,
    dealer,
    phase: 'bidding',
    hands: [[], [], [], []],
    turn: next(dealer),
    bids: [],
    passed: [false, false, false, false],
    high: null,
    trump: null,
    trick: [],
    tricks: [],
    scores: [0, 0],
    history: [],
    lastRound: null,
    winnerTeam: null,
  };
  return deal(blank, dealer, 0);
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: TarneebState, seat: number): TarneebAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'bidding': {
      const min = s.high ? s.high.bid + 1 : MIN_BID;
      const out: TarneebAction[] = [];
      const othersAllPassed = s.passed.filter((p, i) => p && i !== seat).length === 3;
      const forced = s.config.dealerMustBid && !s.high && othersAllPassed;
      if (!forced) out.push({ type: 'pass' });
      for (let b = min; b <= MAX_BID; b++) out.push({ type: 'bid', bid: b });
      return out;
    }
    case 'trump':
      return SUITS.map((suit) => ({ type: 'trump', suit }));
    case 'playing':
      return legalCards(s.hands[seat], s.trick).map((card) => ({ type: 'play', card }));
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

function nextBidder(s: TarneebState, from: number): number {
  let x = next(from);
  while (s.passed[x]) x = next(x);
  return x;
}

function applyBidding(s: TarneebState, seat: number, a: TarneebAction): TarneebState {
  const passed = s.passed.slice();
  let high = s.high;
  if (a.type === 'pass') passed[seat] = true;
  else if (a.type === 'bid') high = { seat, bid: a.bid };
  const bids = [...s.bids, { seat, bid: a.type === 'bid' ? a.bid : ('pass' as const) }];
  const remaining = passed.filter((p) => !p).length;
  const st: TarneebState = { ...s, passed, high, bids };
  if (remaining === 0) return deal(st, s.dealer, s.redeals + 1); // nobody bid: same dealer redeals
  // A bid of 13 can't be beaten; otherwise bidding ends when only the high bidder remains.
  if (high && (high.bid === MAX_BID || (remaining === 1 && !passed[high.seat]))) {
    return { ...st, phase: 'trump', turn: high.seat };
  }
  return { ...st, turn: nextBidder(st, seat) };
}

function applyPlay(s: TarneebState, seat: number, card: Card): TarneebState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: next(seat) };
  const winner = trick[winningIndex(trick, s.trump)].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: TarneebState = { ...s, hands, trick: [], tricks, turn: winner };
  return tricks.length === 13 ? finishRound(st) : st;
}

function finishRound(s: TarneebState): TarneebState {
  const tricks: [number, number] = [0, 0];
  s.tricks.forEach((t) => tricks[team(t.winner)]++);
  const { seat: bidder, bid } = s.high!;
  const r = scoreTarneebRound(bid, team(bidder), tricks, s.config);
  const scores: [number, number] = [s.scores[0] + r.awarded[0], s.scores[1] + r.awarded[1]];
  const summary: TarneebRoundSummary = { round: s.round, bidder, bid, trump: s.trump!, tricks, ...r, scoresAfter: scores };
  let winnerTeam: number | null = null;
  const reached = scores.map((x) => x >= s.config.targetScore);
  if ((reached[0] || reached[1]) && scores[0] !== scores[1]) winnerTeam = scores[0] > scores[1] ? 0 : 1;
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

function apply(s: TarneebState, seat: number, a: TarneebAction): TarneebState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'bid':
    case 'pass':
      return applyBidding(s, seat, a);
    case 'trump':
      // Declarer names trump, then leads the first trick.
      return { ...s, trump: a.suit, phase: 'playing', turn: seat };
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, next(s.dealer), 0);
  }
}

// ───────────────────────── View ─────────────────────────

export interface TarneebView {
  game: 'tarneeb';
  seat: number;
  phase: TarneebPhase;
  round: number;
  dealer: number;
  turn: number;
  hand: Card[];
  handCounts: number[];
  bids: TarneebState['bids'];
  passed: boolean[];
  high: TarneebState['high'];
  trump: Suit | null;
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricksWon: [number, number];
  scores: [number, number];
  history: TarneebRoundSummary[];
  lastRound: TarneebRoundSummary | null;
  winnerTeam: number | null;
  targetScore: number;
  legal: TarneebAction[];
}

function view(s: TarneebState, seat: number): TarneebView {
  const tricksWon: [number, number] = [0, 0];
  s.tricks.forEach((t) => tricksWon[team(t.winner)]++);
  return {
    game: 'tarneeb',
    seat,
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    bids: s.bids,
    passed: s.passed,
    high: s.high,
    trump: s.trump,
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksWon,
    scores: s.scores,
    history: s.history,
    lastRound: s.lastRound,
    winnerTeam: s.winnerTeam,
    targetScore: s.config.targetScore,
    legal: legalActions(s, seat),
  };
}

export const tarneebEngine: GameEngine<TarneebState, TarneebAction, TarneebView, Partial<TarneebConfig>> = {
  id: 'tarneeb',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};

export { SUITS };
