import { rankOf, suitOf, SUITS, type Card, type Suit } from '../../engine/cards';
import type { BalootAction, BalootState, CheatKind } from './engine';
import { sameAction } from '../../engine/types';
import { balootEngine, strictPlays } from './engine';
import { claimIsSafe } from './sawa';
import { BALOOT_RANKS, beats, cardPoints, isHighestRemaining, isTrump, posFrom, strength, team, winningIndex, type Mode } from './rules';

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

function choosePlay(s: BalootState, seat: number, cards: Card[]): Card {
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

/** Claim Sawa only when it is certain from what this seat can see. */
export function botSawa(s: BalootState, seat: number): boolean {
  const c = s.contract!;
  const mine = s.hands[seat];
  const gone = new Set([...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...mine]);
  const outstanding = SUITS.flatMap((su) => BALOOT_RANKS.map((r) => `${r}${su}` as Card)).filter((x) => !gone.has(x));
  return claimIsSafe(mine, outstanding, c.mode, c.trump, c.locked);
}

/** Rule-legal heuristic Baloot bot. Always returns an action from `legalActions`. */
export function balootBot(s: BalootState, seat: number): BalootAction {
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
      return { type: 'play', card: choosePlay(s, seat, strictPlays(s, seat)) };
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
