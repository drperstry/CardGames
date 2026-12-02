import { buildDeck, rankOf, removeCard, RANKS, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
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
  /**
   * `classic`: bids are numbers, the winner then names trump (pagat basic game).
   * `egyptian`: each bid names tricks + trump (♣ < ♦ < ♥ < ♠ < No trump), passing is not final,
   * opponents may double (pagat "Egyptian Tarneeb").
   */
  variant: 'classic' | 'egyptian';
  /** Classic only. `oneBid`: each player speaks once, the dealer (last) may equal the high bid (pagat, Lebanon). */
  auction: 'open' | 'oneBid';
  /** Classic only: the declarer may announce No trump instead of a suit (pagat). */
  noTrump: boolean;
  /** Egyptian only: the bidding side may redouble a double (×4) (pagat "some players"). */
  redouble: boolean;
  /**
   * pagat throw-ins: a hand with no card that could take a trick may be thrown in (next dealer deals);
   * a hand with 10+ cards of one suit must pass, bid 13 or throw in (same dealer redeals).
   */
  throwIns: boolean;
  firstDealer?: number;
}

export const DEFAULT_TARNEEB_CONFIG: TarneebConfig = {
  targetScore: 31,
  dealerMustBid: false,
  doubleOnFailedThirteen: false,
  variant: 'classic',
  auction: 'open',
  noTrump: false,
  redouble: false,
  throwIns: false,
};

/** A contract's denomination: a trump suit or No trump. */
export type Denom = Suit | 'NT';
/** Egyptian denomination order, low → high (pagat). */
export const DENOMS: readonly Denom[] = ['C', 'D', 'H', 'S', 'NT'];
export const bidRank = (bid: number, suit: Denom) => (bid - MIN_BID) * DENOMS.length + DENOMS.indexOf(suit);
/** The trump suit for trick-taking (null under No trump or before trump is named). */
export const trumpSuit = (t: Denom | null): Suit | null => (t === 'NT' ? null : t);

export const MIN_BID = 7;
export const MAX_BID = 13;

export type TarneebAction =
  | { type: 'bid'; bid: number; suit?: Denom }
  | { type: 'pass' }
  | { type: 'double' }
  | { type: 'redouble' }
  | { type: 'throwIn' }
  | { type: 'trump'; suit: Denom }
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
  trump: Denom;
  /** 1, or 2/4 for a doubled/redoubled Egyptian contract. */
  mult: number;
  tricks: [number, number];
  made: boolean;
  kaboot: boolean;
  awarded: [number, number];
  scoresAfter: [number, number];
  /** Who dealt and the auction in order — for the score sheet. */
  dealer: number;
  bids: BidEntry[];
}

export type TarneebPhase = 'bidding' | 'trump' | 'playing' | 'roundOver' | 'gameOver';

export interface TarneebState {
  config: TarneebConfig;
  seed: Seed;
  round: number;
  redeals: number;
  dealer: number;
  phase: TarneebPhase;
  hands: Card[][];
  turn: number;
  /** Bidding log in order. */
  bids: BidEntry[];
  /** Classic open auction: out of the bidding. One-bid auction: has spoken. Egyptian: unused. */
  passed: boolean[];
  /** Highest bid; `suit` only in the Egyptian variant. */
  high: { seat: number; bid: number; suit?: Denom } | null;
  /** Egyptian: 1, 2 (doubled) or 4 (redoubled). */
  doubled: number;
  trump: Denom | null;
  /** Last throw-in, shown as a notice until the next bidding action. */
  thrownIn: { seat: number; reason: 'weak' | 'long' } | null;
  trick: Play[];
  tricks: { plays: Play[]; winner: number }[];
  scores: [number, number];
  history: TarneebRoundSummary[];
  lastRound: TarneebRoundSummary | null;
  winnerTeam: number | null;
}

export interface BidEntry {
  seat: number;
  bid: number | 'pass' | 'double' | 'redouble';
  suit?: Denom;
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

/**
 * Hand score. `mult` (Egyptian double ×2 / redouble ×4) multiplies only the bidding side's gain
 * or loss; the opponents' tricks on a failed contract are not doubled (pagat).
 */
export function scoreTarneebRound(
  bid: number,
  bidderTeam: number,
  tricks: [number, number],
  cfg: Pick<TarneebConfig, 'doubleOnFailedThirteen'>,
  mult = 1,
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
  awarded[bidderTeam] *= mult;
  return { awarded, made, kaboot };
}

/**
 * pagat: "no card that could take a trick if an opponent led the suit from the top down" —
 * no ace, no king in a suit of 2+, no queen in a suit of 3+, no jack in a suit of 4+.
 */
export function isWorthlessHand(hand: readonly Card[]): boolean {
  return SUITS.every((su) => {
    const ranks = hand.filter((c) => suitOf(c) === su).map(rankOf);
    const n = ranks.length;
    return !ranks.includes('A') && !(ranks.includes('K') && n >= 2) && !(ranks.includes('Q') && n >= 3) && !(ranks.includes('J') && n >= 4);
  });
}

/** 10 or more cards of one suit (pagat: must pass, bid 13 or throw in). */
export const hasLongSuit = (hand: readonly Card[]) => SUITS.some((su) => hand.filter((c) => suitOf(c) === su).length >= 10);

/** Why this seat may throw in now, if at all (only before its first call of the deal). */
export function throwInReason(s: TarneebState, seat: number): 'weak' | 'long' | null {
  if (!s.config.throwIns || s.phase !== 'bidding' || s.bids.some((b) => b.seat === seat)) return null;
  if (isWorthlessHand(s.hands[seat])) return 'weak';
  if (hasLongSuit(s.hands[seat])) return 'long';
  return null;
}

// ───────────────────────── Setup ─────────────────────────

function deal(prev: TarneebState, dealer: number, redeal: number): TarneebState {
  const rng = createRng(mixSeed(prev.seed, Math.imul(prev.round + 1, 0x9e3779b1), Math.imul(redeal + 1, 0x85ebca6b)));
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
    doubled: 1,
    trump: null,
    trick: [],
    tricks: [],
  };
}

function init(config: Partial<TarneebConfig>, seed: Seed): TarneebState {
  const cfg = { ...DEFAULT_TARNEEB_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  const blank: TarneebState = {
    config: cfg,
    seed: normSeed(seed),
    round: 0,
    redeals: 0,
    dealer,
    phase: 'bidding',
    hands: [[], [], [], []],
    turn: next(dealer),
    bids: [],
    passed: [false, false, false, false],
    high: null,
    doubled: 1,
    trump: null,
    thrownIn: null,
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
      const out = s.config.variant === 'egyptian' ? egyptianBids(s, seat) : classicBids(s, seat);
      const reason = throwInReason(s, seat);
      if (reason) out.push({ type: 'throwIn' });
      // 10+ cards of one suit: only pass, a 13 bid or the throw-in (doubling isn't a bid).
      if (s.config.throwIns && hasLongSuit(s.hands[seat])) return out.filter((a) => a.type !== 'bid' || a.bid === MAX_BID);
      return out;
    }
    case 'trump':
      return [...SUITS.map((suit) => ({ type: 'trump' as const, suit })), ...(s.config.noTrump ? [{ type: 'trump' as const, suit: 'NT' as const }] : [])];
    case 'playing':
      return legalCards(s.hands[seat], s.trick).map((card) => ({ type: 'play', card }));
    case 'roundOver':
      return [{ type: 'nextRound' }];
    case 'gameOver':
      return [];
  }
}

/** Dealer-must-bid: the first three players all passed and nobody has bid. */
const dealerForced = (s: TarneebState, seat: number) =>
  s.config.dealerMustBid && seat === s.dealer && !s.high && s.bids.length === 3 && s.bids.every((b) => b.bid === 'pass');

function classicBids(s: TarneebState, seat: number): TarneebAction[] {
  // One-bid auction: the dealer speaks last and only has to equal the high bid.
  const equal = s.config.auction === 'oneBid' && seat === s.dealer;
  const min = s.high ? s.high.bid + (equal ? 0 : 1) : MIN_BID;
  const out: TarneebAction[] = [];
  const othersAllPassed = s.passed.filter((p, i) => p && i !== seat).length === 3;
  const forced = s.config.dealerMustBid && !s.high && othersAllPassed && (s.config.auction === 'open' || seat === s.dealer);
  if (!forced) out.push({ type: 'pass' });
  for (let b = min; b <= MAX_BID; b++) out.push({ type: 'bid', bid: b });
  return out;
}

function egyptianBids(s: TarneebState, seat: number): TarneebAction[] {
  const out: TarneebAction[] = [];
  if (!dealerForced(s, seat)) out.push({ type: 'pass' });
  const above = s.high ? bidRank(s.high.bid, s.high.suit!) : -1;
  for (let b = MIN_BID; b <= MAX_BID; b++) for (const suit of DENOMS) if (bidRank(b, suit) > above) out.push({ type: 'bid', bid: b, suit });
  if (s.high && team(s.high.seat) !== team(seat) && s.doubled === 1) out.push({ type: 'double' });
  if (s.high && team(s.high.seat) === team(seat) && s.doubled === 2 && s.config.redouble) out.push({ type: 'redouble' });
  return out;
}

function nextBidder(s: TarneebState, from: number): number {
  let x = next(from);
  while (s.passed[x]) x = next(x);
  return x;
}

function applyBidding(s: TarneebState, seat: number, a: TarneebAction): TarneebState {
  if (a.type === 'throwIn') {
    const reason = throwInReason(s, seat)!;
    const st: TarneebState = { ...s, thrownIn: { seat, reason } };
    // Worthless hand: the deal passes on. 10+ of a suit: the same dealer deals again.
    return reason === 'weak' ? deal(st, next(s.dealer), s.redeals + 1) : deal(st, s.dealer, s.redeals + 1);
  }
  const entry: BidEntry =
    a.type === 'bid' ? { seat, bid: a.bid, ...(a.suit ? { suit: a.suit } : {}) } : { seat, bid: a.type === 'double' || a.type === 'redouble' ? a.type : 'pass' };
  const base: TarneebState = { ...s, bids: [...s.bids, entry], thrownIn: null };
  if (s.config.variant === 'egyptian') return applyEgyptian(base, seat, a);
  if (s.config.auction === 'oneBid') return applyOneBid(base, seat, a);
  const passed = s.passed.slice();
  let high = s.high;
  if (a.type === 'pass') passed[seat] = true;
  else if (a.type === 'bid') high = { seat, bid: a.bid };
  const remaining = passed.filter((p) => !p).length;
  const st: TarneebState = { ...base, passed, high };
  if (remaining === 0) return deal(st, s.dealer, s.redeals + 1); // nobody bid: same dealer redeals
  // A bid of 13 can't be beaten; otherwise bidding ends when only the high bidder remains.
  if (high && (high.bid === MAX_BID || (remaining === 1 && !passed[high.seat]))) {
    return { ...st, phase: 'trump', turn: high.seat };
  }
  return { ...st, turn: nextBidder(st, seat) };
}

/** Lebanese one-bid auction: everyone speaks once, the dealer last. */
function applyOneBid(s: TarneebState, seat: number, a: TarneebAction): TarneebState {
  const passed = s.passed.map((p, i) => p || i === seat);
  const high = a.type === 'bid' ? { seat, bid: a.bid } : s.high;
  const st: TarneebState = { ...s, passed, high };
  if (seat !== s.dealer) return { ...st, turn: next(seat) };
  return high ? { ...st, phase: 'trump', turn: high.seat } : deal(st, s.dealer, s.redeals + 1);
}

/**
 * Egyptian auction: pass / bid / double / redouble in turn; passing doesn't drop you out.
 * It ends after a full round of four calls without a bid; a new bid cancels any double.
 */
function applyEgyptian(s: TarneebState, seat: number, a: TarneebAction): TarneebState {
  let { high, doubled } = s;
  if (a.type === 'bid') {
    high = { seat, bid: a.bid, suit: a.suit! };
    doubled = 1;
  } else if (a.type === 'double') doubled = 2;
  else if (a.type === 'redouble') doubled = 4;
  const st: TarneebState = { ...s, high, doubled };
  let quiet = 0;
  for (let i = st.bids.length - 1; i >= 0 && typeof st.bids[i].bid !== 'number'; i--) quiet++;
  if (!high && quiet === 4) return deal(st, s.dealer, s.redeals + 1); // all four passed: same dealer redeals
  if (high && quiet === 4) return { ...st, phase: 'playing', trump: high.suit!, turn: high.seat }; // declarer leads
  return { ...st, turn: next(seat) };
}

function applyPlay(s: TarneebState, seat: number, card: Card): TarneebState {
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  if (trick.length < 4) return { ...s, hands, trick, turn: next(seat) };
  const winner = trick[winningIndex(trick, trumpSuit(s.trump))].seat;
  const tricks = [...s.tricks, { plays: trick, winner }];
  const st: TarneebState = { ...s, hands, trick: [], tricks, turn: winner };
  return tricks.length === 13 ? finishRound(st) : st;
}

function finishRound(s: TarneebState): TarneebState {
  const tricks: [number, number] = [0, 0];
  s.tricks.forEach((t) => tricks[team(t.winner)]++);
  const { seat: bidder, bid } = s.high!;
  const r = scoreTarneebRound(bid, team(bidder), tricks, s.config, s.doubled);
  const scores: [number, number] = [s.scores[0] + r.awarded[0], s.scores[1] + r.awarded[1]];
  const summary: TarneebRoundSummary = { round: s.round, bidder, bid, trump: s.trump!, mult: s.doubled, tricks, ...r, scoresAfter: scores, dealer: s.dealer, bids: s.bids };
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
    case 'double':
    case 'redouble':
    case 'throwIn':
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
  doubled: number;
  trump: Denom | null;
  thrownIn: TarneebState['thrownIn'];
  /** Why you may throw in right now (your own hand only). */
  throwInReason: 'weak' | 'long' | null;
  variant: TarneebConfig['variant'];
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
    doubled: s.doubled,
    trump: s.trump,
    thrownIn: s.thrownIn,
    throwInReason: s.turn === seat ? throwInReason(s, seat) : null,
    variant: s.config.variant,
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
