import { buildDeck, rankOf, removeCard, type Card, type Rank } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';

/**
 * Basra (باصرة / بصرة) — Egyptian/Levantine fishing game, for four in partnerships or two head to head.
 * Rules: docs/rules/basra.md (pagat "Basra" main rules, Jawaker "Basra Rules"; variants as house rules).
 * Seats 0…players−1 in play order (anticlockwise). With four, partners sit opposite and share one capture
 * pile; with two, each player is a side. Either way side = seat % 2.
 */

export interface BasraConfig {
  /** 4 = two partnerships (pagat main rules); 2 = head to head (Jawaker, pagat). Same deal size and scoring. */
  players: 2 | 4;
  /** 101 (pagat, Yemen) or 121 (Jawaker, Egypt). */
  targetScore: number;
  /** The 7♦ ("komi") sweeps the floor like a jack and can make a basra on a floor of 10 or less (pagat, Jawaker). Off = an ordinary 7 (Lebanon). */
  sevenDiamonds: boolean;
  /** A jack taking a lone jack is a double basra worth 20 (pagat: Lobashev, Yemen/Egypt). */
  jackDoubleBasra: boolean;
  firstDealer?: number;
}

export const DEFAULT_BASRA_CONFIG: BasraConfig = {
  players: 4,
  targetScore: 101,
  sevenDiamonds: true,
  jackDoubleBasra: false,
};

export const HAND_SIZE = 4;
export const BASRA_POINTS = 10;
export const MAJORITY_POINTS = 30;
export const KOMI: Card = '7D';

export type BasraAction = { type: 'play'; card: Card } | { type: 'nextRound' };

export interface LastPlay {
  seat: number;
  card: Card;
  /** Floor cards taken (empty = the card was added to the floor). */
  captured: Card[];
  /** Basra points scored by this play (0, 10 or 20). */
  basra: number;
}

export interface BasraTeamTally {
  cards: number;
  majority: number;
  jacksAces: number;
  twoClubs: number;
  tenDiamonds: number;
  basras: number;
  basraPoints: number;
  total: number;
}

export interface BasraRoundSummary {
  round: number;
  teams: [BasraTeamTally, BasraTeamTally];
  /** Majority points carried into the next deal after a 26–26 tie. */
  carryAfter: number;
  /** Team that took the cards left on the floor at the end (last capturer), if any. */
  lastTakerTeam: number | null;
  scoresAfter: [number, number];
}

export type BasraPhase = 'playing' | 'roundOver' | 'gameOver';

export interface BasraState {
  config: BasraConfig;
  seed: Seed;
  round: number;
  dealer: number;
  phase: BasraPhase;
  stock: Card[];
  hands: Card[][];
  floor: Card[];
  turn: number;
  /** Capture piles per team. */
  piles: [Card[], Card[]];
  /** Basra points per team, one entry per basra (10 or 20). */
  basras: [number[], number[]];
  lastCapturer: number | null;
  lastPlay: LastPlay | null;
  /** Number of capturing plays this deal per team (drives the capture sound/animation). */
  captures: [number, number];
  scores: [number, number];
  /** Majority points waiting after 26–26 ties. */
  carry: number;
  history: BasraRoundSummary[];
  lastRound: BasraRoundSummary | null;
  winnerTeam: number | null;
}

export const team = (seat: number) => seat % 2;
export const playerCount = (cfg: Pick<BasraConfig, 'players'>) => (cfg.players === 2 ? 2 : 4);
const nextSeat = (cfg: Pick<BasraConfig, 'players'>, seat: number) => (seat + 1) % playerCount(cfg);

// ───────────────────────── Card values ─────────────────────────

const NUMERAL_VALUE: Partial<Record<Rank, number>> = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, T: 10 };

/** Numeric value for sums (A = 1 … 10 = 10); null for jacks, queens and kings. */
export const numeralValue = (c: Card): number | null => NUMERAL_VALUE[rankOf(c)] ?? null;

/** Scoring value of a single captured card. */
export function cardPoints(c: Card): number {
  if (c === 'TD') return 3;
  if (c === '2C') return 2;
  const r = rankOf(c);
  return r === 'J' || r === 'A' ? 1 : 0;
}

export const isSweeper = (c: Card, cfg: Pick<BasraConfig, 'sevenDiamonds'>) => rankOf(c) === 'J' || (cfg.sevenDiamonds && c === KOMI);

// ───────────────────────── Capturing ─────────────────────────

/**
 * Largest set of floor cards a numeral of `value` captures: every same-rank card plus every disjoint
 * group summing to `value` (pagat: "one play can capture several groups or matches at once"; Jawaker:
 * "if both a matching card and a summing set are available, you take all of them").
 * Ties between equally large sets go to the one with more points.
 */
function bestPacking(floor: readonly Card[], value: number): Card[] {
  const idx = floor.map((c, i) => ({ c, i, v: numeralValue(c) })).filter((x) => x.v !== null && x.v <= value) as { c: Card; i: number; v: number }[];
  const n = idx.length;
  if (!n) return [];
  // All subsets (as masks over idx) summing exactly to value.
  const groups: number[] = [];
  const dfs = (start: number, sum: number, mask: number) => {
    if (sum === value) {
      groups.push(mask);
      return;
    }
    for (let k = start; k < n; k++) if (sum + idx[k].v <= value) dfs(k + 1, sum + idx[k].v, mask | (1 << k));
  };
  dfs(0, 0, 0);
  if (!groups.length) return [];
  const pts = (mask: number) => idx.reduce((a, x, k) => a + (mask & (1 << k) ? cardPoints(x.c) : 0), 0);
  const size = (mask: number) => idx.reduce((a, _x, k) => a + (mask & (1 << k) ? 1 : 0), 0);
  const memo = new Map<number, number>();
  // best(used) = best mask of additional cards packable into disjoint groups not touching `used`.
  const better = (a: number, b: number) => size(a) > size(b) || (size(a) === size(b) && pts(a) > pts(b));
  const best = (used: number): number => {
    const hit = memo.get(used);
    if (hit !== undefined) return hit;
    let out = 0;
    for (const g of groups) {
      if (g & used) continue;
      const cand = g | best(used | g);
      if (better(cand, out)) out = cand;
    }
    memo.set(used, out);
    return out;
  };
  const mask = best(0);
  return idx.filter((_x, k) => mask & (1 << k)).map((x) => x.c);
}

/** Floor cards `card` takes when played (empty = nothing; the card stays on the floor). */
export function captureFor(card: Card, floor: readonly Card[], cfg: Pick<BasraConfig, 'sevenDiamonds'>): Card[] {
  if (!floor.length) return [];
  if (isSweeper(card, cfg)) return floor.slice();
  const v = numeralValue(card);
  if (v === null) return floor.filter((c) => rankOf(c) === rankOf(card)); // queens take queens, kings take kings
  return bestPacking(floor, v);
}

/** Basra points for playing `card` on `floor` (0 when it is not a basra). */
export function basraFor(card: Card, floor: readonly Card[], cfg: Pick<BasraConfig, 'sevenDiamonds' | 'jackDoubleBasra'>): number {
  const taken = captureFor(card, floor, cfg);
  if (!taken.length || taken.length !== floor.length) return 0;
  if (rankOf(card) === 'J') {
    // A jack clearing the floor is never a basra — except, as a house rule, a jack on a lone jack.
    return cfg.jackDoubleBasra && floor.length === 1 && rankOf(floor[0]) === 'J' ? 2 * BASRA_POINTS : 0;
  }
  if (cfg.sevenDiamonds && card === KOMI) {
    // The komi is a basra only when the floor is all numerals totalling 10 or less.
    const vals = floor.map(numeralValue);
    if (vals.some((v) => v === null)) return 0;
    return (vals as number[]).reduce((a, b) => a + b, 0) <= 10 ? BASRA_POINTS : 0;
  }
  return BASRA_POINTS;
}

// ───────────────────────── Setup ─────────────────────────

function dealHands(stock: Card[], dealer: number, players: number): { hands: Card[][]; stock: Card[] } {
  const hands: Card[][] = Array.from({ length: players }, () => []);
  let k = 0;
  // Four cards to each player, anticlockwise from the dealer's right (pagat; Jawaker deals four each with two).
  for (let p = 0; p < players; p++) {
    const seat = (dealer + 1 + p) % players;
    hands[seat] = stock.slice(k, k + HAND_SIZE);
    k += HAND_SIZE;
  }
  return { hands, stock: stock.slice(k) };
}

/** Jacks (and the komi, when special) may not start on the floor: buried in the pack and replaced (pagat, Jawaker). */
export const badFloorCard = (c: Card, cfg: Pick<BasraConfig, 'sevenDiamonds'>) => isSweeper(c, cfg);

function deal(prev: BasraState, dealer: number): BasraState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1)));
  let stock = shuffle(buildDeck(), rng);
  const dealt = dealHands(stock, dealer, playerCount(prev.config));
  stock = dealt.stock;
  const floor: Card[] = [];
  let guard = 0;
  while (floor.length < 4 && guard++ < 200) {
    const c = stock[0];
    stock = stock.slice(1);
    if (badFloorCard(c, prev.config)) {
      // Bury it somewhere below the top card.
      const at = 1 + Math.floor(rng() * stock.length);
      stock = [...stock.slice(0, at), c, ...stock.slice(at)];
    } else floor.push(c);
  }
  return {
    ...prev,
    dealer,
    phase: 'playing',
    stock,
    hands: dealt.hands,
    floor,
    turn: nextSeat(prev.config, dealer),
    piles: [[], []],
    basras: [[], []],
    lastCapturer: null,
    lastPlay: null,
    captures: [0, 0],
  };
}

function init(config: Partial<BasraConfig>, seed: Seed): BasraState {
  const cfg = { ...DEFAULT_BASRA_CONFIG, ...config };
  cfg.players = playerCount(cfg);
  const dealer = (cfg.firstDealer ?? cfg.players - 1) % cfg.players;
  const blank: BasraState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    dealer,
    phase: 'playing',
    stock: [],
    hands: Array.from({ length: cfg.players }, () => []),
    floor: [],
    turn: nextSeat(cfg, dealer),
    piles: [[], []],
    basras: [[], []],
    lastCapturer: null,
    lastPlay: null,
    captures: [0, 0],
    scores: [0, 0],
    carry: 0,
    history: [],
    lastRound: null,
    winnerTeam: null,
  };
  return deal(blank, dealer);
}

// ───────────────────────── Scoring ─────────────────────────

export function tallyTeam(pile: readonly Card[], basras: readonly number[]): Omit<BasraTeamTally, 'majority' | 'total'> {
  return {
    cards: pile.length,
    jacksAces: pile.filter((c) => rankOf(c) === 'J' || rankOf(c) === 'A').length,
    twoClubs: pile.includes('2C') ? 2 : 0,
    tenDiamonds: pile.includes('TD') ? 3 : 0,
    basras: basras.length,
    basraPoints: basras.reduce((a, b) => a + b, 0),
  };
}

/** Score a finished deal: 30 for 27+ cards (plus any carry), 1 per jack/ace, 2♣ = 2, 10♦ = 3, basras. */
export function scoreDeal(
  piles: readonly [readonly Card[], readonly Card[]],
  basras: readonly [readonly number[], readonly number[]],
  carry: number,
): { teams: [BasraTeamTally, BasraTeamTally]; carryAfter: number } {
  const raw = [tallyTeam(piles[0], basras[0]), tallyTeam(piles[1], basras[1])];
  const pot = MAJORITY_POINTS + carry;
  const maj = raw[0].cards > raw[1].cards ? 0 : raw[1].cards > raw[0].cards ? 1 : null;
  const teams = raw.map((r, i) => {
    const majority = maj === i ? pot : 0;
    return { ...r, majority, total: majority + r.jacksAces + r.twoClubs + r.tenDiamonds + r.basraPoints };
  }) as [BasraTeamTally, BasraTeamTally];
  return { teams, carryAfter: maj === null ? pot : 0 };
}

// ───────────────────────── Actions ─────────────────────────

function legalActions(s: BasraState, seat: number): BasraAction[] {
  if (s.turn !== seat) return [];
  switch (s.phase) {
    case 'playing':
      return s.hands[seat].map((card) => ({ type: 'play', card }));
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

function applyPlay(s: BasraState, seat: number, card: Card): BasraState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const captured = captureFor(card, s.floor, s.config);
  const basra = basraFor(card, s.floor, s.config);
  const tm = team(seat);
  let { floor, piles, basras, captures, lastCapturer } = s;
  if (captured.length) {
    const taken = new Set(captured);
    floor = s.floor.filter((c) => !taken.has(c));
    piles = piles.map((p, i) => (i === tm ? [...p, ...captured, card] : p)) as [Card[], Card[]];
    captures = captures.map((n, i) => (i === tm ? n + 1 : n)) as [number, number];
    if (basra) basras = basras.map((b, i) => (i === tm ? [...b, basra] : b)) as [number[], number[]];
    lastCapturer = seat;
  } else {
    floor = [...s.floor, card];
  }
  let st: BasraState = { ...s, hands, floor, piles, basras, captures, lastCapturer, lastPlay: { seat, card, captured, basra }, turn: nextSeat(s.config, seat) };
  if (hands.every((h) => h.length === 0)) {
    if (st.stock.length) {
      // Everyone has played four: four more each, none to the floor; the same rotation continues.
      const dealt = dealHands(st.stock, st.dealer, playerCount(st.config));
      st = { ...st, hands: dealt.hands, stock: dealt.stock };
    } else st = finishRound(st);
  }
  return st;
}

function finishRound(s: BasraState): BasraState {
  let piles = s.piles;
  let lastTakerTeam: number | null = null;
  // Cards left on the floor go to the last player who captured (never a basra).
  if (s.floor.length && s.lastCapturer !== null) {
    lastTakerTeam = team(s.lastCapturer);
    piles = piles.map((p, i) => (i === lastTakerTeam ? [...p, ...s.floor] : p)) as [Card[], Card[]];
  }
  const { teams, carryAfter } = scoreDeal(piles, s.basras, s.carry);
  const scores: [number, number] = [s.scores[0] + teams[0].total, s.scores[1] + teams[1].total];
  const summary: BasraRoundSummary = { round: s.round, teams, carryAfter, lastTakerTeam, scoresAfter: scores };
  const target = s.config.targetScore;
  let winnerTeam: number | null = null;
  // First side to the target wins; both on the same deal → higher score; equal → play on (pagat).
  if ((scores[0] >= target || scores[1] >= target) && scores[0] !== scores[1]) winnerTeam = scores[0] > scores[1] ? 0 : 1;
  return {
    ...s,
    piles,
    floor: lastTakerTeam === null ? s.floor : [],
    scores,
    carry: carryAfter,
    history: [...s.history, summary],
    lastRound: summary,
    winnerTeam,
    phase: winnerTeam === null ? 'roundOver' : 'gameOver',
    turn: nextSeat(s.config, s.dealer), // next dealer presses "Deal"
  };
}

function apply(s: BasraState, seat: number, a: BasraAction): BasraState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'nextRound':
      return deal({ ...s, round: s.round + 1 }, nextSeat(s.config, s.dealer)); // the deal passes to the right
  }
}

// ───────────────────────── View ─────────────────────────

export interface CapturePreview {
  take: Card[];
  basra: number;
}

export interface BasraView {
  game: 'basra';
  seat: number;
  /** 2 = head to head (each side is one player), 4 = partnerships. */
  players: number;
  phase: BasraPhase;
  round: number;
  dealer: number;
  turn: number;
  hand: Card[];
  handCounts: number[];
  floor: Card[];
  stockCount: number;
  /** Cards in each team's capture pile. */
  pileCounts: [number, number];
  /** Basra points per team this deal (one entry per basra). */
  basras: [number[], number[]];
  /** Capturing plays per team this deal (the shared sounds treat each like a trick). */
  tricksWon: [number, number];
  lastPlay: LastPlay | null;
  scores: [number, number];
  carry: number;
  history: BasraRoundSummary[];
  lastRound: BasraRoundSummary | null;
  winnerTeam: number | null;
  targetScore: number;
  sevenDiamonds: boolean;
  /** What each of my cards would take right now. */
  previews: Record<string, CapturePreview>;
  legal: BasraAction[];
}

function view(s: BasraState, seat: number): BasraView {
  const previews: Record<string, CapturePreview> = {};
  for (const c of s.hands[seat]) previews[c] = { take: captureFor(c, s.floor, s.config), basra: basraFor(c, s.floor, s.config) };
  return {
    game: 'basra',
    seat,
    players: playerCount(s.config),
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    floor: s.floor.slice(),
    stockCount: s.stock.length,
    pileCounts: [s.piles[0].length, s.piles[1].length],
    basras: [s.basras[0].slice(), s.basras[1].slice()],
    tricksWon: [s.captures[0], s.captures[1]],
    lastPlay: s.lastPlay,
    scores: [s.scores[0], s.scores[1]],
    carry: s.carry,
    history: s.history,
    lastRound: s.lastRound,
    winnerTeam: s.winnerTeam,
    targetScore: s.config.targetScore,
    sevenDiamonds: s.config.sevenDiamonds,
    previews,
    legal: legalActions(s, seat),
  };
}

export const basraEngine: GameEngine<BasraState, BasraAction, BasraView, Partial<BasraConfig>> = {
  id: 'basra',
  minPlayers: 2,
  maxPlayers: 4,
  init,
  pendingSeats: (s) => (s.phase === 'gameOver' ? [] : [s.turn]),
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};
