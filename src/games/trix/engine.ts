import { buildDeck, rankOf, removeCard, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Trix (تركس) — "Kingdoms". Four kingdoms × five contracts = 20 deals.
 * Rules: docs/rules/trix.md (pagat "Trex" + Jawaker). Seats 0–3 in play order (anticlockwise).
 */

export type Contract = 'king' | 'queens' | 'diamonds' | 'ltoosh' | 'trix' | 'complex';
/** The five contracts of a classic kingdom. */
export const CONTRACTS: readonly Contract[] = ['king', 'queens', 'diamonds', 'ltoosh', 'trix'];
/** Trix Complex (Jawaker): each kingdom is one Complex deal (all four penalties at once) and one Trix deal. */
export const COMPLEX_CONTRACTS: readonly Contract[] = ['complex', 'trix'];

export function contractsFor(cfg: Pick<TrixConfig, 'complex'>): readonly Contract[] {
  return cfg.complex ? COMPLEX_CONTRACTS : CONTRACTS;
}

export interface TrixConfig {
  /** Partners opposite; the team total decides the winner (scores are still kept per player). */
  partners: boolean;
  /** Allow exposing (doubling) the K♥ / queens before the first lead. */
  allowDoubling: boolean;
  /** K♥ contract: hearts may not be led unless the leader holds only hearts (pagat). */
  restrictHeartLead: boolean;
  /** Match length: 1–4 kingdoms of five deals (4 = the full 20-deal game). */
  kingdoms: number;
  /** Trix Complex: kingdoms of two deals — Complex (K♥, queens, diamonds and tricks all count) and Trix. */
  complex: boolean;
  /** pagat: when Trix is chosen, a player with four 2s (or three 2s + the 3 of the fourth suit) may demand a redeal. */
  fourTwosThrowIn: boolean;
  /** pagat: in King / Queens / Diamonds, a player who can't follow suit must discard a penalty card if they hold one. */
  forcedDiscard: boolean;
  firstDealer?: number;
}

export const DEFAULT_TRIX_CONFIG: TrixConfig = {
  partners: false,
  allowDoubling: true,
  restrictHeartLead: true,
  kingdoms: 4,
  complex: false,
  fourTwosThrowIn: false,
  forcedDiscard: false,
};

export const POINTS = {
  king: 75,
  queen: 25,
  diamond: 10,
  trick: 15,
  trix: [200, 150, 100, 50] as const,
};

export type TrixAction =
  | { type: 'choose'; contract: Contract }
  | { type: 'double'; card: Card }
  | { type: 'doneDoubling' }
  | { type: 'play'; card: Card }
  | { type: 'pass' }
  | { type: 'throwIn' }
  | { type: 'keepHand' }
  | { type: 'nextDeal' };

export interface Play {
  seat: number;
  card: Card;
}

/** Trix layout per suit: lowest and highest rank index played (J is the starting card). */
export type Layout = Record<Suit, { low: number; high: number } | null>;

export interface DealSummary {
  deal: number;
  owner: number;
  contract: Contract;
  points: number[]; // per seat, this deal
  doubled: Card[];
  finishOrder?: number[];
  scoresAfter: number[];
}

/** The deal history split into kingdoms (consecutive deals with the same owner), in play order. */
export function kingdomsOf(history: readonly DealSummary[]): DealSummary[][] {
  const out: DealSummary[][] = [];
  for (const d of history) {
    const last = out[out.length - 1];
    if (last && last[0].owner === d.owner) last.push(d);
    else out.push([d]);
  }
  return out;
}

export type TrixPhase = 'choose' | 'throwIn' | 'doubling' | 'playing' | 'dealOver' | 'gameOver';

export interface TrixState {
  config: TrixConfig;
  seed: Seed;
  /** 0–19 */
  deal: number;
  /** Seat that owns the current kingdom (and deals / chooses / leads). */
  owner: number;
  firstOwner: number;
  /** Contracts already played in each seat's kingdom. */
  used: Contract[][];
  phase: TrixPhase;
  contract: Contract | null;
  hands: Card[][];
  turn: number;
  doubled: { card: Card; seat: number }[];
  doublingQueue: number[];
  /** Seats that may still demand a throw-in (Trix chosen, four 2s). */
  throwInQueue: number[];
  /** Redeals of the current deal (mixed into the shuffle). */
  redeals: number;
  /** Who demanded the last throw-in of this deal (shown to everyone), or null. */
  thrownInBy: number | null;
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  /** Penalty cards taken so far this deal, per seat. */
  taken: Card[][];
  layout: Layout;
  finishOrder: number[];
  points: number[]; // this deal
  scores: number[];
  history: DealSummary[];
  lastDeal: DealSummary | null;
  winners: number[] | null;
}

const RANK_IDX = (c: Card) => RANKS.indexOf(rankOf(c)); // 2=0 … A=12
const J_IDX = RANKS.indexOf('J');
const next = (s: number) => (s + 1) % 4;
export const KING_OF_HEARTS: Card = 'KH';
const isQueen = (c: Card) => rankOf(c) === 'Q';

// ───────────────────────── Rules helpers ─────────────────────────

export function trickWinner(plays: readonly Play[]): number {
  const led = suitOf(plays[0].card);
  let best = plays[0];
  for (const p of plays) if (suitOf(p.card) === led && RANK_IDX(p.card) > RANK_IDX(best.card)) best = p;
  return best.seat;
}

export function legalTrickCards(hand: readonly Card[], trick: readonly Play[], contract: Contract, restrictHeartLead: boolean, forcedDiscard = false): Card[] {
  if (trick.length === 0) {
    if (contract === 'king' && restrictHeartLead) {
      const nonHearts = hand.filter((c) => suitOf(c) !== 'H');
      return nonHearts.length ? nonHearts : hand.slice();
    }
    return hand.slice();
  }
  const led = suitOf(trick[0].card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) return follow;
  // pagat variation: void in the led suit in King / Queens / Diamonds → you must discard a penalty card if you hold one.
  if (forcedDiscard && (contract === 'king' || contract === 'queens' || contract === 'diamonds')) {
    const penalties = hand.filter((c) => isPenalty(contract, c));
    if (penalties.length) return penalties;
  }
  return hand.slice();
}

export function legalTrixCards(hand: readonly Card[], layout: Layout): Card[] {
  return hand.filter((c) => {
    const l = layout[suitOf(c)];
    const r = RANK_IDX(c);
    if (r === J_IDX) return true;
    return !!l && (r === l.high + 1 || r === l.low - 1);
  });
}

const emptyLayout = (): Layout => ({ S: null, H: null, D: null, C: null });

/** Is the deal finished early (all penalty cards gone)? */
function penaltiesGone(contract: Contract, tricks: TrixState['tricks']): boolean {
  const cards = tricks.flatMap((t) => t.plays.map((p) => p.card));
  if (contract === 'king') return cards.includes(KING_OF_HEARTS);
  if (contract === 'queens') return cards.filter(isQueen).length === 4;
  if (contract === 'diamonds') return cards.filter((c) => suitOf(c) === 'D').length === 13;
  return false; // Collections and Complex: every trick counts, so all 13 are played
}

/** pagat: four 2s, or three 2s and the 3 of the fourth suit. */
export function qualifiesForThrowIn(hand: readonly Card[]): boolean {
  const twos = SUITS.filter((s) => hand.includes(`2${s}` as Card));
  if (twos.length === 4) return true;
  if (twos.length !== 3) return false;
  const missing = SUITS.find((s) => !twos.includes(s))!;
  return hand.includes(`3${missing}` as Card);
}

/**
 * Points for a trick-taking deal. Exposed (doubled) K♥/queens:
 * taken by another → taker −2×, holder +1×; the holder takes it themself → holder −2×
 * and the leader of that trick +1× (unless the holder led it: then just −1×).
 */
export function scoreTrickDeal(contract: Exclude<Contract, 'trix'>, tricks: TrixState['tricks'], doubled: TrixState['doubled']): number[] {
  const pts = [0, 0, 0, 0];
  for (const t of tricks) {
    const leader = t.plays[0].seat;
    const take = (card: Card, value: number) => {
      const d = doubled.find((x) => x.card === card);
      if (!d) return void (pts[t.winner] -= value);
      if (d.seat !== t.winner) {
        pts[t.winner] -= 2 * value;
        pts[d.seat] += value;
      } else if (leader === d.seat && t.plays[0].card === card) {
        pts[d.seat] -= value;
      } else {
        pts[d.seat] -= 2 * value;
        pts[leader] += value;
      }
    };
    const all = contract === 'complex';
    for (const { card } of t.plays) {
      if ((all || contract === 'king') && card === KING_OF_HEARTS) take(card, POINTS.king);
      if ((all || contract === 'queens') && isQueen(card)) take(card, POINTS.queen);
      // The Q♦ counts as a queen and as a diamond in Complex (the deal totals −500 = Trix's +500).
      if ((all || contract === 'diamonds') && suitOf(card) === 'D') pts[t.winner] -= POINTS.diamond;
    }
    if (all || contract === 'ltoosh') pts[t.winner] -= POINTS.trick;
  }
  return pts;
}

// ───────────────────────── Setup ─────────────────────────

function dealCards(seed: Seed, deal: number, dealer: number, redeal = 0): Card[][] {
  const rng = createRng(mixSeed(seed, Math.imul(deal + 1, 0x9e3779b1), Math.imul(redeal, 0x85ebca6b)));
  const deck = shuffle(buildDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[(dealer + 1 + i) % 4].push(c));
  return hands;
}

function startDeal(s: TrixState, deal: number, owner: number, hands: Card[][]): TrixState {
  return {
    ...s,
    deal,
    owner,
    phase: 'choose',
    contract: null,
    hands,
    turn: owner,
    doubled: [],
    doublingQueue: [],
    throwInQueue: [],
    redeals: 0,
    thrownInBy: null,
    trick: [],
    tricks: [],
    taken: [[], [], [], []],
    layout: emptyLayout(),
    finishOrder: [],
    points: [0, 0, 0, 0],
  };
}

export function dealsPerKingdom(cfg: Pick<TrixConfig, 'complex'>): number {
  return contractsFor(cfg).length;
}

export function totalDeals(cfg: Pick<TrixConfig, 'kingdoms' | 'complex'>): number {
  return Math.min(4, Math.max(1, Math.round(cfg.kingdoms))) * dealsPerKingdom(cfg);
}

function init(config: Partial<TrixConfig>, seed: Seed): TrixState {
  const cfg = { ...DEFAULT_TRIX_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  const hands = dealCards(normSeed(seed), 0, dealer);
  // Whoever is dealt the 7♥ owns the first kingdom and plays this hand as its first deal.
  const owner = hands.findIndex((h) => h.includes('7H'));
  const base: TrixState = {
    config: cfg,
    seed: normSeed(seed),
    deal: 0,
    owner,
    firstOwner: owner,
    used: [[], [], [], []],
    phase: 'choose',
    contract: null,
    hands,
    turn: owner,
    doubled: [],
    doublingQueue: [],
    throwInQueue: [],
    redeals: 0,
    thrownInBy: null,
    trick: [],
    tricks: [],
    taken: [[], [], [], []],
    layout: emptyLayout(),
    finishOrder: [],
    points: [0, 0, 0, 0],
    scores: [0, 0, 0, 0],
    history: [],
    lastDeal: null,
    winners: null,
  };
  return startDeal(base, 0, owner, hands);
}

// ───────────────────────── Actions ─────────────────────────

function doublableCards(s: TrixState, seat: number): Card[] {
  if (!s.config.allowDoubling) return [];
  const already = new Set(s.doubled.map((d) => d.card));
  const hand = s.hands[seat];
  if (s.contract === 'king') return hand.filter((c) => c === KING_OF_HEARTS && !already.has(c));
  if (s.contract === 'queens') return hand.filter((c) => isQueen(c) && !already.has(c));
  if (s.contract === 'complex') return hand.filter((c) => (c === KING_OF_HEARTS || isQueen(c)) && !already.has(c));
  return [];
}

function legalActions(s: TrixState, seat: number): TrixAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'choose':
      return contractsFor(s.config)
        .filter((c) => !s.used[s.owner].includes(c))
        .map((contract) => ({ type: 'choose', contract }));
    case 'throwIn':
      return [{ type: 'throwIn' }, { type: 'keepHand' }];
    case 'doubling':
      return [...doublableCards(s, seat).map((card) => ({ type: 'double' as const, card })), { type: 'doneDoubling' }];
    case 'playing': {
      if (s.contract === 'trix') {
        const cards = legalTrixCards(s.hands[seat], s.layout);
        return cards.length ? cards.map((card) => ({ type: 'play', card })) : [{ type: 'pass' }];
      }
      return legalTrickCards(s.hands[seat], s.trick, s.contract!, s.config.restrictHeartLead, s.config.forcedDiscard).map((card) => ({ type: 'play', card }));
    }
    case 'dealOver':
      return [{ type: 'nextDeal' }];
    case 'gameOver':
      return [];
  }
}

function afterChoose(s: TrixState, contract: Contract): TrixState {
  const used = s.used.map((u, i) => (i === s.owner ? [...u, contract] : u));
  const st: TrixState = { ...s, contract, used };
  if (contract === 'trix' && s.config.fourTwosThrowIn) {
    const queue = [0, 1, 2, 3].map((i) => (s.owner + i) % 4).filter((seat) => qualifiesForThrowIn(s.hands[seat]));
    if (queue.length) return { ...st, phase: 'throwIn', throwInQueue: queue, turn: queue[0] };
  }
  return startPlayOrDoubling(st);
}

function startPlayOrDoubling(st: TrixState): TrixState {
  const contract = st.contract!;
  if (contract === 'king' || contract === 'queens' || contract === 'complex') {
    const queue = [0, 1, 2, 3].map((i) => (st.owner + i) % 4).filter((seat) => doublableCards(st, seat).length > 0);
    if (queue.length) return { ...st, phase: 'doubling', doublingQueue: queue, turn: queue[0] };
  }
  return { ...st, phase: 'playing', turn: st.owner };
}

/** Throw-in: the hands are redealt and the owner chooses again from the contracts not yet played (Trix included). */
function applyThrowIn(s: TrixState, seat: number, a: TrixAction): TrixState {
  if (a.type === 'throwIn') {
    const used = s.used.map((u, i) => (i === s.owner ? u.filter((c) => c !== 'trix') : u));
    const redeals = s.redeals + 1;
    const hands = dealCards(s.seed, s.deal, s.owner, redeals);
    return { ...startDeal({ ...s, used }, s.deal, s.owner, hands), redeals, thrownInBy: seat };
  }
  const queue = s.throwInQueue.slice(1);
  if (queue.length) return { ...s, throwInQueue: queue, turn: queue[0] };
  return startPlayOrDoubling({ ...s, throwInQueue: [] });
}

function applyDoubling(s: TrixState, seat: number, a: TrixAction): TrixState {
  if (a.type === 'double') {
    const st = { ...s, doubled: [...s.doubled, { card: a.card, seat }] };
    if (doublableCards(st, seat).length) return st; // may expose more queens
    return advanceDoubling(st);
  }
  return advanceDoubling(s);
}

function advanceDoubling(s: TrixState): TrixState {
  const queue = s.doublingQueue.slice(1);
  if (queue.length) return { ...s, doublingQueue: queue, turn: queue[0] };
  return { ...s, doublingQueue: [], phase: 'playing', turn: s.owner };
}

function applyTrickPlay(s: TrixState, seat: number, card: Card): TrixState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: next(seat) };
  const winner = trickWinner(trick);
  const tricks = [...s.tricks, { plays: trick, winner }];
  const taken = s.taken.map((t, i) => (i === winner ? [...t, ...trick.map((p) => p.card).filter((c) => isPenalty(s.contract!, c))] : t));
  const st: TrixState = { ...s, hands, trick: [], tricks, taken, turn: winner };
  if (tricks.length === 13 || penaltiesGone(s.contract!, tricks)) {
    return finishDeal(st, scoreTrickDeal(s.contract as Exclude<Contract, 'trix'>, tricks, s.doubled));
  }
  return st;
}

export function isPenalty(contract: Contract, c: Card) {
  const all = contract === 'complex';
  return ((all || contract === 'king') && c === KING_OF_HEARTS) || ((all || contract === 'queens') && isQueen(c)) || ((all || contract === 'diamonds') && suitOf(c) === 'D');
}

function nextTrixTurn(s: TrixState, from: number): number {
  let x = next(from);
  for (let i = 0; i < 4; i++) {
    if (s.hands[x].length) return x;
    x = next(x);
  }
  return from;
}

function applyTrix(s: TrixState, seat: number, a: TrixAction): TrixState {
  if (a.type === 'pass') return { ...s, turn: nextTrixTurn(s, seat) };
  const card = (a as { card: Card }).card;
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const suit = suitOf(card);
  const r = RANK_IDX(card);
  const cur = s.layout[suit];
  const layout = { ...s.layout, [suit]: cur ? { low: Math.min(cur.low, r), high: Math.max(cur.high, r) } : { low: r, high: r } };
  const finishOrder = hands[seat].length === 0 ? [...s.finishOrder, seat] : s.finishOrder;
  const st: TrixState = { ...s, hands, layout, finishOrder };
  // Once three players are out, the fourth is last: the deal is over.
  if (finishOrder.length >= 3) {
    const order = [...finishOrder, ...[0, 1, 2, 3].filter((x) => !finishOrder.includes(x))];
    const pts = [0, 0, 0, 0];
    order.forEach((p, i) => (pts[p] = POINTS.trix[i]));
    return finishDeal({ ...st, finishOrder: order }, pts);
  }
  return { ...st, turn: nextTrixTurn(st, seat) };
}

function finishDeal(s: TrixState, points: number[]): TrixState {
  const scores = s.scores.map((x, i) => x + points[i]);
  const summary: DealSummary = {
    deal: s.deal,
    owner: s.owner,
    contract: s.contract!,
    points,
    doubled: s.doubled.map((d) => d.card),
    ...(s.contract === 'trix' ? { finishOrder: s.finishOrder } : {}),
    scoresAfter: scores,
  };
  const st: TrixState = { ...s, points, scores, history: [...s.history, summary], lastDeal: summary };
  if (s.deal === totalDeals(s.config) - 1) return { ...st, phase: 'gameOver', winners: winnersOf(scores, s.config.partners), turn: s.owner };
  return { ...st, phase: 'dealOver', turn: nextDealer(st) };
}

/** Who deals next: the same owner until their kingdom's contracts are done, then the next kingdom (to the right). */
function nextDealer(s: TrixState): number {
  return s.used[s.owner].length < dealsPerKingdom(s.config) ? s.owner : next(s.owner);
}

export function teamScores(scores: readonly number[]): [number, number] {
  return [scores[0] + scores[2], scores[1] + scores[3]];
}

function winnersOf(scores: number[], partners: boolean): number[] {
  if (partners) {
    const [a, b] = teamScores(scores);
    return a === b ? [0, 1, 2, 3] : a > b ? [0, 2] : [1, 3];
  }
  const best = Math.max(...scores);
  return [0, 1, 2, 3].filter((i) => scores[i] === best);
}

function apply(s: TrixState, seat: number, a: TrixAction): TrixState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'choose':
      return afterChoose(s, a.contract);
    case 'double':
    case 'doneDoubling':
      return applyDoubling(s, seat, a);
    case 'play':
      return s.contract === 'trix' ? applyTrix(s, seat, a) : applyTrickPlay(s, seat, a.card);
    case 'pass':
      return applyTrix(s, seat, a);
    case 'throwIn':
    case 'keepHand':
      return applyThrowIn(s, seat, a);
    case 'nextDeal': {
      const owner = nextDealer(s);
      return startDeal(s, s.deal + 1, owner, dealCards(s.seed, s.deal + 1, owner));
    }
  }
}

// ───────────────────────── View ─────────────────────────

export interface TrixView {
  game: 'trix';
  seat: number;
  phase: TrixPhase;
  deal: number;
  owner: number;
  contract: Contract | null;
  /** Contracts of a kingdom in this match (classic five or Complex + Trix). */
  contracts: readonly Contract[];
  usedByOwner: Contract[];
  thrownInBy: number | null;
  hand: Card[];
  handCounts: number[];
  turn: number;
  doubled: TrixState['doubled'];
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  tricksWon: [number, number];
  tricksBySeat: number[];
  taken: Card[][];
  layout: Layout;
  finishOrder: number[];
  points: number[];
  scores: number[];
  partners: boolean;
  totalDeals: number;
  history: DealSummary[];
  lastDeal: DealSummary | null;
  winners: number[] | null;
  legal: TrixAction[];
}

function view(s: TrixState, seat: number): TrixView {
  const bySeat = [0, 0, 0, 0];
  s.tricks.forEach((t) => bySeat[t.winner]++);
  return {
    game: 'trix',
    seat,
    phase: s.phase,
    deal: s.deal,
    owner: s.owner,
    contract: s.contract,
    contracts: contractsFor(s.config),
    usedByOwner: s.used[s.owner],
    thrownInBy: s.thrownInBy,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    turn: s.turn,
    doubled: s.doubled,
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksWon: [bySeat[0] + bySeat[2], bySeat[1] + bySeat[3]],
    tricksBySeat: bySeat,
    taken: s.taken,
    layout: s.layout,
    finishOrder: s.finishOrder,
    points: s.points,
    scores: s.scores,
    partners: s.config.partners,
    totalDeals: totalDeals(s.config),
    history: s.history,
    lastDeal: s.lastDeal,
    winners: s.winners,
    legal: legalActions(s, seat),
  };
}

export const trixEngine: GameEngine<TrixState, TrixAction, TrixView, Partial<TrixConfig>> = {
  id: 'trix',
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
