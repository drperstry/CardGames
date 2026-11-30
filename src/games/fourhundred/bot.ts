import { rankOf, RANKS, suitOf, SUITS, type Card } from '../../engine/cards';
import { goodLeadForPartnerRuff, isBoss as memBoss, opponentsMayHaveTrumps, secureAgainstLater, trickMemory } from '../../engine/tracker';
import { beats, fourHundredEngine, legalCards, partner, requiredTotal, team, tricksPerSeat, TRUMP, winningIndex, type FourHundredAction, type FourHundredState } from './engine';

const strength = (c: Card) => RANKS.indexOf(rankOf(c));
const cost = (c: Card) => (suitOf(c) === TRUMP ? 100 : 0) + strength(c);
const cheapest = (xs: Card[]) => xs.slice().sort((a, b) => cost(a) - cost(b))[0];
const priciest = (xs: Card[]) => xs.slice().sort((a, b) => cost(b) - cost(a))[0];

/** Tricks this hand alone is likely to take with hearts as trump (individual bid, no partner bonus). */
export function estimateTricks(hand: readonly Card[]): number {
  let n = 0;
  const trumps = hand.filter((c) => suitOf(c) === TRUMP).length;
  for (const s of SUITS) {
    const ranks = hand.filter((c) => suitOf(c) === s).map(rankOf);
    const len = ranks.length;
    if (s === TRUMP) {
      if (ranks.includes('A')) n += 1;
      if (ranks.includes('K')) n += len >= 2 ? 0.9 : 0.4;
      if (ranks.includes('Q')) n += len >= 3 ? 0.7 : 0.25;
      if (ranks.includes('J') && len >= 4) n += 0.4;
      n += Math.max(0, len - 4) * 0.9; // long trumps
    } else {
      if (ranks.includes('A')) n += len <= 5 ? 0.95 : 0.7;
      if (ranks.includes('K') && len >= 2) n += len <= 4 ? 0.6 : 0.35;
      if (ranks.includes('Q') && len >= 3 && len <= 4) n += 0.2;
      if (len <= 1 && trumps >= 2) n += (2 - len) * 0.4; // ruffing value
    }
  }
  return n;
}

function chooseBid(s: FourHundredState, seat: number, legal: FourHundredAction[]): FourHundredAction {
  const bids = legal.flatMap((a) => (a.type === 'bid' ? [a.bid] : []));
  const min = bids[0];
  const est = estimateTricks(s.hands[seat]);
  let bid = Math.max(min, Math.min(13, Math.floor(est + 0.5)));
  if (seat === s.dealer) {
    // Dealer: lift the bid to save the deal only if it is within reach; otherwise let it be thrown in.
    const others = s.bids.reduce<number>((a, b) => a + (b ?? 0), 0);
    const need = requiredTotal(s.scores, s.config) - others;
    if (bid < need && need <= est + 2) bid = need;
  }
  return { type: 'bid', bid: Math.max(min, Math.min(13, bid)) };
}

function choosePlay(s: FourHundredState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  const played = new Set(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  const won = tricksPerSeat(s.tricks);
  const bids = s.bids as number[];
  const need = (x: number) => Math.max(0, bids[x] - won[x]);
  const isBoss = (c: Card) =>
    RANKS.slice(strength(c) + 1).every((r) => played.has(`${r}${suitOf(c)}` as Card) || hand.includes(`${r}${suitOf(c)}` as Card));
  const mate = partner(seat);
  const wantTricks = need(seat) > 0;

  if (s.trick.length === 0) {
    const trumps = cards.filter((c) => suitOf(c) === TRUMP);
    const trumpBoss = trumps.find(isBoss);
    // Draw trumps when we hold the top one and plenty of them.
    if (wantTricks && trumpBoss && trumps.length >= 4) return trumpBoss;
    const bosses = cards.filter((c) => suitOf(c) !== TRUMP && isBoss(c));
    if (bosses.length && (wantTricks || need(mate) === 0)) return priciest(bosses);
    const plain = cards.filter((c) => suitOf(c) !== TRUMP);
    return cheapest(plain.length ? plain : cards);
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick)];
  const last = s.trick.length === 3;
  const mateWinning = w.seat === mate;
  // Don't take a trick the partner is winning and needs, unless we need it and they don't.
  if (mateWinning && (last || isBoss(w.card) || suitOf(w.card) === TRUMP)) {
    if (!(wantTricks && need(mate) === 0)) return cheapest(cards);
  }
  const winners = cards.filter((c) => beats(c, w.card, led));
  // Winning still hurts opponents who need tricks, so take cheap sure wins even when our bid is made.
  const opponentNeeds = need(w.seat) > 0 && team(w.seat) !== team(seat);
  if (winners.length && (wantTricks || opponentNeeds)) {
    const cheap = cheapest(winners);
    if (last || isBoss(cheap) || suitOf(cheap) === TRUMP) return cheap;
    const boss = winners.find(isBoss);
    if (boss) return boss;
  }
  return cheapest(cards);
}

/**
 * Card-counting play (shared tracker): knows voids and outstanding cards, so it only cashes
 * winners the opponents still to play can neither beat nor ruff, stops drawing trumps once
 * the opponents are out, leads into a partner's void when the partner still needs tricks, and
 * keeps track of who still needs tricks (extra tricks score nothing in 400, but every trick
 * taken from an opponent who needs it can break their bid).
 */
function choosePlaySmart(s: FourHundredState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick);
  if (cards.length === 1) return cards[0];
  const m = trickMemory(hand, s.tricks.map((t) => t.plays), s.trick, seat, TRUMP);
  const won = tricksPerSeat(s.tricks);
  const bids = s.bids as number[];
  const need = (x: number) => Math.max(0, bids[x] - won[x]);
  const mate = partner(seat);
  const wantTricks = need(seat) > 0;
  const oppNeed = need((seat + 1) % 4) + need((seat + 3) % 4);
  const plain = cards.filter((c) => suitOf(c) !== TRUMP);
  /** Throw-away: lowest card of the shortest plain suit (works towards a void), keeping trumps. */
  const discard = () => {
    if (!plain.length) return cheapest(cards);
    const bySuit = SUITS.map((su) => plain.filter((c) => suitOf(c) === su)).filter((xs) => xs.length);
    bySuit.sort((a, b) => a.length - b.length || strength(cheapest(a)) - strength(cheapest(b)));
    const pick = bySuit.find((xs) => !(xs.length === 1 && memBoss(m, xs[0]))) ?? bySuit[0];
    return cheapest(pick);
  };

  if (s.trick.length === 0) {
    const trumps = cards.filter((c) => suitOf(c) === TRUMP);
    const oppTrumps = opponentsMayHaveTrumps(m);
    const bossTrump = trumps.find((c) => memBoss(m, c));
    // Draw the opponents' trumps while our side still needs tricks.
    if ((wantTricks || need(mate) > 0) && oppTrumps && bossTrump && trumps.length >= 3) return bossTrump;
    // Cash plain winners nobody can beat or ruff — good for us, and denies the opponents.
    const sure = plain.filter((c) => memBoss(m, c) && secureAgainstLater(m, c, []));
    if (sure.length && (wantTricks || oppNeed > 0)) return priciest(sure);
    // Give a partner who still needs tricks a ruff.
    if (need(mate) > 0) {
      const ruffLead = plain.filter((c) => goodLeadForPartnerRuff(m, suitOf(c)));
      if (ruffLead.length) return cheapest(ruffLead);
    }
    // Opponents out of trumps: our boss trumps are winners too.
    if (!oppTrumps && bossTrump && (wantTricks || oppNeed > 0)) return bossTrump;
    return discard();
  }

  const led = suitOf(s.trick[0].card);
  const w = s.trick[winningIndex(s.trick)];
  const last = s.trick.length === 3;
  const mateWinning = w.seat === mate;
  const follow = () => (suitOf(cards[0]) === led ? cheapest(cards) : discard());
  if (mateWinning && (last || memBoss(m, w.card) || suitOf(w.card) === TRUMP || secureAgainstLater(m, w.card, s.trick))) {
    // Partner has it. Overtake only if we need the trick and they don't.
    if (!(wantTricks && need(mate) === 0)) return follow();
  }
  // Is there any point in winning? Our bid, or stopping an opponent who needs it (the current winner or one still to play).
  const worth = wantTricks || oppNeed > 0;
  const winners = cards.filter((c) => beats(c, w.card, led));
  if (winners.length && worth) {
    const ordered = winners.slice().sort((a, b) => cost(a) - cost(b));
    if (last) return ordered[0];
    const secure = suitOf(ordered[0]) === TRUMP ? ordered[0] : ordered.find((c) => secureAgainstLater(m, c, s.trick));
    if (secure) return secure;
    if (!mateWinning && suitOf(ordered[0]) === TRUMP && led !== TRUMP) return ordered[0];
  }
  return follow();
}

export type BotLevel = 'easy' | 'normal';

export function fourHundredBot(s: FourHundredState, seat: number, level: BotLevel = 'normal'): FourHundredAction {
  const legal = fourHundredEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'bidding':
      return chooseBid(s, seat, legal);
    case 'playing':
      return { type: 'play', card: level === 'easy' ? choosePlay(s, seat) : choosePlaySmart(s, seat) };
    default:
      return legal[0];
  }
}

export function fourHundredBotDelay(s: FourHundredState): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'bidding') return 800;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
