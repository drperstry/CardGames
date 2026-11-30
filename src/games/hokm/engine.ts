import { buildDeck, rankOf, removeCard, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, shuffle } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Hokm (حكم) — Persian / Gulf partnership trick-taking game.
 * Rules: docs/rules/hokm.md (pagat + jahanshiri.ir agree on the four-player game).
 * Seats 0–3 in play order (anticlockwise); partners sit opposite; team = seat % 2.
 *
 * - The first Hakem is whoever gets the first ace when cards are dealt face up one at a time.
 * - The player to the Hakem's left deals 5-4-4, Hakem first; the Hakem names trump from
 *   their first five cards before anyone else receives cards, then leads.
 * - Follow suit if you can, otherwise play anything. The hand ends as soon as a side has
 *   7 tricks: 1 point; all of the first 7 (kot) 2 points, or 3 if the Hakem's side was kotted.
 * - Hakem's side wins: same Hakem, same dealer. Otherwise the Hakem deals and the player to
 *   their right becomes Hakem. First side to 7 points wins.
 */

export interface HokmConfig {
  /** Points to win the match: 7 (pagat), or 3 / 5 for a quick match. */
  targetScore: number;
  /** Tests only: skip the face-up ace draw and start with this Hakem. */
  firstHakem?: number;
}

export const DEFAULT_HOKM_CONFIG: HokmConfig = { targetScore: 7 };

export const TRICKS_TO_WIN = 7;
/** Cards in each packet of the deal (Hakem first, anticlockwise). */
export const PACKETS = [5, 4, 4] as const;

export type HokmAction = { type: 'trump'; suit: Suit } | { type: 'play'; card: Card } | { type: 'nextRound' };

export interface Play {
  seat: number;
  card: Card;
}

export type HandResult = 'win' | 'kot' | 'hakemKot';

export interface HokmHandSummary {
  round: number;
  hakem: number;
  dealer: number;
  trump: Suit;
  tricks: [number, number];
  winnerTeam: number;
  result: HandResult;
  points: number;
  awarded: [number, number];
  scoresAfter: [number, number];
  /** Who is Hakem in the next hand (unchanged when the Hakem's side won). */
  nextHakem: number;
}

export type HokmPhase = 'trump' | 'playing' | 'handOver' | 'gameOver';

export interface HokmState {
  config: HokmConfig;
  seed: number;
  round: number;
  hakem: number;
  dealer: number;
  phase: HokmPhase;
  /** Full hands in deal order; during `trump` only the Hakem's first packet has been dealt. */
  hands: Card[][];
  turn: number;
  trump: Suit | null;
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  scores: [number, number];
  history: HokmHandSummary[];
  lastHand: HokmHandSummary | null;
  winnerTeam: number | null;
  /** The face-up cards dealt to find the first Hakem (ends with the first ace). */
  aceDraw: Play[];
}

export const team = (seat: number) => seat % 2;
const next = (seat: number) => (seat + 1) % 4;
/** The player to a seat's left (play goes anticlockwise, i.e. to the right). */
export const leftOf = (seat: number) => (seat + 3) % 4;
const strength = (c: Card) => RANKS.indexOf(rankOf(c)); // 2 low … A high

// ───────────────────────── Rules helpers ─────────────────────────

export function beats(a: Card, b: Card, led: Suit, trump: Suit | null): boolean {
  const at = suitOf(a) === trump;
  const bt = suitOf(b) === trump;
  if (at !== bt) return at;
  if (suitOf(a) !== suitOf(b)) return suitOf(a) === led && suitOf(b) !== led;
  return strength(a) > strength(b);
}

export function winningIndex(plays: readonly Play[], trump: Suit | null): number {
  const led = suitOf(plays[0].card);
  let best = 0;
  for (let i = 1; i < plays.length; i++) if (beats(plays[i].card, plays[best].card, led, trump)) best = i;
  return best;
}

/** Follow suit if able; otherwise any card (no obligation to trump). */
export function legalCards(hand: readonly Card[], trick: readonly Play[]): Card[] {
  if (trick.length === 0) return hand.slice();
  const led = suitOf(trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

/** Points for a finished hand (pagat): 1, kot 2, Hakem kotted 3. */
export function scoreHokmHand(tricks: [number, number], hakemTeam: number): { winnerTeam: number; result: HandResult; points: number } {
  const winnerTeam = tricks[0] >= TRICKS_TO_WIN ? 0 : 1;
  if (tricks[1 - winnerTeam] > 0) return { winnerTeam, result: 'win', points: 1 };
  return winnerTeam === hakemTeam ? { winnerTeam, result: 'kot', points: 2 } : { winnerTeam, result: 'hakemKot', points: 3 };
}

/** Deal face-up cards one at a time anticlockwise from seat 0 until the first ace. */
export function drawForHakem(seed: number): Play[] {
  const deck = shuffle(buildDeck(), createRng((seed ^ 0x5bd1e995) >>> 0));
  const out: Play[] = [];
  for (let i = 0; i < deck.length; i++) {
    out.push({ seat: i % 4, card: deck[i] });
    if (rankOf(deck[i]) === 'A') break;
  }
  return out;
}

// ───────────────────────── Setup ─────────────────────────

/** Shuffle and deal 5-4-4 starting with the Hakem (the dealer's right), anticlockwise. */
function deal(prev: HokmState, hakem: number): HokmState {
  const rng = createRng((prev.seed ^ Math.imul(prev.round + 1, 0x9e3779b1)) >>> 0);
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  let i = 0;
  for (const n of PACKETS) {
    for (let k = 0; k < 4; k++) {
      const seat = (hakem + k) % 4;
      hands[seat].push(...deck.slice(i, i + n));
      i += n;
    }
  }
  return {
    ...prev,
    hakem,
    dealer: leftOf(hakem),
    phase: 'trump',
    hands,
    turn: hakem,
    trump: null,
    trick: [],
    tricks: [],
  };
}

function init(config: Partial<HokmConfig>, seed: number): HokmState {
  const cfg = { ...DEFAULT_HOKM_CONFIG, ...config };
  const aceDraw = cfg.firstHakem === undefined ? drawForHakem(seed >>> 0) : [];
  const hakem = cfg.firstHakem ?? aceDraw[aceDraw.length - 1].seat;
  const blank: HokmState = {
    config: cfg,
    seed: seed >>> 0,
    round: 0,
    hakem,
    dealer: leftOf(hakem),
    phase: 'trump',
    hands: [[], [], [], []],
    turn: hakem,
    trump: null,
    trick: [],
    tricks: [],
    scores: [0, 0],
    history: [],
    lastHand: null,
    winnerTeam: null,
    aceDraw,
  };
  return deal(blank, hakem);
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: HokmState, seat: number): HokmAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'trump':
      return SUITS.map((suit) => ({ type: 'trump' as const, suit }));
    case 'playing':
      return legalCards(s.hands[seat], s.trick).map((card) => ({ type: 'play' as const, card }));
    case 'handOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

export const tricksWon = (s: Pick<HokmState, 'tricks'>): [number, number] => {
  const n: [number, number] = [0, 0];
  s.tricks.forEach((t) => n[team(t.winner)]++);
  return n;
};

function applyPlay(s: HokmState, seat: number, card: Card): HokmState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: next(seat) };
  const winner = trick[winningIndex(trick, s.trump)].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: HokmState = { ...s, hands, trick: [], tricks, turn: winner };
  const won = tricksWon(st);
  return won[0] >= TRICKS_TO_WIN || won[1] >= TRICKS_TO_WIN ? finishHand(st, won) : st;
}

function finishHand(s: HokmState, tricks: [number, number]): HokmState {
  const r = scoreHokmHand(tricks, team(s.hakem));
  const awarded: [number, number] = [0, 0];
  awarded[r.winnerTeam] = r.points;
  const scores: [number, number] = [s.scores[0] + awarded[0], s.scores[1] + awarded[1]];
  // Hakem's side won: the Hakem stays. Otherwise the player to the Hakem's right takes over.
  const nextHakem = r.winnerTeam === team(s.hakem) ? s.hakem : next(s.hakem);
  const summary: HokmHandSummary = {
    round: s.round,
    hakem: s.hakem,
    dealer: s.dealer,
    trump: s.trump!,
    tricks,
    ...r,
    awarded,
    scoresAfter: scores,
    nextHakem,
  };
  const over = scores[r.winnerTeam] >= s.config.targetScore;
  return {
    ...s,
    scores,
    history: [...s.history, summary],
    lastHand: summary,
    winnerTeam: over ? r.winnerTeam : null,
    phase: over ? 'gameOver' : 'handOver',
    turn: leftOf(nextHakem), // the next dealer presses "Deal"
  };
}

function apply(s: HokmState, seat: number, a: HokmAction): HokmState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'trump':
      // The rest of the deal follows; the Hakem leads the first trick.
      return { ...s, trump: a.suit, phase: 'playing', turn: seat };
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, s.lastHand!.nextHakem);
  }
}

// ───────────────────────── View ─────────────────────────

export interface HokmView {
  game: 'hokm';
  seat: number;
  phase: HokmPhase;
  round: number;
  hakem: number;
  dealer: number;
  turn: number;
  /** Your cards. While the Hakem chooses trump only the Hakem holds cards (their first five). */
  hand: Card[];
  handCounts: number[];
  trump: Suit | null;
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricksWon: [number, number];
  scores: [number, number];
  history: HokmHandSummary[];
  lastHand: HokmHandSummary | null;
  winnerTeam: number | null;
  targetScore: number;
  aceDraw: Play[];
  legal: HokmAction[];
}

/** Cards a seat physically holds now (the deal pauses after the Hakem's first packet). */
function held(s: HokmState, seat: number): Card[] {
  if (s.phase !== 'trump') return s.hands[seat];
  return seat === s.hakem ? s.hands[seat].slice(0, PACKETS[0]) : [];
}

function view(s: HokmState, seat: number): HokmView {
  return {
    game: 'hokm',
    seat,
    phase: s.phase,
    round: s.round,
    hakem: s.hakem,
    dealer: s.dealer,
    turn: s.turn,
    hand: held(s, seat).slice(),
    handCounts: [0, 1, 2, 3].map((i) => held(s, i).length),
    trump: s.trump,
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksWon: tricksWon(s),
    scores: s.scores,
    history: s.history,
    lastHand: s.lastHand,
    winnerTeam: s.winnerTeam,
    targetScore: s.config.targetScore,
    aceDraw: s.aceDraw,
    legal: legalActions(s, seat),
  };
}

export const hokmEngine: GameEngine<HokmState, HokmAction, HokmView, Partial<HokmConfig>> = {
  id: 'hokm',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
