import { buildDeck, rankOf, removeCard, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, mixSeed, normSeed, shuffle, type Seed } from '../../engine/rng';
import { IllegalActionError, sameAction, type GameEngine } from '../../engine/types';
import {
  balootHolder,
  balootSwallowed,
  bestProjects,
  BALOOT_POINTS,
  projectValue,
  resolveProjects,
  type Project,
} from './projects';
import {
  BALOOT_RANKS,
  cardPoints,
  classifyViolation,
  isHighestRemaining,
  isTrump,
  legalPlays,
  plausibleCheats,
  nextSeat,
  partnerOf,
  posFrom,
  team,
  winningIndex,
  type Mode,
  type CheatKind,
  type Play,
} from './rules';
import { scoreRound, TOTAL_GAME_POINTS, type RoundScore } from './scoring';
import { sawaHolds, sawaNextLead, sawaPartnerPlay, type SawaPosition } from './sawa';

// ───────────────────────────── Types ─────────────────────────────

export interface BalootConfig {
  targetScore: number;
  /** 'dealerRight' (pagat, traditional) or 'declarer' (Jawaker style). */
  firstLead: 'dealerRight' | 'declarer';
  allowDoubling: boolean;
  /**
   * Real-table mode: the app does not stop illegal plays. Rule breaks are recorded
   * secretly and any player may accuse an opponent; a correct catch gives the whole
   * round to the catching team, a false accusation gives it to the accused team.
   */
  allowCheating: boolean;
  /**
   * Kawesh (pagat "Annulling the deal"): a player whose first 5 cards are only 7s, 8s and 9s
   * may annul the hand during the first bidding round. No score; the next dealer deals.
   */
  kawesh: boolean;
  /** Riyadh: the third and fourth players may also bid Ashkal in the second round (pagat). */
  ashkalRound2: boolean;
  firstDealer?: number;
}

export const DEFAULT_CONFIG: BalootConfig = {
  targetScore: 152,
  firstLead: 'dealerRight',
  allowDoubling: true,
  allowCheating: true,
  kawesh: false,
  ashkalRound2: false,
};

export type BidCall = 'pass' | 'hokum' | 'sun' | 'ashkal' | 'kawesh';
export type DoubleCall = 'double' | 'triple' | 'four' | 'gahwa' | 'pass';

export type BalootAction =
  | { type: 'bid'; call: BidCall; suit?: Suit }
  | { type: 'double'; call: DoubleCall; locked?: boolean }
  | { type: 'declare' }
  | { type: 'play'; card: Card }
  /**
   * Call out an opponent for a specific rule break this round (allowed out of turn):
   * which of their plays (trick index + card) and what kind of cheat it was.
   */
  | { type: 'accuse'; target: number; trick: number; card: Card; kind: CheatKind }
  /** Sawa (سوا): on lead, show your hand and claim every remaining trick. */
  | { type: 'sawa' }
  | { type: 'nextRound' };

/** A rule-breaking play. Kept in host state only; never sent to clients until caught. */
export interface Violation {
  seat: number;
  trick: number;
  card: Card;
  kind: CheatKind;
}

export interface CheatOutcome {
  accuser: number;
  accused: number;
  caught: boolean;
  /** Exactly what the accuser claimed. */
  claim: { trick: number; card: Card; kind: CheatKind };
  /** The offending plays revealed when caught. */
  evidence: Violation[];
  /** True if the accusation stopped the round before all 8 tricks were played. */
  midRound: boolean;
}

/** A Sawa claim: right → the claimer's team takes the remaining tricks; wrong → the opponents take the round. */
export interface SawaOutcome {
  seat: number;
  valid: boolean;
  /** The hand the claimer showed. */
  hand: Card[];
  /** Tricks already played when the claim was made. */
  atTrick: number;
}

export interface BidRecord {
  seat: number;
  round: 1 | 2;
  call: BidCall;
  suit?: Suit;
}

export interface Contract {
  mode: Mode;
  trump: Suit | null;
  /** Seat that made the winning bid. */
  bidder: number;
  /** Seat that takes the buyer card (partner of bidder for Ashkal). */
  declarer: number;
  multiplier: number;
  gahwa: boolean;
  locked: boolean;
  /** Team counted first in scoring (opponents of the last caller). */
  countingTeam: number;
  /** Seat that made the first Double (they may call Four). */
  doubler?: number;
}

interface BiddingState {
  round: 1 | 2;
  stage: 'main' | 'overcall';
  queue: number[];
  hokum?: { seat: number; suit: Suit };
  sun?: { seat: number; ashkal: boolean };
}

interface DoublingState {
  stage: 'double' | 'triple' | 'four' | 'gahwa';
  queue: number[];
}

export interface CompletedTrick {
  plays: Play[];
  winner: number;
  points: number;
}

export interface RoundSummary extends RoundScore {
  round: number;
  dealer: number;
  /** Every bid of the round, in order (for the round timeline on the score sheet). */
  bids: BidRecord[];
  contract: Contract;
  raw: [number, number];
  projects: [number, number];
  baloot: [number, number];
  scoresBefore: [number, number];
  scoresAfter: [number, number];
  cheat: CheatOutcome | null;
  sawa: SawaOutcome | null;
}

export type Phase = 'bidding' | 'doubling' | 'playing' | 'roundOver' | 'gameOver';

export interface BalootState {
  config: BalootConfig;
  seed: Seed;
  round: number;
  dealer: number;
  phase: Phase;
  hands: Card[][];
  stock: Card[];
  buyerCard: Card | null;
  bids: BidRecord[];
  bidding: BiddingState | null;
  doubling: DoublingState | null;
  contract: Contract | null;
  turn: number;
  trick: Play[];
  tricks: CompletedTrick[];
  /** Hand dealt to each seat at the start of play (for projects/Baloot). */
  fullHands: Card[][];
  declarations: { seat: number; projects: Project[] }[];
  /** Team whose projects score, decided after trick 1 (null = none / not yet). */
  projectTeam: number | null;
  balootSeat: number;
  balootAnnounced: boolean;
  /** Secret record of illegal plays this round (cheating mode). */
  violations: Violation[];
  scores: [number, number];
  history: RoundSummary[];
  lastRound: RoundSummary | null;
  winnerTeam: number | null;
  /** Number of consecutive redeals (all passed / Kawesh) before this deal (for UI). */
  redeals: number;
  /** Why the previous deal was thrown in (null after a played round). */
  lastRedeal: RedealReason | null;
}

export type RedealReason = { kind: 'allPass' } | { kind: 'kawesh'; seat: number; cards: Card[] };

const KAWESH_RANKS = new Set(['7', '8', '9']);

/** Kawesh hand: the first five cards are only 7s, 8s and 9s (pagat). */
export function isKaweshHand(hand: readonly Card[]): boolean {
  return hand.length === 5 && hand.every((c) => KAWESH_RANKS.has(rankOf(c)));
}

// ───────────────────────────── Setup ─────────────────────────────

function roundSeed(seed: Seed, round: number, redeal: number): Seed {
  return mixSeed(seed, Math.imul(round + 1, 0x9e3779b1), Math.imul(redeal + 1, 0x85ebca6b));
}

function dealRound(
  prev: Omit<BalootState, 'hands' | 'stock' | 'buyerCard' | 'lastRedeal'> & Partial<BalootState>,
  dealer: number,
  redeal: number,
  reason: RedealReason | null = null,
): BalootState {
  const rng = createRng(roundSeed(prev.seed, prev.round, redeal));
  const deck = shuffle(buildDeck(BALOOT_RANKS), rng);
  const hands: Card[][] = [[], [], [], []];
  const p1 = nextSeat(dealer);
  let k = 0;
  // 3 then 2 to each, starting at the dealer's right.
  for (const packet of [3, 2]) {
    for (let i = 0; i < 4; i++) {
      const seat = (p1 + i) % 4;
      for (let j = 0; j < packet; j++) hands[seat].push(deck[k++]);
    }
  }
  const buyerCard = deck[k++];
  const stock = deck.slice(k);
  const order = [0, 1, 2, 3].map((i) => (p1 + i) % 4);
  return {
    ...(prev as BalootState),
    dealer,
    phase: 'bidding',
    hands,
    stock,
    buyerCard,
    bids: [],
    bidding: { round: 1, stage: 'main', queue: order },
    doubling: null,
    contract: null,
    turn: p1,
    trick: [],
    tricks: [],
    fullHands: [],
    declarations: [],
    projectTeam: null,
    balootSeat: -1,
    balootAnnounced: false,
    violations: [],
    redeals: redeal,
    lastRedeal: reason,
  };
}

function init(config: Partial<BalootConfig>, seed: Seed): BalootState {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  return dealRound(
    {
      config: cfg,
      seed: normSeed(seed),
      round: 0,
      dealer,
      phase: 'bidding',
      bids: [],
      bidding: null,
      doubling: null,
      contract: null,
      turn: 0,
      trick: [],
      tricks: [],
      fullHands: [],
      declarations: [],
      projectTeam: null,
      balootSeat: -1,
      balootAnnounced: false,
      violations: [],
      scores: [0, 0],
      history: [],
      lastRound: null,
      winnerTeam: null,
      redeals: 0,
    },
    dealer,
    0,
  );
}

// ───────────────────────────── Bidding ─────────────────────────────

function rotation(dealer: number) {
  return [0, 1, 2, 3].map((i) => (dealer + 1 + i) % 4);
}

function bidOptions(s: BalootState, seat: number): BalootAction[] {
  const b = s.bidding!;
  if (b.queue[0] !== seat) return [];
  const pos = posFrom(s.dealer, seat);
  const buyerSuit = suitOf(s.buyerCard!);
  const out: BalootAction[] = [{ type: 'bid', call: 'pass' }];
  const ashkalOk = pos >= 2;
  if (b.round === 1 && s.config.kawesh && isKaweshHand(s.hands[seat])) out.push({ type: 'bid', call: 'kawesh' });
  if (b.round === 1) {
    if (b.stage === 'main') {
      if (!b.sun) {
        if (!b.hokum) out.push({ type: 'bid', call: 'hokum', suit: buyerSuit });
        out.push({ type: 'bid', call: 'sun' });
        if (ashkalOk) out.push({ type: 'bid', call: 'ashkal' });
      }
    } else {
      out.push({ type: 'bid', call: 'sun' });
      if (ashkalOk && b.hokum?.seat !== seat) out.push({ type: 'bid', call: 'ashkal' });
    }
  } else {
    if (!b.hokum) for (const suit of SUITS) if (suit !== buyerSuit) out.push({ type: 'bid', call: 'hokum', suit });
    out.push({ type: 'bid', call: 'sun' });
    if (ashkalOk && s.config.ashkalRound2) out.push({ type: 'bid', call: 'ashkal' });
  }
  return out;
}

function applyBid(s: BalootState, seat: number, a: Extract<BalootAction, { type: 'bid' }>): BalootState {
  const b: BiddingState = { ...s.bidding!, queue: s.bidding!.queue.slice(1) };
  const bids = [...s.bids, { seat, round: b.round, call: a.call, suit: a.suit }];
  let next: BalootState = { ...s, bids, bidding: b };

  if (a.call === 'kawesh') {
    // Annulled: no score, the cards are shuffled and the next dealer deals.
    return dealRound(next, nextSeat(s.dealer), s.redeals + 1, { kind: 'kawesh', seat, cards: s.hands[seat].slice() });
  }

  if (a.call === 'hokum') b.hokum = { seat, suit: a.suit! };
  if (a.call === 'sun' || a.call === 'ashkal') b.sun = { seat, ashkal: a.call === 'ashkal' };

  if (b.round === 1) {
    if (b.stage === 'main') {
      if (b.sun) {
        // Later seats cannot outrank this Sun; offer earlier seats the overcall.
        const order = rotation(s.dealer);
        const earlier = order.slice(0, order.indexOf(b.sun.seat));
        if (earlier.length === 0) return makeContract(next);
        return { ...next, bidding: { ...b, stage: 'overcall', queue: earlier }, turn: earlier[0] };
      }
      if (b.queue.length === 0) {
        if (b.hokum) {
          const order = rotation(s.dealer);
          return { ...next, bidding: { ...b, stage: 'overcall', queue: order }, turn: order[0] };
        }
        const order = rotation(s.dealer);
        return { ...next, bidding: { round: 2, stage: 'main', queue: order }, turn: order[0] };
      }
    } else if (a.call === 'sun' || a.call === 'ashkal') {
      return makeContract(next); // first overcall in rotation order wins outright
    } else if (b.queue.length === 0) {
      return makeContract(next);
    }
  } else {
    if (a.call === 'sun' || a.call === 'ashkal') return makeContract(next);
    if (b.queue.length === 0) {
      if (b.hokum) return makeContract(next);
      // Everybody passed twice: redeal by the next dealer.
      return dealRound({ ...next }, nextSeat(s.dealer), s.redeals + 1, { kind: 'allPass' });
    }
  }
  next = { ...next, turn: b.queue[0] };
  return next;
}

function makeContract(s: BalootState): BalootState {
  const b = s.bidding!;
  const sun = b.sun;
  const mode: Mode = sun ? 'sun' : 'hokum';
  const bidder = sun ? sun.seat : b.hokum!.seat;
  const declarer = sun?.ashkal ? partnerOf(bidder) : bidder;
  const trump = mode === 'hokum' ? b.hokum!.suit : null;
  const contract: Contract = {
    mode,
    trump,
    bidder,
    declarer,
    multiplier: 1,
    gahwa: false,
    locked: false,
    countingTeam: 1 - team(declarer),
  };
  // Second part of the deal.
  const hands = s.hands.map((h) => h.slice());
  hands[declarer].push(s.buyerCard!);
  let k = 0;
  for (const seat of rotation(s.dealer)) {
    const n = seat === declarer ? 2 : 3;
    for (let i = 0; i < n; i++) hands[seat].push(s.stock[k++]);
  }
  const fullHands = hands.map((h) => h.slice());
  const balootSeat = mode === 'hokum' ? balootHolder(fullHands, trump!) : -1;
  let next: BalootState = {
    ...s,
    hands,
    stock: [],
    contract,
    bidding: null,
    fullHands,
    balootSeat,
  };
  const opponents = rotation(s.dealer).filter((x) => team(x) !== team(declarer));
  if (s.config.allowDoubling && canDouble(next, contract)) {
    next = { ...next, phase: 'doubling', doubling: { stage: 'double', queue: opponents }, turn: opponents[0] };
  } else {
    next = startPlay(next);
  }
  return next;
}

function canDouble(s: BalootState, c: Contract): boolean {
  if (c.mode === 'hokum') return true;
  const [a, b] = s.scores;
  return (a > 100 && b < 100) || (b > 100 && a < 100);
}

// ───────────────────────────── Doubling ─────────────────────────────

function doubleOptions(s: BalootState, seat: number): BalootAction[] {
  const d = s.doubling!;
  if (d.queue[0] !== seat) return [];
  const pass: BalootAction = { type: 'double', call: 'pass' };
  switch (d.stage) {
    case 'double':
      if (s.contract!.mode === 'sun') return [pass, { type: 'double', call: 'double', locked: false }];
      return [pass, { type: 'double', call: 'double', locked: false }, { type: 'double', call: 'double', locked: true }];
    case 'triple':
      return [pass, { type: 'double', call: 'triple' }];
    case 'four':
      return [pass, { type: 'double', call: 'four', locked: false }, { type: 'double', call: 'four', locked: true }];
    case 'gahwa':
      return [pass, { type: 'double', call: 'gahwa' }];
  }
}

function applyDouble(s: BalootState, seat: number, a: Extract<BalootAction, { type: 'double' }>): BalootState {
  const d = s.doubling!;
  const c = { ...s.contract! };
  const queue = d.queue.slice(1);
  if (a.call === 'pass') {
    if (d.stage === 'double' && queue.length) return { ...s, doubling: { ...d, queue }, turn: queue[0] };
    return startPlay({ ...s, contract: c, doubling: null });
  }
  const callerTeam = team(seat);
  c.countingTeam = 1 - callerTeam;
  switch (a.call) {
    case 'double':
      c.multiplier = 2;
      c.locked = !!a.locked;
      c.doubler = seat;
      if (c.mode === 'sun') return startPlay({ ...s, contract: c, doubling: null });
      return { ...s, contract: c, doubling: { stage: 'triple', queue: [c.declarer] }, turn: c.declarer };
    case 'triple':
      c.multiplier = 3;
      c.locked = false;
      return { ...s, contract: c, doubling: { stage: 'four', queue: [c.doubler!] }, turn: c.doubler! };
    case 'four':
      c.multiplier = 4;
      c.locked = !!a.locked;
      return { ...s, contract: c, doubling: { stage: 'gahwa', queue: [c.declarer] }, turn: c.declarer };
    case 'gahwa':
      c.gahwa = true;
      c.locked = false;
      return startPlay({ ...s, contract: c, doubling: null });
  }
  return s;
}

// ───────────────────────────── Play ─────────────────────────────

function startPlay(s: BalootState): BalootState {
  const leader = s.config.firstLead === 'declarer' ? s.contract!.declarer : nextSeat(s.dealer);
  return { ...s, phase: 'playing', doubling: null, turn: leader, trick: [], tricks: [] };
}

function playedCards(s: BalootState): Card[] {
  return s.tricks.flatMap((t) => t.plays.map((p) => p.card));
}

/** Cards a seat may play by the rules right now (ignores the cheating house rule). */
export function strictPlays(s: BalootState, seat: number): Card[] {
  return legalPlays(playContext(s, seat));
}

function playContext(s: BalootState, seat: number) {
  const c = s.contract!;
  return { hand: s.hands[seat], plays: s.trick, seat, mode: c.mode, trump: c.trump, locked: c.locked, played: playedCards(s) };
}

function playOptions(s: BalootState, seat: number): BalootAction[] {
  if (s.turn !== seat) return [];
  // In real-table mode any card in hand can physically be played; rule breaks are recorded.
  const cards = s.config.allowCheating ? s.hands[seat].slice() : strictPlays(s, seat);
  const out: BalootAction[] = cards.map((card) => ({ type: 'play', card }));
  if (canDeclare(s, seat)) out.unshift({ type: 'declare' });
  return out;
}

function canDeclare(s: BalootState, seat: number) {
  return (
    s.tricks.length === 0 &&
    !s.declarations.some((d) => d.seat === seat) &&
    !s.trick.some((p) => p.seat === seat) &&
    bestProjects(s.fullHands[seat], s.contract!.mode).length > 0
  );
}

function applyPlay(s: BalootState, seat: number, card: Card): BalootState {
  const c = s.contract!;
  const ctx = playContext(s, seat);
  const violations = legalPlays(ctx).includes(card)
    ? s.violations
    : [...s.violations, { seat, trick: s.tricks.length, card, kind: classifyViolation(ctx, card) }];
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  let balootAnnounced = s.balootAnnounced;
  if (seat === s.balootSeat && c.trump) {
    const k = `K${c.trump}` as Card;
    const q = `Q${c.trump}` as Card;
    if ((card === k || card === q) && !hands[seat].includes(k) && !hands[seat].includes(q)) balootAnnounced = true;
  }
  if (trick.length < 4) return { ...s, hands, trick, turn: nextSeat(seat), balootAnnounced, violations };

  const wi = winningIndex(trick, c.mode, c.trump);
  const winner = trick[wi].seat;
  const tricks = [...s.tricks, { plays: trick, winner, points: trick.reduce((n, p) => n + cardPoints(p.card, c.mode, c.trump), 0) }];
  let next: BalootState = { ...s, hands, trick: [], tricks, turn: winner, balootAnnounced, violations };
  if (tricks.length === 1) next.projectTeam = resolveProjects(s.declarations, c.mode, s.dealer);
  if (tricks.length === 8) next = finishRound(next);
  return next;
}

/** Projects that actually score for a team. */
export function scoredProjects(s: BalootState, t: number): { seat: number; project: Project }[] {
  if (s.projectTeam !== t) return [];
  return s.declarations.filter((d) => team(d.seat) === t).flatMap((d) => d.projects.map((project) => ({ seat: d.seat, project })));
}

function projectAndBalootTotals(s: BalootState, roundComplete: boolean) {
  const c = s.contract!;
  const projects: [number, number] = [0, 0];
  for (const t of [0, 1]) projects[t] = scoredProjects(s, t).reduce((n, x) => n + projectValue(x.project, c.mode), 0);
  const baloot: [number, number] = [0, 0];
  if (s.balootSeat >= 0 && (roundComplete || s.balootAnnounced)) {
    const holderScored = scoredProjects(s, team(s.balootSeat))
      .filter((x) => x.seat === s.balootSeat)
      .map((x) => x.project);
    if (!balootSwallowed(holderScored, c.trump!)) baloot[team(s.balootSeat)] = BALOOT_POINTS;
  }
  return { projects, baloot };
}

function rawSoFar(s: BalootState) {
  const raw: [number, number] = [0, 0];
  const tricksWon: [number, number] = [0, 0];
  s.tricks.forEach((t, i) => {
    raw[team(t.winner)] += t.points + (i === 7 ? 10 : 0);
    tricksWon[team(t.winner)]++;
  });
  return { raw, tricksWon };
}

function matchWinner(scores: [number, number], target: number, last: RoundSummary | null): number | null {
  if (last?.contract.gahwa) return last.winnerTeam;
  if (Math.max(...scores) >= target && scores[0] !== scores[1]) return scores[0] > scores[1] ? 0 : 1;
  return null;
}

function finishRound(s: BalootState): BalootState {
  const c = s.contract!;
  const { raw, tricksWon } = rawSoFar(s);
  const { projects, baloot } = projectAndBalootTotals(s, true);
  const result = scoreRound({
    mode: c.mode,
    declarerTeam: team(c.declarer),
    multiplier: c.multiplier,
    countingTeam: c.countingTeam,
    raw,
    tricksWon,
    projects,
    baloot,
  });
  const scores: [number, number] = [s.scores[0] + result.awarded[0], s.scores[1] + result.awarded[1]];
  const summary: RoundSummary = {
    ...result,
    round: s.round,
    dealer: s.dealer,
    bids: s.bids,
    contract: c,
    raw,
    projects,
    baloot,
    scoresBefore: s.scores,
    scoresAfter: scores,
    cheat: null,
    sawa: null,
  };
  // With cheating allowed, the round stays open for review so a late catch can still overturn it.
  const winnerTeam = s.config.allowCheating ? null : matchWinner(scores, s.config.targetScore, summary);
  return {
    ...s,
    scores,
    history: [...s.history, summary],
    lastRound: summary,
    winnerTeam,
    phase: winnerTeam === null ? 'roundOver' : 'gameOver',
    turn: nextSeat(s.dealer),
  };
}

// ───────────────────────────── Catching cheats ─────────────────────────────

function accuseOptions(s: BalootState, seat: number): BalootAction[] {
  if (!s.config.allowCheating) return [];
  const anyPlayed = s.tricks.length > 0 || s.trick.length > 0;
  const open =
    (s.phase === 'playing' && anyPlayed) || (s.phase === 'roundOver' && s.lastRound !== null && s.lastRound.cheat === null && s.lastRound.sawa?.valid !== false);
  if (!open) return [];
  const c = s.contract!;
  const out: BalootAction[] = [];
  const tricks = [...s.tricks.map((t) => t.plays), ...(s.trick.length ? [s.trick] : [])];
  tricks.forEach((plays, trick) => {
    plays.forEach((p, i) => {
      if (team(p.seat) === team(seat)) return;
      for (const kind of plausibleCheats(plays.slice(0, i), p.seat, p.card, c.mode, c.trump, c.locked)) {
        out.push({ type: 'accuse', target: p.seat, trick, card: p.card, kind });
      }
    });
  });
  return out;
}

/**
 * Resolve an accusation. Correct → the accusing team takes the whole round
 * (like a Khasara against the cheaters); wrong → the accused team takes it.
 */
function applyAccuse(s: BalootState, accuser: number, a: Extract<BalootAction, { type: 'accuse' }>): BalootState {
  const c = s.contract!;
  const { target } = a;
  const claim = { trick: a.trick, card: a.card, kind: a.kind };
  // The claim must match the actual offence exactly: same play and same kind of cheat.
  const evidence = s.violations.filter(
    (v) => v.seat === target && v.trick === a.trick && v.card === a.card && v.kind === a.kind,
  );
  const caught = evidence.length > 0;
  const winner = caught ? team(accuser) : team(target);
  const midRound = s.phase === 'playing';

  let raw: [number, number];
  let projects: [number, number];
  let baloot: [number, number];
  let scoresBefore: [number, number];
  if (midRound) {
    raw = rawSoFar(s).raw;
    const projectTeam = s.projectTeam ?? resolveProjects(s.declarations, c.mode, s.dealer);
    ({ projects, baloot } = projectAndBalootTotals({ ...s, projectTeam }, false));
    scoresBefore = s.scores;
  } else {
    const last = s.lastRound!;
    ({ raw, projects, baloot, scoresBefore } = last);
  }

  const { awarded, cardGame } = forfeitAward(c, winner, projects, baloot);
  const scores: [number, number] = [scoresBefore[0] + awarded[0], scoresBefore[1] + awarded[1]];
  const summary: RoundSummary = {
    winnerTeam: winner,
    kaboot: false,
    cardGame,
    awarded,
    declarerFailed: winner !== team(c.declarer),
    round: s.round,
    dealer: s.dealer,
    bids: s.bids,
    contract: c,
    raw,
    projects,
    baloot,
    scoresBefore,
    scoresAfter: scores,
    cheat: { accuser, accused: target, caught, claim, evidence, midRound },
    sawa: null,
  };
  const history = midRound ? [...s.history, summary] : [...s.history.slice(0, -1), summary];
  return {
    ...s,
    phase: 'roundOver',
    scores,
    history,
    lastRound: summary,
    turn: nextSeat(s.dealer),
  };
}

/** The whole round to one team (Khasara-style): all card points ×multiplier plus every project and Baloot. */
function forfeitAward(c: Contract, winner: number, projects: [number, number], baloot: [number, number]) {
  const m = c.multiplier;
  const awarded: [number, number] = [0, 0];
  awarded[winner] =
    TOTAL_GAME_POINTS[c.mode] * m + (projects[0] + projects[1]) * (m > 1 ? 2 : 1) + baloot[0] + baloot[1];
  const cardGame: [number, number] = [0, 0];
  cardGame[winner] = TOTAL_GAME_POINTS[c.mode];
  return { awarded, cardGame };
}

// ───────────────────────────── Sawa ─────────────────────────────

function canSawa(s: BalootState, seat: number) {
  return s.phase === 'playing' && s.turn === seat && s.trick.length === 0 && s.tricks.length >= 1 && s.hands[seat].length >= 2;
}

function sawaPosition(s: BalootState, claimer: number): SawaPosition {
  const c = s.contract!;
  return { hands: s.hands, claimer, mode: c.mode, trump: c.trump, locked: c.locked, played: playedCards(s) };
}

/**
 * Resolve a Sawa claim against the real hands. A good claim is played out by the
 * rules (the claimer takes every trick) and scored normally — Kaboot included.
 * A bad claim gives the whole round to the opponents, as a Khasara.
 */
function applySawa(s: BalootState, seat: number): BalootState {
  const c = s.contract!;
  const outcome: SawaOutcome = { seat, valid: sawaHolds(sawaPosition(s, seat)), hand: s.hands[seat].slice(), atTrick: s.tricks.length };
  if (outcome.valid) {
    let next = s;
    const partner = partnerOf(seat);
    while (next.phase === 'playing') {
      const p = next.turn;
      const pos = sawaPosition(next, seat);
      let card: Card;
      if (p === seat && next.trick.length === 0) card = sawaNextLead(pos) ?? strictPlays(next, p)[0];
      else if (p === partner) card = sawaPartnerPlay(pos, next.trick);
      else card = strictPlays(next, p)[0];
      next = applyPlay(next, p, card);
    }
    const summary = { ...next.lastRound!, sawa: outcome };
    return { ...next, lastRound: summary, history: [...next.history.slice(0, -1), summary] };
  }
  const winner = 1 - team(seat);
  const raw = rawSoFar(s).raw;
  const projectTeam = s.projectTeam ?? resolveProjects(s.declarations, c.mode, s.dealer);
  const { projects, baloot } = projectAndBalootTotals({ ...s, projectTeam }, false);
  const { awarded, cardGame } = forfeitAward(c, winner, projects, baloot);
  const scores: [number, number] = [s.scores[0] + awarded[0], s.scores[1] + awarded[1]];
  const summary: RoundSummary = {
    winnerTeam: winner,
    kaboot: false,
    cardGame,
    awarded,
    declarerFailed: winner !== team(c.declarer),
    round: s.round,
    dealer: s.dealer,
    bids: s.bids,
    contract: c,
    raw,
    projects,
    baloot,
    scoresBefore: s.scores,
    scoresAfter: scores,
    cheat: null,
    sawa: outcome,
  };
  const history = [...s.history, summary];
  const winnerTeam = s.config.allowCheating ? null : matchWinner(scores, s.config.targetScore, summary);
  return {
    ...s,
    phase: winnerTeam === null ? 'roundOver' : 'gameOver',
    scores,
    history,
    lastRound: summary,
    winnerTeam,
    turn: nextSeat(s.dealer),
  };
}

function nextRoundOrEnd(s: BalootState): BalootState {
  if (s.config.allowCheating) {
    const winnerTeam = matchWinner(s.scores, s.config.targetScore, s.lastRound);
    if (winnerTeam !== null) return { ...s, phase: 'gameOver', winnerTeam };
  }
  return dealRound({ ...s, round: s.round + 1 }, nextSeat(s.dealer), 0);
}

// ───────────────────────────── Engine ─────────────────────────────

function legalActions(s: BalootState, seat: number): BalootAction[] {
  switch (s.phase) {
    case 'bidding':
      return bidOptions(s, seat);
    case 'doubling':
      return doubleOptions(s, seat);
    case 'playing':
      return [...playOptions(s, seat), ...(canSawa(s, seat) ? [{ type: 'sawa' } as const] : []), ...accuseOptions(s, seat)];
    case 'roundOver':
      return [...(seat === s.turn ? [{ type: 'nextRound' } as const] : []), ...accuseOptions(s, seat)];
    case 'gameOver':
      return [];
  }
}

function apply(s: BalootState, seat: number, a: BalootAction): BalootState {
  if (!legalActions(s, seat).some((x) => sameAction(x, a))) {
    throw new IllegalActionError(`Illegal action ${JSON.stringify(a)} for seat ${seat} in ${s.phase}`);
  }
  switch (a.type) {
    case 'bid':
      return applyBid(s, seat, a);
    case 'double':
      return applyDouble(s, seat, a);
    case 'declare':
      return {
        ...s,
        declarations: [...s.declarations, { seat, projects: bestProjects(s.fullHands[seat], s.contract!.mode) }],
      };
    case 'play':
      return applyPlay(s, seat, a.card);
    case 'accuse':
      return applyAccuse(s, seat, a);
    case 'sawa':
      return applySawa(s, seat);
    case 'nextRound':
      return nextRoundOrEnd(s);
  }
}

function pendingSeats(s: BalootState): number[] {
  return s.phase === 'gameOver' ? [] : [s.turn];
}

// ───────────────────────────── Views ─────────────────────────────

export interface BalootView {
  seat: number;
  phase: Phase;
  round: number;
  dealer: number;
  turn: number;
  hand: Card[];
  handCounts: number[];
  buyerCard: Card | null;
  bids: BidRecord[];
  biddingRound: 1 | 2 | null;
  contract: Contract | null;
  trick: Play[];
  lastTrick: CompletedTrick | null;
  tricksWon: [number, number];
  rawSoFar: [number, number];
  /** Public: who declared what kind of project (cards are shown only for the winning team after trick 1). */
  declarations: { seat: number; kinds: Project['kind'][]; cards: Card[] | null }[];
  projectTeam: number | null;
  balootAnnounced: number | null;
  scores: [number, number];
  history: RoundSummary[];
  lastRound: RoundSummary | null;
  winnerTeam: number | null;
  legal: BalootAction[];
  /** Your own declarable projects (only during your first-trick turn). */
  myProjects: Project[];
  targetScore: number;
  /** Real-table mode is on (illegal plays possible, accusations allowed). */
  cheatingAllowed: boolean;
  /** Cards you may play by the rules — the UI warns before anything else. */
  rulePlays: Card[];
  /** In roundOver: continuing will end the match. */
  matchWillEnd: boolean;
  /** Seat that led the current trick with an "Ekka" (Hokum: highest remaining card of a side suit, not an Ace). */
  ekka: number | null;
  /** The previous deal was thrown in (all passed or Kawesh) — shown while bidding the new one. */
  lastRedeal: RedealReason | null;
}

function ekkaSeat(s: BalootState): number | null {
  const c = s.contract;
  if (!c || c.mode !== 'hokum' || s.phase !== 'playing' || s.trick.length === 0) return null;
  const lead = s.trick[0];
  if (isTrump(lead.card, c.mode, c.trump) || rankOf(lead.card) === 'A') return null;
  return isHighestRemaining(lead.card, { mode: c.mode, trump: c.trump, played: playedCards(s) }) ? lead.seat : null;
}

function view(s: BalootState, seat: number): BalootView {
  const c = s.contract;
  const tricksWon: [number, number] = [0, 0];
  const rawSoFar: [number, number] = [0, 0];
  s.tricks.forEach((t, i) => {
    tricksWon[team(t.winner)]++;
    rawSoFar[team(t.winner)] += t.points + (i === 7 ? 10 : 0);
  });
  const reveal = s.tricks.length >= 1 && s.tricks.length <= 2;
  return {
    seat,
    phase: s.phase,
    round: s.round,
    dealer: s.dealer,
    turn: s.turn,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    buyerCard: s.phase === 'bidding' ? s.buyerCard : null,
    bids: s.bids,
    biddingRound: s.bidding?.round ?? null,
    contract: c,
    trick: s.trick,
    lastTrick: s.tricks.length ? s.tricks[s.tricks.length - 1] : null,
    tricksWon,
    rawSoFar,
    declarations: s.declarations.map((d) => ({
      seat: d.seat,
      kinds: d.projects.map((p) => p.kind),
      cards:
        (reveal && s.projectTeam === team(d.seat)) || s.phase === 'roundOver' || s.phase === 'gameOver' || d.seat === seat
          ? d.projects.flatMap((p) => p.cards)
          : null,
    })),
    projectTeam: s.projectTeam,
    balootAnnounced: s.balootAnnounced ? s.balootSeat : null,
    scores: s.scores,
    history: s.history,
    lastRound: s.lastRound,
    winnerTeam: s.winnerTeam,
    legal: legalActions(s, seat),
    myProjects: s.phase === 'playing' && canDeclare(s, seat) ? bestProjects(s.fullHands[seat], c!.mode) : [],
    targetScore: s.config.targetScore,
    cheatingAllowed: s.config.allowCheating,
    rulePlays: s.phase === 'playing' && s.turn === seat ? strictPlays(s, seat) : [],
    matchWillEnd: s.phase === 'roundOver' && matchWinner(s.scores, s.config.targetScore, s.lastRound) !== null,
    ekka: ekkaSeat(s),
    lastRedeal: s.phase === 'bidding' ? s.lastRedeal : null,
  };
}

export const balootEngine: GameEngine<BalootState, BalootAction, BalootView, Partial<BalootConfig>> = {
  id: 'baloot',
  minPlayers: 4,
  maxPlayers: 4,
  init,
  pendingSeats,
  legalActions,
  apply,
  view,
  isOver: (s) => s.phase === 'gameOver',
};

export { TOTAL_GAME_POINTS };
export type { CheatKind };
