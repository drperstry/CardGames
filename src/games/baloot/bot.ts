import { rankOf, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import type { BalootAction, BalootState, CheatKind } from './engine';
import { sameAction } from '../../engine/types';
import { balootEngine, strictPlays } from './engine';
import { claimIsSafe } from './sawa';
import { cardMemory, isBoss, mayHold, mayRuff, opponentsMayHaveTrumps, opponentsOf, partnerCanRuff, type CardMemory } from './tracker';
import { BALOOT_RANKS, beats, cardPoints, isHighestRemaining, isTrump, posFrom, strength, team, winningIndex, type Mode } from './rules';

/** Bot strength: 'easy' plays only by what's on the table; 'normal' counts cards and remembers voids. */
export type BotLevel = 'easy' | 'normal';

/** Rough Sun strength of a hand (aces and protected tens win tricks in Sun). */
export function sunStrength(hand: readonly Card[]): number {
  let n = 0;
  for (const s of SUITS) {
    const ranks = hand.filter((c) => suitOf(c) === s).map(rankOf);
    if (ranks.includes('A')) n += 3;
    if (ranks.includes('T')) n += ranks.includes('A') ? 2 : ranks.length >= 2 ? 1 : 0.3;
    if (ranks.includes('K') && ranks.includes('A') && ranks.includes('T')) n += 1;
  }
  return n;
}

/** Rough Hokum strength with `trump` as trumps. */
export function hokumStrength(hand: readonly Card[], trump: Suit): number {
  let n = 0;
  for (const c of hand) {
    const r = rankOf(c);
    if (suitOf(c) === trump) n += r === 'J' ? 4 : r === '9' ? 3 : r === 'A' ? 2 : 1;
    else if (r === 'A') n += 1.5;
    else if (r === 'T') n += 0.5;
  }
  return n;
}

function chooseBid(s: BalootState, seat: number, legal: BalootAction[]): BalootAction {
  const hand = s.hands[seat];
  const withBuyer = [...hand, s.buyerCard!];
  const has = (call: string) => legal.find((a) => a.type === 'bid' && a.call === call);
  const sun = sunStrength(withBuyer);
  const stage = s.bidding!.stage;
  // A hand of only 7s/8s/9s: annul the deal unless partner already holds the bid.
  const b = s.bidding!;
  const partnerBid = [b.hokum?.seat, b.sun?.seat].some((x) => x !== undefined && x === (seat + 2) % 4);
  if (has('kawesh') && !partnerBid) return has('kawesh')!;
  if (has('sun') && sun >= (stage === 'overcall' ? 10 : 8.5)) return has('sun')!;
  const hokums = legal.filter((a): a is Extract<BalootAction, { type: 'bid' }> => a.type === 'bid' && a.call === 'hokum');
  let best: BalootAction | null = null;
  let bestScore = 0;
  for (const h of hokums) {
    const cards = s.bidding!.round === 1 ? withBuyer : hand;
    const sc = hokumStrength(cards, h.suit!);
    if (sc > bestScore) {
      bestScore = sc;
      best = h;
    }
  }
  if (best && bestScore >= (s.bidding!.round === 1 ? 7 : 7.5)) return best;
  return { type: 'bid', call: 'pass' };
}

function chooseDouble(s: BalootState, seat: number, legal: BalootAction[]): BalootAction {
  const c = s.contract!;
  const d = legal.find((a) => a.type === 'double' && a.call === 'double' && !a.locked);
  if (d && c.mode === 'hokum') {
    const hand = s.hands[seat];
    const trumpHonours = hand.filter((x) => suitOf(x) === c.trump && (rankOf(x) === 'J' || rankOf(x) === '9')).length;
    if (trumpHonours === 2 && hand.filter((x) => suitOf(x) === c.trump).length >= 4) return d;
  }
  return { type: 'double', call: 'pass' };
}

function choosePlayBasic(s: BalootState, seat: number, cards: Card[]): Card {
  const c = s.contract!;
  const mode: Mode = c.mode;
  const trump = c.trump;
  const played = s.tricks.flatMap((t) => t.plays.map((p) => p.card));
  const pts = (x: Card) => cardPoints(x, mode, trump);
  const str = (x: Card) => strength(x, mode, trump) + (isTrump(x, mode, trump) ? 10 : 0);
  const lowest = (xs: Card[]) => xs.slice().sort((a, b) => pts(a) - pts(b) || str(a) - str(b))[0];
  const boss = (x: Card) => isHighestRemaining(x, { mode, trump, played });

  if (s.trick.length === 0) {
    const myTeamDeclared = team(c.declarer) === team(seat);
    const trumps = cards.filter((x) => isTrump(x, mode, trump));
    if (mode === 'hokum' && myTeamDeclared && trumps.some(boss)) return trumps.find(boss)!;
    const bosses = cards.filter((x) => !isTrump(x, mode, trump) && boss(x));
    if (bosses.length) return bosses.sort((a, b) => pts(b) - pts(a))[0];
    const nonTrump = cards.filter((x) => !isTrump(x, mode, trump));
    return lowest(nonTrump.length ? nonTrump : cards);
  }

  const led = suitOf(s.trick[0].card);
  const wi = winningIndex(s.trick, mode, trump);
  const winner = s.trick[wi];
  const last = s.trick.length === 3;
  const partnerWinning = team(winner.seat) === team(seat);
  if (partnerWinning && (last || boss(winner.card) || isTrump(winner.card, mode, trump))) {
    // Feed points to partner, but keep our own boss cards.
    const feed = cards.filter((x) => !beats(x, winner.card, led, mode, trump) && !boss(x));
    const pool = feed.length ? feed : cards;
    return pool.sort((a, b) => pts(b) - pts(a))[0];
  }
  const winners = cards.filter((x) => beats(x, winner.card, led, mode, trump));
  if (winners.length) {
    if (last) return winners.sort((a, b) => str(a) - str(b))[0];
    const safe = winners.filter(boss);
    if (safe.length) return safe.sort((a, b) => str(a) - str(b))[0];
    // Not guaranteed: win only if the trick is worth it, else duck.
    const trickPts = s.trick.reduce((n, p) => n + pts(p.card), 0);
    if (trickPts >= 10) return winners.sort((a, b) => str(a) - str(b))[0];
  }
  return lowest(cards);
}

/**
 * Can any opponent still to play in this trick beat `card`?
 * Opponents who may still hold the led suit must follow it (only a higher card of that suit
 * beats us); opponents void in it may trump (Hokum).
 */
function threatened(m: CardMemory, s: BalootState, seat: number, card: Card): boolean {
  const led = s.trick.length ? suitOf(s.trick[0].card) : suitOf(card);
  const { mode, trump } = m;
  // Seats still to play after the current one in this trick.
  const leader = s.trick.length ? s.trick[0].seat : seat;
  const opps: number[] = [];
  for (let i = s.trick.length + 1; i < 4; i++) {
    const o = (leader + i) % 4;
    if (team(o) !== team(seat)) opps.push(o);
  }
  const myTrump = isTrump(card, mode, trump);
  for (const o of opps) {
    if (mayHold(m, o, led)) {
      if (myTrump && led !== trump) continue; // they must follow the led suit
      if (m.outstanding.some((x) => suitOf(x) === led && beats(x, card, led, mode, trump))) return true;
    } else if (mode === 'hokum' && trump && mayHold(m, o, trump)) {
      if (!myTrump) return true;
      if (m.outstanding.some((x) => isTrump(x, mode, trump) && beats(x, card, led, mode, trump))) return true;
    }
  }
  return false;
}

/** Card-counting play: remembers voids and outstanding trumps (the default bot). */
function choosePlaySmart(s: BalootState, seat: number, cards: Card[]): Card {
  const c = s.contract!;
  const mode: Mode = c.mode;
  const trump = c.trump;
  const m = cardMemory(s, seat);
  const pts = (x: Card) => cardPoints(x, mode, trump);
  const str = (x: Card) => strength(x, mode, trump) + (isTrump(x, mode, trump) ? 10 : 0);
  const suitLen = (su: Suit) => cards.filter((x) => suitOf(x) === su).length;
  const lowest = (xs: Card[]) =>
    xs.slice().sort((a, b) => pts(a) - pts(b) || str(a) - str(b) || suitLen(suitOf(a)) - suitLen(suitOf(b)))[0];
  const isT = (x: Card) => isTrump(x, mode, trump);
  const opps = opponentsOf(seat);

  if (s.trick.length === 0) {
    const trumps = cards.filter(isT);
    const sides = cards.filter((x) => !isT(x));
    const myTeamDeclared = team(c.declarer) === team(seat);
    // Pull trumps while the opponents may still have some — never waste them once they're out.
    if (mode === 'hokum' && myTeamDeclared && opponentsMayHaveTrumps(m)) {
      const bossTrump = trumps.find((x) => isBoss(m, x));
      if (bossTrump) return bossTrump;
    }
    // Cash side-suit winners nobody can trump.
    const cashable = sides.filter((x) => isBoss(m, x) && !opps.some((o) => mayRuff(m, o, suitOf(x))));
    if (cashable.length) return cashable.sort((a, b) => pts(b) - pts(a))[0];
    // Let partner trump a suit they're out of (when the opponents can't over-ruff it cheaply).
    if (mode === 'hokum') {
      const ruffable = sides.filter((x) => partnerCanRuff(m, suitOf(x)) && !opps.some((o) => mayRuff(m, o, suitOf(x))));
      if (ruffable.length) return lowest(ruffable);
    }
    // Otherwise lead low, avoiding suits where a lone Ten would be exposed and suits an opponent ruffs.
    const safeSides = sides.filter((x) => !opps.some((o) => mayRuff(m, o, suitOf(x))));
    const pool = safeSides.length ? safeSides : sides.length ? sides : cards;
    const unguarded = (x: Card) => {
      const su = suitOf(x);
      return cards.some((y) => suitOf(y) === su && rankOf(y) === 'T' && !isBoss(m, y)) && !isBoss(m, x);
    };
    const preferred = pool.filter((x) => !unguarded(x) && pts(x) < 10);
    return lowest(preferred.length ? preferred : pool);
  }

  const led = suitOf(s.trick[0].card);
  const wi = winningIndex(s.trick, mode, trump);
  const winner = s.trick[wi];
  const last = s.trick.length === 3;
  const trickPts = s.trick.reduce((n, p) => n + pts(p.card), 0);
  const partnerWinning = team(winner.seat) === team(seat);
  const partnerSafe = partnerWinning && (last || !threatened(m, s, winner.seat, winner.card));
  const keep = (x: Card) => isBoss(m, x) && (!isT(x) || mode === 'hokum');

  if (partnerSafe) {
    // Feed points to partner, but keep our own winners for later.
    const feed = cards.filter((x) => !beats(x, winner.card, led, mode, trump) && !keep(x));
    const pool = feed.length ? feed : cards.filter((x) => !beats(x, winner.card, led, mode, trump));
    const p = pool.length ? pool : cards;
    // Don't throw a trump honour on partner's trick when a plain card will do.
    const plain = p.filter((x) => !isT(x));
    return (plain.length ? plain : p).sort((a, b) => pts(b) - pts(a) || str(a) - str(b))[0];
  }

  const winners = cards.filter((x) => beats(x, winner.card, led, mode, trump));
  if (winners.length) {
    const byStr = winners.slice().sort((a, b) => str(a) - str(b));
    if (last) return byStr[0];
    const safe = byStr.filter((x) => !threatened(m, s, seat, x));
    if (safe.length) {
      // Partner's card is at risk or an opponent is winning: take it with the cheapest sure winner.
      if (!partnerWinning || trickPts + pts(safe[0]) >= 10) return safe[0];
    } else if (!partnerWinning && trickPts >= 10) {
      return byStr[0];
    }
  }
  // Can't (or shouldn't) win: give the fewest points, shortening a side suit to create a void.
  const nonWinners = cards.filter((x) => !beats(x, winner.card, led, mode, trump));
  const pool = nonWinners.length ? nonWinners : cards;
  const notKept = pool.filter((x) => !keep(x));
  const p = notKept.length ? notKept : pool;
  const plain = p.filter((x) => !isT(x));
  return lowest(plain.length ? plain : p);
}

/** Claim Sawa only when it is certain from what this seat can see. */
export function botSawa(s: BalootState, seat: number): boolean {
  const c = s.contract!;
  const mine = s.hands[seat];
  const gone = new Set([...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...mine]);
  const outstanding = SUITS.flatMap((su) => BALOOT_RANKS.map((r) => `${r}${su}` as Card)).filter((x) => !gone.has(x));
  return claimIsSafe(mine, outstanding, c.mode, c.trump, c.locked);
}

/** Rule-legal heuristic Baloot bot. Always returns an action from `legalActions`. */
export function balootBot(s: BalootState, seat: number, level: BotLevel = 'normal'): BalootAction {
  const legal = balootEngine.legalActions(s, seat);
  if (legal.length === 0) throw new Error(`Bot asked to act for seat ${seat} with no legal actions`);
  switch (s.phase) {
    case 'bidding':
      return chooseBid(s, seat, legal);
    case 'doubling':
      return chooseDouble(s, seat, legal);
    case 'playing': {
      if (legal.some((a) => a.type === 'declare')) return { type: 'declare' };
      if (legal.some((a) => a.type === 'sawa') && botSawa(s, seat)) return { type: 'sawa' };
      // Bots always play by the rules, even when the table allows cheating.
      const choose = level === 'easy' ? choosePlayBasic : choosePlaySmart;
      return { type: 'play', card: choose(s, seat, strictPlays(s, seat)) };
    }
    default:
      return legal.find((a) => a.type === 'nextRound') ?? legal[0];
  }
}

/** Human-feeling think time (ms). */
export function balootBotDelay(s: BalootState, seat: number): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'bidding') return 700 + posFrom(s.dealer, seat) * 50;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}

export interface ProvenCheat {
  target: number;
  trick: number;
  card: Card;
  kind: CheatKind;
}

/**
 * Exact rule breaks an observer can *prove* from public cards plus its own hand:
 *  - revoke: a player showed out of a suit, then later played that suit.
 *  - noTrump (Hokum): a player discarded against an opponent's plain winning card,
 *    later played a trump, and every card of the led suit is accounted for
 *    (so it can't have been a revoke instead).
 */
export function provenCheats(s: BalootState, observer: number): ProvenCheat[] {
  const c = s.contract;
  if (!c) return [];
  const tricks = [...s.tricks.map((t) => t.plays), ...(s.trick.length ? [s.trick] : [])];
  const seen = new Set<Card>([...tricks.flat().map((p) => p.card), ...s.hands[observer]]);
  const out: ProvenCheat[] = [];
  tricks.forEach((plays, ti) => {
    const led = suitOf(plays[0].card);
    plays.forEach((p, pi) => {
      if (team(p.seat) === team(observer) || pi === 0 || suitOf(p.card) === led) return;
      const later = tricks.slice(ti + 1).flatMap((x) => x.filter((q) => q.seat === p.seat).map((q) => q.card));
      if (later.some((x) => suitOf(x) === led)) {
        out.push({ target: p.seat, trick: ti, card: p.card, kind: 'revoke' });
        return;
      }
      if (c.mode !== 'hokum' || isTrump(p.card, c.mode, c.trump)) return;
      const before = plays.slice(0, pi);
      const w = before[winningIndex(before, c.mode, c.trump)];
      const mustTrump = team(w.seat) !== team(p.seat) && !isTrump(w.card, c.mode, c.trump);
      // Any led-suit card the target played later would already have proved a revoke above,
      // so if every led-suit card is visible somewhere, the target really was void.
      const ledAccounted = (['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'] as const).every((r) => seen.has(`${r}${led}` as Card));
      if (mustTrump && ledAccounted && later.some((x) => isTrump(x, c.mode, c.trump))) {
        out.push({ target: p.seat, trick: ti, card: p.card, kind: 'noTrump' });
      }
    });
  });
  return out;
}

/** Out-of-turn bot reaction: call out a proven cheat, naming the exact play. */
export function balootBotInterrupt(s: BalootState, seat: number): BalootAction | null {
  const options = balootEngine.legalActions(s, seat).filter((a) => a.type === 'accuse');
  if (!options.length) return null;
  for (const p of provenCheats(s, seat)) {
    const a: BalootAction = { type: 'accuse', target: p.target, trick: p.trick, card: p.card, kind: p.kind };
    if (options.some((o) => sameAction(o, a))) return a;
  }
  return null;
}
