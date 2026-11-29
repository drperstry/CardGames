import { buildDeck, rankOf, removeCard, RANKS, suitOf, type Card, type Suit } from '../../engine/cards';
import { createRng, shuffle } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Spades — partnership trick-taking game, spades always trump.
 * Rules: docs/rules/spades.md (pagat "Spades", Bicycle "Spades").
 * Seats 0–3 sit around the table in the app's usual order (seat + 1 is on your right).
 * Spades is played CLOCKWISE, so the next player is the one on the left: seat + 3.
 * Partners sit opposite; team = seat % 2.
 */

export interface SpadesConfig {
  /** 500 (standard), 300 or 200 (short game). */
  targetScore: number;
  /** Allow bidding Nil (0 tricks, ±100). */
  allowNil: boolean;
  /** Every 10 accumulated bags (overtricks) costs 100 points. */
  bagPenalty: boolean;
  firstDealer?: number;
}

export const DEFAULT_SPADES_CONFIG: SpadesConfig = {
  targetScore: 500,
  allowNil: true,
  bagPenalty: true,
};

export const TRUMP: Suit = 'S';
export const NIL_POINTS = 100;
export const BAG_LIMIT = 10;
export const BAG_PENALTY = 100;

export type SpadesAction = { type: 'bid'; bid: number } | { type: 'play'; card: Card } | { type: 'nextRound' };

export interface Play {
  seat: number;
  card: Card;
}

export interface TeamRoundResult {
  /** Sum of the non-Nil bids (0 if both partners bid Nil). */
  contract: number;
  /** Tricks taken by the non-Nil partner(s). */
  contractTricks: number;
  made: boolean;
  /** +10 × bid when made, −10 × bid when set. */
  contractPoints: number;
  /** New bags this deal (overtricks + tricks taken by a Nil bidder); each scores 1. */
  bags: number;
  /** Nil results: one entry per Nil bidder on the team. */
  nils: { seat: number; made: boolean; points: number }[];
  /** −100 per 10 bags reached this deal. */
  bagPenalty: number;
  total: number;
  bagsAfter: number;
  scoreAfter: number;
}

export interface SpadesRoundSummary {
  round: number;
  bids: number[];
  tricks: number[];
  teams: [TeamRoundResult, TeamRoundResult];
}

export type SpadesPhase = 'bidding' | 'playing' | 'roundOver' | 'gameOver';

export interface SpadesState {
  config: SpadesConfig;
  seed: number;
  round: number;
  dealer: number;
  phase: SpadesPhase;
  hands: Card[][];
  turn: number;
  bids: (number | null)[];
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  spadesBroken: boolean;
  /** Team scores [team 0, team 1]. */
  scores: [number, number];
  /** Bags carried toward the next penalty, per team. */
  bags: [number, number];
  history: SpadesRoundSummary[];
  lastRound: SpadesRoundSummary | null;
  winnerTeam: number | null;
}

export const team = (seat: number) => seat % 2;
export const partner = (seat: number) => (seat + 2) % 4;
/** Clockwise: the player on the left. */
export const nextSeat = (seat: number) => (seat + 3) % 4;
const strength = (c: Card) => RANKS.indexOf(rankOf(c)); // 2 low … A high

// ───────────────────────── Rules helpers ─────────────────────────

export function beats(a: Card, b: Card): boolean {
  const at = suitOf(a) === TRUMP;
  const bt = suitOf(b) === TRUMP;
  if (at !== bt) return at;
  if (suitOf(a) !== suitOf(b)) return false; // off-suit discard never wins
  return strength(a) > strength(b);
}

export function winningIndex(plays: readonly Play[]): number {
  let best = 0;
  for (let i = 1; i < plays.length; i++) if (beats(plays[i].card, plays[best].card)) best = i;
  return best;
}

/**
 * Follow suit if able, otherwise any card. A spade may not be led until spades are
 * broken (a spade has been played), unless the leader holds nothing but spades.
 */
export function legalCards(hand: readonly Card[], trick: readonly Play[], spadesBroken: boolean): Card[] {
  if (trick.length === 0) {
    if (spadesBroken) return hand.slice();
    const nonSpades = hand.filter((c) => suitOf(c) !== TRUMP);
    return nonSpades.length ? nonSpades : hand.slice();
  }
  const led = suitOf(trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

export function tricksPerSeat(tricks: readonly { winner: number }[]): number[] {
  const n = [0, 0, 0, 0];
  tricks.forEach((t) => n[t.winner]++);
  return n;
}

/** Score one team's deal. `seats` are the two partners. */
export function scoreTeam(
  seats: readonly [number, number],
  bids: readonly number[],
  tricks: readonly number[],
  scoreBefore: number,
  bagsBefore: number,
  cfg: Pick<SpadesConfig, 'bagPenalty'>,
): TeamRoundResult {
  let contract = 0;
  let contractTricks = 0;
  let nilTricks = 0;
  const nils: TeamRoundResult['nils'] = [];
  for (const s of seats) {
    if (bids[s] === 0) {
      const made = tricks[s] === 0;
      nils.push({ seat: s, made, points: made ? NIL_POINTS : -NIL_POINTS });
      nilTricks += tricks[s]; // a failed Nil's tricks don't help the partner, but they are bags (pagat)
    } else {
      contract += bids[s];
      contractTricks += tricks[s];
    }
  }
  const made = contractTricks >= contract;
  const contractPoints = contract === 0 ? 0 : made ? 10 * contract : -10 * contract;
  const overtricks = contract > 0 && made ? contractTricks - contract : contract === 0 ? contractTricks : 0;
  const bags = overtricks + nilTricks;
  let bagsAfter = bagsBefore + bags;
  let bagPenalty = 0;
  if (cfg.bagPenalty) {
    while (bagsAfter >= BAG_LIMIT) {
      bagsAfter -= BAG_LIMIT;
      bagPenalty -= BAG_PENALTY;
    }
  }
  const nilPoints = nils.reduce((a, n) => a + n.points, 0);
  const total = contractPoints + bags + nilPoints + bagPenalty;
  return { contract, contractTricks, made, contractPoints, bags, nils, bagPenalty, total, bagsAfter, scoreAfter: scoreBefore + total };
}

/** First team at or above the target wins; both → the higher score; equal → play on. */
export function decideWinner(scores: readonly [number, number], target: number): number | null {
  const q0 = scores[0] >= target;
  const q1 = scores[1] >= target;
  if (!q0 && !q1) return null;
  if (q0 !== q1) return q0 ? 0 : 1;
  if (scores[0] === scores[1]) return null;
  return scores[0] > scores[1] ? 0 : 1;
}

// ───────────────────────── Setup ─────────────────────────

function deal(prev: SpadesState, dealer: number): SpadesState {
  const rng = createRng((prev.seed ^ Math.imul(prev.round + 1, 0x9e3779b1)) >>> 0);
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  // One card at a time, clockwise, starting with the player on the dealer's left (pagat, Bicycle).
  let seat = nextSeat(dealer);
  for (const c of deck) {
    hands[seat].push(c);
    seat = nextSeat(seat);
  }
  return {
    ...prev,
    dealer,
    phase: 'bidding',
    hands,
    turn: nextSeat(dealer),
    bids: [null, null, null, null],
    trick: [],
    tricks: [],
    spadesBroken: false,
  };
}

function init(config: Partial<SpadesConfig>, seed: number): SpadesState {
  const cfg = { ...DEFAULT_SPADES_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 1; // seat 0 (dealer's left) bids and leads first
  const blank: SpadesState = {
    config: cfg,
    seed: seed >>> 0,
    round: 0,
    dealer,
    phase: 'bidding',
    hands: [[], [], [], []],
    turn: nextSeat(dealer),
    bids: [null, null, null, null],
    trick: [],
    tricks: [],
    spadesBroken: false,
    scores: [0, 0],
    bags: [0, 0],
    history: [],
    lastRound: null,
    winnerTeam: null,
  };
  return deal(blank, dealer);
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: SpadesState, seat: number): SpadesAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'bidding': {
      const out: SpadesAction[] = [];
      for (let b = s.config.allowNil ? 0 : 1; b <= 13; b++) out.push({ type: 'bid', bid: b });
      return out;
    }
    case 'playing':
      return legalCards(s.hands[seat], s.trick, s.spadesBroken).map((card) => ({ type: 'play', card }));
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

function applyBid(s: SpadesState, seat: number, bid: number): SpadesState {
  const bids = s.bids.slice();
  bids[seat] = bid;
  // The dealer bids last; then the player on the dealer's left leads.
  if (seat !== s.dealer) return { ...s, bids, turn: nextSeat(seat) };
  return { ...s, bids, phase: 'playing', turn: nextSeat(s.dealer) };
}

function applyPlay(s: SpadesState, seat: number, card: Card): SpadesState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  const spadesBroken = s.spadesBroken || suitOf(card) === TRUMP;
  if (trick.length < 4) return { ...s, hands, trick, spadesBroken, turn: nextSeat(seat) };
  const winner = trick[winningIndex(trick)].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: SpadesState = { ...s, hands, trick: [], tricks, spadesBroken, turn: winner };
  return tricks.length === 13 ? finishRound(st) : st;
}

function finishRound(s: SpadesState): SpadesState {
  const tricks = tricksPerSeat(s.tricks);
  const bids = s.bids as number[];
  const teams: [TeamRoundResult, TeamRoundResult] = [
    scoreTeam([0, 2], bids, tricks, s.scores[0], s.bags[0], s.config),
    scoreTeam([1, 3], bids, tricks, s.scores[1], s.bags[1], s.config),
  ];
  const scores: [number, number] = [teams[0].scoreAfter, teams[1].scoreAfter];
  const bags: [number, number] = [teams[0].bagsAfter, teams[1].bagsAfter];
  const summary: SpadesRoundSummary = { round: s.round, bids, tricks, teams };
  const winnerTeam = decideWinner(scores, s.config.targetScore);
  return {
    ...s,
    scores,
    bags,
    history: [...s.history, summary],
    lastRound: summary,
    winnerTeam,
    phase: winnerTeam === null ? 'roundOver' : 'gameOver',
    turn: nextSeat(s.dealer), // the next dealer presses "Deal"
  };
}

function apply(s: SpadesState, seat: number, a: SpadesAction): SpadesState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'bid':
      return applyBid(s, seat, a.bid);
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, nextSeat(s.dealer));
  }
}

// ───────────────────────── View ─────────────────────────

export interface SpadesView {
  game: 'spades';
  seat: number;
  phase: SpadesPhase;
  round: number;
  dealer: number;
  turn: number;
  hand: Card[];
  handCounts: number[];
  bids: (number | null)[];
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricksWon: [number, number];
  seatTricks: number[];
  spadesBroken: boolean;
  scores: [number, number];
  bags: [number, number];
  history: SpadesRoundSummary[];
  lastRound: SpadesRoundSummary | null;
  winnerTeam: number | null;
  targetScore: number;
  bagPenalty: boolean;
  legal: SpadesAction[];
}

function view(s: SpadesState, seat: number): SpadesView {
  const seatTricks = tricksPerSeat(s.tricks);
  return {
    game: 'spades',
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
    spadesBroken: s.spadesBroken,
    scores: [s.scores[0], s.scores[1]],
    bags: [s.bags[0], s.bags[1]],
    history: s.history,
    lastRound: s.lastRound,
    winnerTeam: s.winnerTeam,
    targetScore: s.config.targetScore,
    bagPenalty: s.config.bagPenalty,
    legal: legalActions(s, seat),
  };
}

export const spadesEngine: GameEngine<SpadesState, SpadesAction, SpadesView, Partial<SpadesConfig>> = {
  id: 'spades',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
