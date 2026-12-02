import { buildDeck, rankOf, type Card, type Rank } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Shayeb (الشايب) — the Arab Old Maid. Rules: docs/rules/shayeb.md (Jawaker "El Shayeb Rules";
 * pagat "Old Maid" incl. the Turkish Papaz Kaçtı). Four players as individuals, seats 0–3 in play
 * order (anticlockwise: the turn passes to seat + 1, you draw from the previous seat still holding cards).
 */

export type ShayebScoring = 'placement' | 'penalty';

export interface ShayebConfig {
  /** placement = Jawaker 300/150/75/25 over `rounds`; penalty = pagat Papaz Kaçtı, a point to the Shayeb until `penaltyLimit`. */
  scoring: ShayebScoring;
  rounds: number;
  penaltyLimit: number;
  /** Throw everyone's pairs automatically (house rule; normally each player throws their own). */
  autoPairs: boolean;
  firstDealer?: number;
}

export const DEFAULT_SHAYEB_CONFIG: ShayebConfig = { scoring: 'placement', rounds: 5, penaltyLimit: 5, autoPairs: false };

export const PLAYERS = 4;
export const SHAYEB: Card = 'KH';
/** Points for going out 1st, 2nd, 3rd; the Shayeb gets SHAYEB_POINTS (Jawaker). */
export const PLACEMENT_POINTS = [300, 150, 75] as const;
export const SHAYEB_POINTS = 25;

/** The 49-card pack: K♠, K♦, K♣ removed. */
export const shayebDeck = (): Card[] => buildDeck().filter((c) => rankOf(c) !== 'K' || c === SHAYEB);

export type ShayebAction =
  | { type: 'throwPairs' }
  | { type: 'keep' }
  | { type: 'draw'; index: number }
  | { type: 'shuffle' }
  | { type: 'swap'; i: number; j: number }
  | { type: 'nextRound' };

/** Fanning your own cards: allowed any time, never someone's turn. */
export const isSideAction = (a: { type?: string }) => a?.type === 'shuffle' || a?.type === 'swap';

export type ShayebPhase = 'opening' | 'draw' | 'pairs' | 'roundOver' | 'gameOver';

export interface LastDraw {
  from: number;
  to: number;
  /** Position in the giver's fan the card was taken from. */
  index: number;
  card: Card;
  /** Counts every draw this game (drives animations). */
  n: number;
}

export interface LastThrow {
  seat: number;
  cards: Card[];
  n: number;
}

export interface ShayebRoundSummary {
  round: number;
  /** Seats in the order they went out. */
  order: number[];
  shayeb: number;
  /** Points (placement) or penalty points (penalty) scored this round, per seat. */
  points: number[];
  scoresAfter: number[];
}

export interface ShayebState {
  config: ShayebConfig;
  seed: Seed;
  round: number;
  dealer: number;
  phase: ShayebPhase;
  /** Each player's fan in the order they hold it (the order matters: the next player draws by position). */
  hands: Card[][];
  /** Opening: who has thrown (or kept) their pairs already. */
  opened: boolean[];
  turn: number;
  out: number[];
  discards: Card[];
  lastDraw: LastDraw | null;
  lastThrow: LastThrow | null;
  /** Number of random decisions taken (draw insertions, shuffles) — feeds the deterministic RNG. */
  nonce: number;
  draws: number;
  throws: number;
  scores: number[];
  history: ShayebRoundSummary[];
  lastRound: ShayebRoundSummary | null;
  winners: number[] | null;
}

const next = (seat: number) => (seat + 1) % PLAYERS;

// ───────────────────────── Pairs ─────────────────────────

/** Cards that form pairs in a hand (two per pair; three of a rank → one pair, four → two). */
export function pairCards(hand: readonly Card[]): Card[] {
  const byRank = new Map<Rank, Card[]>();
  for (const c of hand) byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
  const out: Card[] = [];
  for (const cards of byRank.values()) out.push(...cards.slice(0, cards.length - (cards.length % 2)));
  return out;
}

export const hasPairs = (hand: readonly Card[]) => pairCards(hand).length > 0;

const withCount = (s: ShayebState) => s.hands.filter((h) => h.length > 0).length;

/** The player you draw from: the nearest previous seat that still holds cards. */
export function giverOf(s: Pick<ShayebState, 'hands'>, seat: number): number | null {
  for (let k = 1; k < PLAYERS; k++) {
    const p = (seat - k + PLAYERS) % PLAYERS;
    if (s.hands[p].length) return p;
  }
  return null;
}

function rngFor(s: ShayebState) {
  return createRng(mixSeed(s.seed, Math.imul(s.round + 1, 0x9e3779b1), Math.imul(s.nonce + 1, 0x85ebca6b)));
}

function throwFor(s: ShayebState, seat: number): ShayebState {
  const cards = pairCards(s.hands[seat]);
  if (!cards.length) return s;
  const gone = new Set(cards);
  const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => !gone.has(c)) : h));
  const out = hands[seat].length === 0 && !s.out.includes(seat) ? [...s.out, seat] : s.out;
  return { ...s, hands, out, discards: [...s.discards, ...cards], throws: s.throws + 1, lastThrow: { seat, cards, n: s.throws + 1 } };
}

// ───────────────────────── Setup ─────────────────────────

function deal(prev: ShayebState, dealer: number): ShayebState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1)));
  const pack = shuffle(shayebDeck(), rng);
  const hands: Card[][] = Array.from({ length: PLAYERS }, () => []);
  // One at a time, anticlockwise from the dealer's right: that player gets the 49th card.
  pack.forEach((c, i) => hands[(dealer + 1 + i) % PLAYERS].push(c));
  let s: ShayebState = {
    ...prev,
    dealer,
    phase: 'opening',
    hands,
    opened: hands.map((h) => !hasPairs(h)),
    turn: next(dealer),
    out: [],
    discards: [],
    lastDraw: null,
    lastThrow: null,
  };
  if (s.config.autoPairs) {
    for (let k = 0; k < PLAYERS; k++) s = throwFor(s, (dealer + 1 + k) % PLAYERS);
    s = { ...s, opened: s.opened.map(() => true) };
  }
  return maybeStartPlay(s);
}

function init(config: Partial<ShayebConfig>, seed: Seed): ShayebState {
  const cfg: ShayebConfig = { ...DEFAULT_SHAYEB_CONFIG, ...config };
  const dealer = (cfg.firstDealer ?? PLAYERS - 1) % PLAYERS;
  const blank: ShayebState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    dealer,
    phase: 'opening',
    hands: Array.from({ length: PLAYERS }, () => []),
    opened: Array(PLAYERS).fill(false),
    turn: next(dealer),
    out: [],
    discards: [],
    lastDraw: null,
    lastThrow: null,
    nonce: 0,
    draws: 0,
    throws: 0,
    scores: Array(PLAYERS).fill(0),
    history: [],
    lastRound: null,
    winners: null,
  };
  return deal(blank, dealer);
}

/** Once everyone has thrown their opening pairs, the dealer's right draws first. */
function maybeStartPlay(s: ShayebState): ShayebState {
  if (!s.opened.every(Boolean)) return s;
  // Players emptied by the opening throw go out in turn order from the dealer's right.
  const outs = [...s.out].sort((a, b) => ((a - s.dealer - 1 + PLAYERS) % PLAYERS) - ((b - s.dealer - 1 + PLAYERS) % PLAYERS));
  s = { ...s, out: outs };
  if (withCount(s) <= 1) return finishRound(s);
  let turn = next(s.dealer);
  while (!s.hands[turn].length) turn = next(turn);
  return { ...s, phase: 'draw', turn };
}

/** End of a turn: the turn passes right to the next player still holding cards. */
function passTurn(s: ShayebState): ShayebState {
  if (withCount(s) <= 1) return finishRound(s);
  let turn = next(s.turn);
  while (!s.hands[turn].length) turn = next(turn);
  return { ...s, phase: 'draw', turn };
}

function finishRound(s: ShayebState): ShayebState {
  const shayeb = s.hands.findIndex((h) => h.includes(SHAYEB));
  const order = [...s.out, ...s.hands.map((_h, i) => i).filter((i) => i !== shayeb && !s.out.includes(i))];
  const points = Array(PLAYERS).fill(0);
  if (s.config.scoring === 'placement') {
    order.forEach((seat, i) => (points[seat] = PLACEMENT_POINTS[i] ?? 0));
    points[shayeb] = SHAYEB_POINTS;
  } else points[shayeb] = 1;
  const scores = s.scores.map((v, i) => v + points[i]);
  const summary: ShayebRoundSummary = { round: s.round, order, shayeb, points, scoresAfter: scores };
  let winners: number[] | null = null;
  if (s.config.scoring === 'placement') {
    if (s.round + 1 >= s.config.rounds) {
      const best = Math.max(...scores);
      winners = scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
    }
  } else if (scores.some((v) => v >= s.config.penaltyLimit)) {
    const least = Math.min(...scores);
    winners = scores.map((v, i) => (v === least ? i : -1)).filter((i) => i >= 0);
  }
  return {
    ...s,
    scores,
    history: [...s.history, summary],
    lastRound: summary,
    winners,
    phase: winners ? 'gameOver' : 'roundOver',
    turn: next(s.dealer), // the next dealer presses "Deal"
  };
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: ShayebState, seat: number): ShayebAction[] {
  const side: ShayebAction[] = s.hands[seat]?.length > 1 && ['opening', 'draw', 'pairs'].includes(s.phase) ? [{ type: 'shuffle' }] : [];
  switch (s.phase) {
    case 'opening':
      return s.opened[seat] ? side : [{ type: 'throwPairs' }, { type: 'keep' }, ...side];
    case 'draw': {
      if (s.turn !== seat) return side;
      const g = giverOf(s, seat);
      const n = g === null ? 0 : s.hands[g].length;
      return [...Array.from({ length: n }, (_x, index) => ({ type: 'draw' as const, index })), ...side];
    }
    case 'pairs':
      return s.turn === seat ? [{ type: 'throwPairs' }, { type: 'keep' }, ...side] : side;
    case 'roundOver':
      return s.turn === seat ? [{ type: 'nextRound' }] : [];
    case 'gameOver':
      return [];
  }
}

function applyDraw(s: ShayebState, seat: number, index: number): ShayebState {
  const g = giverOf(s, seat)!;
  const card = s.hands[g][index];
  const rng = rngFor(s);
  const mine = s.hands[seat].slice();
  // The drawn card goes into a random place in your fan.
  mine.splice(Math.floor(rng() * (mine.length + 1)), 0, card);
  const hands = s.hands.map((h, i) => (i === g ? h.filter((_c, k) => k !== index) : i === seat ? mine : h));
  const out = hands[g].length === 0 ? [...s.out, g] : s.out;
  let st: ShayebState = {
    ...s,
    hands,
    out,
    nonce: s.nonce + 1,
    draws: s.draws + 1,
    lastDraw: { from: g, to: seat, index, card, n: s.draws + 1 },
  };
  if (!hasPairs(mine)) return passTurn(st);
  if (st.config.autoPairs) return passTurn(throwFor(st, seat));
  st = { ...st, phase: 'pairs' };
  return st;
}

function apply(s: ShayebState, seat: number, a: ShayebAction): ShayebState {
  if (a?.type === 'swap') {
    const h = s.hands[seat];
    const ok = ['opening', 'draw', 'pairs'].includes(s.phase) && [a.i, a.j].every((x) => Number.isInteger(x) && x >= 0 && x < (h?.length ?? 0)) && a.i !== a.j;
    if (!ok) throw new IllegalActionError(`Illegal swap for seat ${seat}`);
    const hand = h.slice();
    [hand[a.i], hand[a.j]] = [hand[a.j], hand[a.i]];
    return { ...s, hands: s.hands.map((x, i) => (i === seat ? hand : x)) };
  }
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'shuffle': {
      const hand = shuffle(s.hands[seat], rngFor(s));
      return { ...s, nonce: s.nonce + 1, hands: s.hands.map((x, i) => (i === seat ? hand : x)) };
    }
    case 'throwPairs':
    case 'keep': {
      const st = a.type === 'throwPairs' ? throwFor(s, seat) : s;
      if (s.phase === 'opening') return maybeStartPlay({ ...st, opened: st.opened.map((v, i) => v || i === seat) });
      return passTurn(st);
    }
    case 'draw':
      return applyDraw(s, seat, a.index);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, next(s.dealer)); // the deal passes to the right
  }
}

function pendingSeats(s: ShayebState): number[] {
  switch (s.phase) {
    case 'opening':
      return s.opened.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    case 'gameOver':
      return [];
    default:
      return [s.turn];
  }
}

// ───────────────────────── View ─────────────────────────

export interface ShayebView {
  game: 'shayeb';
  seat: number;
  phase: ShayebPhase;
  round: number;
  dealer: number;
  turn: number;
  /** My fan, in my order. */
  hand: Card[];
  handCounts: number[];
  opened: boolean[];
  /** Who I draw from on my turn (null when it isn't my draw). */
  giver: number | null;
  out: number[];
  discardCount: number;
  /** Most recent pairs thrown (face up for everyone). */
  lastThrow: LastThrow | null;
  /** The last draw; the card is shown only to the two players involved. */
  lastDraw: (Omit<LastDraw, 'card'> & { card: Card | null }) | null;
  /** Pairs in my hand right now. */
  myPairs: Card[];
  scores: number[];
  history: ShayebRoundSummary[];
  lastRound: ShayebRoundSummary | null;
  winners: number[] | null;
  scoring: ShayebScoring;
  rounds: number;
  penaltyLimit: number;
  autoPairs: boolean;
  legal: ShayebAction[];
}

function view(s: ShayebState, seat: number): ShayebView {
  const ld = s.lastDraw;
  return {
    game: 'shayeb',
    seat,
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    opened: s.opened.slice(),
    giver: s.phase === 'draw' && s.turn === seat ? giverOf(s, seat) : null,
    out: s.out.slice(),
    discardCount: s.discards.length,
    lastThrow: s.lastThrow,
    lastDraw: ld ? { ...ld, card: ld.from === seat || ld.to === seat ? ld.card : null } : null,
    myPairs: pairCards(s.hands[seat]),
    scores: s.scores.slice(),
    history: s.history,
    lastRound: s.lastRound,
    winners: s.winners,
    scoring: s.config.scoring,
    rounds: s.config.rounds,
    penaltyLimit: s.config.penaltyLimit,
    autoPairs: s.config.autoPairs,
    legal: legalActions(s, seat),
  };
}

export const shayebEngine: GameEngine<ShayebState, ShayebAction, ShayebView, Partial<ShayebConfig>> & {
  isSideAction: (a: { type?: string }) => boolean;
} = {
  id: 'shayeb',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats,
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
  isSideAction,
};
