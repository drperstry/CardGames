import { buildDeck, removeCard, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import { createRng, shuffle } from '../../engine/rng';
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
  legalPlays,
  nextSeat,
  partnerOf,
  posFrom,
  team,
  winningIndex,
  type Mode,
  type Play,
} from './rules';
import { scoreRound, TOTAL_GAME_POINTS, type RoundScore } from './scoring';

// ───────────────────────────── Types ─────────────────────────────

export interface BalootConfig {
  targetScore: number;
  /** 'dealerRight' (pagat, traditional) or 'declarer' (Jawaker style). */
  firstLead: 'dealerRight' | 'declarer';
  allowDoubling: boolean;
  firstDealer?: number;
}

export const DEFAULT_CONFIG: BalootConfig = { targetScore: 152, firstLead: 'dealerRight', allowDoubling: true };

export type BidCall = 'pass' | 'hokum' | 'sun' | 'ashkal';
export type DoubleCall = 'double' | 'triple' | 'four' | 'gahwa' | 'pass';

export type BalootAction =
  | { type: 'bid'; call: BidCall; suit?: Suit }
  | { type: 'double'; call: DoubleCall; locked?: boolean }
  | { type: 'declare' }
  | { type: 'play'; card: Card }
  | { type: 'nextRound' };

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
  contract: Contract;
  raw: [number, number];
  projects: [number, number];
  baloot: [number, number];
  scoresAfter: [number, number];
}

export type Phase = 'bidding' | 'doubling' | 'playing' | 'roundOver' | 'gameOver';

export interface BalootState {
  config: BalootConfig;
  seed: number;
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
  scores: [number, number];
  history: RoundSummary[];
  lastRound: RoundSummary | null;
  winnerTeam: number | null;
  /** Number of consecutive all-pass redeals (for UI). */
  redeals: number;
}

// ───────────────────────────── Setup ─────────────────────────────

function roundSeed(seed: number, round: number, redeal: number) {
  return (seed ^ Math.imul(round + 1, 0x9e3779b1) ^ Math.imul(redeal + 1, 0x85ebca6b)) >>> 0;
}

function dealRound(prev: Omit<BalootState, 'hands' | 'stock' | 'buyerCard'> & Partial<BalootState>, dealer: number, redeal: number): BalootState {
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
    redeals: redeal,
  };
}

function init(config: Partial<BalootConfig>, seed: number): BalootState {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const dealer = cfg.firstDealer ?? 3;
  return dealRound(
    {
      config: cfg,
      seed: seed >>> 0,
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
  }
  return out;
}

function applyBid(s: BalootState, seat: number, a: Extract<BalootAction, { type: 'bid' }>): BalootState {
  const b: BiddingState = { ...s.bidding!, queue: s.bidding!.queue.slice(1) };
  const bids = [...s.bids, { seat, round: b.round, call: a.call, suit: a.suit }];
  let next: BalootState = { ...s, bids, bidding: b };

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
    if (a.call === 'sun') return makeContract(next);
    if (b.queue.length === 0) {
      if (b.hokum) return makeContract(next);
      // Everybody passed twice: redeal by the next dealer.
      return dealRound({ ...next }, nextSeat(s.dealer), s.redeals + 1);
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

function playOptions(s: BalootState, seat: number): BalootAction[] {
  if (s.turn !== seat) return [];
  const c = s.contract!;
  const cards = legalPlays({
    hand: s.hands[seat],
    plays: s.trick,
    seat,
    mode: c.mode,
    trump: c.trump,
    locked: c.locked,
    played: playedCards(s),
  });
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
  const hands = s.hands.map((h, i) => (i === seat ? removeCard(h, card) : h));
  const trick = [...s.trick, { seat, card }];
  let balootAnnounced = s.balootAnnounced;
  if (seat === s.balootSeat && c.trump) {
    const k = `K${c.trump}` as Card;
    const q = `Q${c.trump}` as Card;
    if ((card === k || card === q) && !hands[seat].includes(k) && !hands[seat].includes(q)) balootAnnounced = true;
  }
  if (trick.length < 4) return { ...s, hands, trick, turn: nextSeat(seat), balootAnnounced };

  const wi = winningIndex(trick, c.mode, c.trump);
  const winner = trick[wi].seat;
  const tricks = [...s.tricks, { plays: trick, winner, points: trick.reduce((n, p) => n + cardPoints(p.card, c.mode, c.trump), 0) }];
  let next: BalootState = { ...s, hands, trick: [], tricks, turn: winner, balootAnnounced };
  if (tricks.length === 1) next.projectTeam = resolveProjects(s.declarations, c.mode, s.dealer);
  if (tricks.length === 8) next = finishRound(next);
  return next;
}

/** Projects that actually score for a team. */
export function scoredProjects(s: BalootState, t: number): { seat: number; project: Project }[] {
  if (s.projectTeam !== t) return [];
  return s.declarations.filter((d) => team(d.seat) === t).flatMap((d) => d.projects.map((project) => ({ seat: d.seat, project })));
}

function finishRound(s: BalootState): BalootState {
  const c = s.contract!;
  const raw: [number, number] = [0, 0];
  const tricksWon: [number, number] = [0, 0];
  s.tricks.forEach((t, i) => {
    raw[team(t.winner)] += t.points + (i === 7 ? 10 : 0);
    tricksWon[team(t.winner)]++;
  });
  const projects: [number, number] = [0, 0];
  for (const t of [0, 1]) projects[t] = scoredProjects(s, t).reduce((n, x) => n + projectValue(x.project, c.mode), 0);
  const baloot: [number, number] = [0, 0];
  if (s.balootSeat >= 0) {
    const holderScored = scoredProjects(s, team(s.balootSeat))
      .filter((x) => x.seat === s.balootSeat)
      .map((x) => x.project);
    if (!balootSwallowed(holderScored, c.trump!)) baloot[team(s.balootSeat)] = BALOOT_POINTS;
  }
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
  const summary: RoundSummary = { ...result, round: s.round, contract: c, raw, projects, baloot, scoresAfter: scores };
  let winnerTeam: number | null = null;
  if (c.gahwa) winnerTeam = result.winnerTeam;
  else if (Math.max(...scores) >= s.config.targetScore && scores[0] !== scores[1]) winnerTeam = scores[0] > scores[1] ? 0 : 1;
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

// ───────────────────────────── Engine ─────────────────────────────

function legalActions(s: BalootState, seat: number): BalootAction[] {
  switch (s.phase) {
    case 'bidding':
      return bidOptions(s, seat);
    case 'doubling':
      return doubleOptions(s, seat);
    case 'playing':
      return playOptions(s, seat);
    case 'roundOver':
      return seat === s.turn ? [{ type: 'nextRound' }] : [];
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
    case 'nextRound':
      return dealRound({ ...s, round: s.round + 1 }, nextSeat(s.dealer), 0);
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
