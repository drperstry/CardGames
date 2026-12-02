import { buildDeck, rankOf, removeCard, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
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
 *
 * Two players (pagat + jahanshiri.ir agree): seats 0 and 1, each their own side. The dealer gives
 * five cards each; the Hakem names trump from their five, then the Hakem discards 3 and the other
 * player 2 face down. Then, Hakem first, each turn a player looks at the top card of the stock:
 * keep it and discard the next one, or discard it and keep the next one — until the stock is gone
 * and both hold 13. Play and scoring as with four, first to 7 tricks.
 */

export interface HokmConfig {
  /** Points to win the match: 7 (pagat), or 3 / 5 for a quick match. */
  targetScore: number;
  /** 4 (partnerships) or 2 (head to head, with discards and a draw from the stock). */
  players: 2 | 4;
  /** Tests only: skip the face-up ace draw and start with this Hakem. */
  firstHakem?: number;
}

export const DEFAULT_HOKM_CONFIG: HokmConfig = { targetScore: 7, players: 4 };

/** Two-player game: cards in the first deal and how many each player discards (Hakem first). */
export const TWO_DEAL = 5;
export const TWO_DISCARD = { hakem: 3, other: 2 } as const;

export const TRICKS_TO_WIN = 7;
/** Cards in each packet of the deal (Hakem first, anticlockwise). */
export const PACKETS = [5, 4, 4] as const;

export type HokmAction =
  | { type: 'trump'; suit: Suit }
  | { type: 'discard'; cards: Card[] }
  /** Two players: keep the top card of the stock (the next one is discarded), or discard it and keep the next. */
  | { type: 'draw'; keep: boolean }
  | { type: 'play'; card: Card }
  | { type: 'nextRound' };

/** One turn of the two-player draw. Everyone sees which card was kept; only the drawer sees the cards. */
export interface DrawTurn {
  seat: number;
  keptFirst: boolean;
  kept: Card;
  thrown: Card;
}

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

export type HokmPhase = 'trump' | 'discard' | 'draw' | 'playing' | 'handOver' | 'gameOver';

export interface HokmState {
  config: HokmConfig;
  seed: Seed;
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
  /** Two players: the face-down stock (top = index 0). Empty with four. */
  stock: Card[];
  /** Two players: each seat's face-down discards (hidden from the other player). */
  discards: Card[][];
  /** Two players: seats that have made their opening discard this hand. */
  discarded: boolean[];
  /** Two players: the last draw turn. */
  lastDraw: DrawTurn | null;
}

export const team = (seat: number) => seat % 2;
export const playerCount = (cfg: Pick<HokmConfig, 'players'>) => (cfg.players === 2 ? 2 : 4);
const nextOf = (n: number, seat: number) => (seat + 1) % n;
/** The player to a seat's left (play goes anticlockwise, i.e. to the right). With two: the other player. */
export const leftOf = (seat: number, n = 4) => (seat + n - 1) % n;
/** Cards a seat throws in the two-player opening discard. */
export const discardNeed = (s: Pick<HokmState, 'hakem'>, seat: number) => (seat === s.hakem ? TWO_DISCARD.hakem : TWO_DISCARD.other);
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
export function drawForHakem(seed: Seed, players = 4): Play[] {
  const deck = shuffle(buildDeck(), createRng(mixSeed(seed, 0x5bd1e995)));
  const out: Play[] = [];
  for (let i = 0; i < deck.length; i++) {
    out.push({ seat: i % players, card: deck[i] });
    if (rankOf(deck[i]) === 'A') break;
  }
  return out;
}

// ───────────────────────── Setup ─────────────────────────

/** Shuffle and deal 5-4-4 starting with the Hakem (the dealer's right), anticlockwise. */
function deal(prev: HokmState, hakem: number): HokmState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1)));
  const deck = shuffle(buildDeck(), rng);
  const n = playerCount(prev.config);
  const fresh = {
    hakem,
    dealer: leftOf(hakem, n),
    phase: 'trump' as const,
    turn: hakem,
    trump: null,
    trick: [],
    tricks: [],
    discards: Array.from({ length: n }, () => []),
    discarded: Array.from({ length: n }, () => false),
    lastDraw: null,
  };
  if (n === 2) {
    // Five to the Hakem, five to the dealer; the rest is the stock.
    const hands: Card[][] = [[], []];
    hands[hakem] = deck.slice(0, TWO_DEAL);
    hands[1 - hakem] = deck.slice(TWO_DEAL, 2 * TWO_DEAL);
    return { ...prev, ...fresh, hands, stock: deck.slice(2 * TWO_DEAL) };
  }
  const hands: Card[][] = [[], [], [], []];
  let i = 0;
  for (const n of PACKETS) {
    for (let k = 0; k < 4; k++) {
      const seat = (hakem + k) % 4;
      hands[seat].push(...deck.slice(i, i + n));
      i += n;
    }
  }
  return { ...prev, ...fresh, hands, stock: [] };
}

function init(config: Partial<HokmConfig>, seed: Seed): HokmState {
  const cfg = { ...DEFAULT_HOKM_CONFIG, ...config };
  cfg.players = playerCount(cfg);
  const n = cfg.players;
  const aceDraw = cfg.firstHakem === undefined ? drawForHakem(normSeed(seed), n) : [];
  const hakem = cfg.firstHakem ?? aceDraw[aceDraw.length - 1].seat;
  const blank: HokmState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    hakem,
    dealer: leftOf(hakem, n),
    phase: 'trump',
    hands: Array.from({ length: n }, () => []),
    turn: hakem,
    trump: null,
    trick: [],
    tricks: [],
    scores: [0, 0],
    history: [],
    lastHand: null,
    winnerTeam: null,
    aceDraw,
    stock: [],
    discards: [],
    discarded: [],
    lastDraw: null,
  };
  return deal(blank, hakem);
}

// ───────────────────────── Actions ─────────────────────────

/** Every way to choose `k` cards from `cards` (in hand order). */
function combos(cards: readonly Card[], k: number): Card[][] {
  if (k === 0) return [[]];
  if (cards.length < k) return [];
  const [first, ...rest] = cards;
  return [...combos(rest, k - 1).map((c) => [first, ...c]), ...combos(rest, k)];
}

function pendingSeats(s: HokmState): number[] {
  if (s.phase === 'gameOver') return [];
  // The two-player opening discard is simultaneous (both discard face down).
  if (s.phase === 'discard') return s.discarded.flatMap((d, seat) => (d ? [] : [seat]));
  return [s.turn];
}

function legalActions(s: HokmState, seat: number): HokmAction[] {
  if (s.phase === 'discard') {
    if (s.discarded[seat] !== false) return [];
    return combos(s.hands[seat], discardNeed(s, seat)).map((cards) => ({ type: 'discard' as const, cards }));
  }
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'trump':
      return SUITS.map((suit) => ({ type: 'trump' as const, suit }));
    case 'draw':
      return [
        { type: 'draw', keep: true },
        { type: 'draw', keep: false },
      ];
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
  const n = playerCount(s.config);
  const trick = [...s.trick, { seat, card }];
  if (trick.length < n) return { ...s, hands, trick, turn: nextOf(n, seat) };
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
  const n = playerCount(s.config);
  const nextHakem = r.winnerTeam === team(s.hakem) ? s.hakem : nextOf(n, s.hakem);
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
    turn: leftOf(nextHakem, n), // the next dealer presses "Deal"
  };
}

function applyDiscard(s: HokmState, seat: number, cards: Card[]): HokmState {
  const need = discardNeed(s, seat);
  const hand = s.hands[seat];
  if (cards.length !== need || new Set(cards).size !== need || !cards.every((c) => hand.includes(c))) {
    throw new IllegalActionError(`Seat ${seat} must discard ${need} different cards from their hand`);
  }
  const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => !cards.includes(c)) : h));
  const discards = s.discards.map((d, i) => (i === seat ? [...d, ...cards] : d));
  const discarded = s.discarded.map((d, i) => d || i === seat);
  const done = discarded.every(Boolean);
  return { ...s, hands, discards, discarded, phase: done ? 'draw' : 'discard', turn: s.hakem };
}

function applyDraw(s: HokmState, seat: number, keep: boolean): HokmState {
  const [top, second] = s.stock;
  const kept = keep ? top : second;
  const thrown = keep ? second : top;
  const hands = s.hands.map((h, i) => (i === seat ? [...h, kept] : h));
  const discards = s.discards.map((d, i) => (i === seat ? [...d, thrown] : d));
  const stock = s.stock.slice(2);
  const lastDraw: DrawTurn = { seat, keptFirst: keep, kept, thrown };
  // Stock gone (both hold 13): the Hakem leads the first trick.
  if (!stock.length) return { ...s, hands, discards, stock, lastDraw, phase: 'playing', turn: s.hakem };
  return { ...s, hands, discards, stock, lastDraw, turn: 1 - seat };
}

function apply(s: HokmState, seat: number, a: HokmAction): HokmState {
  // A discard is a set: any order of the same cards is the same action.
  if (a?.type === 'discard') {
    if (s.phase !== 'discard' || s.discarded[seat] !== false || !Array.isArray(a.cards)) {
      throw new IllegalActionError(`Illegal discard for seat ${seat} in ${s.phase}`);
    }
    return applyDiscard(s, seat, a.cards);
  }
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'trump':
      // Two players: both discard next. Four: the rest of the deal follows; the Hakem leads.
      if (playerCount(s.config) === 2) return { ...s, trump: a.suit, phase: 'discard', turn: seat };
      return { ...s, trump: a.suit, phase: 'playing', turn: seat };
    case 'draw':
      return applyDraw(s, seat, a.keep);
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
  /** 4, or 2 head to head. */
  players: number;
  /** Two players: cards left in the stock. */
  stockCount: number;
  /** Two players, your draw turn: the top card of the stock (only you see it). */
  peek: Card | null;
  /** Two players: how many cards you still have to discard (0 when done or not that phase). */
  discardNeed: number;
  /** Two players: whether each seat has made the opening discard. */
  discarded: boolean[];
  /** Two players: your own face-down discards (you may remember them). */
  myDiscards: Card[];
  /** Two players: the last draw turn; `kept`/`thrown` only when it was yours. */
  lastDraw: { seat: number; keptFirst: boolean; kept: Card | null; thrown: Card | null } | null;
}

/** Cards a seat physically holds now (the deal pauses after the Hakem's first packet). */
function held(s: HokmState, seat: number): Card[] {
  if (s.phase !== 'trump' || playerCount(s.config) === 2) return s.hands[seat];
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
    handCounts: s.hands.map((_h, i) => held(s, i).length),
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
    players: playerCount(s.config),
    stockCount: s.stock.length,
    peek: s.phase === 'draw' && s.turn === seat ? s.stock[0] : null,
    discardNeed: s.phase === 'discard' && s.discarded[seat] === false ? discardNeed(s, seat) : 0,
    discarded: s.discarded.slice(),
    myDiscards: (s.discards[seat] ?? []).slice(),
    lastDraw: s.lastDraw
      ? {
          seat: s.lastDraw.seat,
          keptFirst: s.lastDraw.keptFirst,
          kept: s.lastDraw.seat === seat ? s.lastDraw.kept : null,
          thrown: s.lastDraw.seat === seat ? s.lastDraw.thrown : null,
        }
      : null,
  };
}

export const hokmEngine: GameEngine<HokmState, HokmAction, HokmView, Partial<HokmConfig>> = {
  id: 'hokm',
  minPlayers: 2,
  maxPlayers: 4,
  init,
  pendingSeats,
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
