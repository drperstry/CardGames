import { rankOf, RANKS, suitOf, SUITS, type Card } from '../../engine/cards';
import { beats, legalCards, partner, spadesEngine, team, tricksPerSeat, TRUMP, winningIndex, type SpadesAction, type SpadesState } from './engine';

const strength = (c: Card) => RANKS.indexOf(rankOf(c));
const cost = (c: Card) => (suitOf(c) === TRUMP ? 100 : 0) + strength(c);
const cheapest = (xs: Card[]) => xs.slice().sort((a, b) => cost(a) - cost(b))[0];
const priciest = (xs: Card[]) => xs.slice().sort((a, b) => cost(b) - cost(a))[0];

/** Tricks this hand is likely to take with spades as trump. */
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
      n += Math.max(0, len - 4) * 0.9;
    } else {
      if (ranks.includes('A')) n += len <= 5 ? 0.95 : 0.7;
      if (ranks.includes('K') && len >= 2) n += len <= 4 ? 0.65 : 0.35;
      if (ranks.includes('Q') && len >= 3 && len <= 4) n += 0.2;
      if (len <= 1 && trumps >= 2) n += (2 - len) * 0.45;
    }
  }
  return n;
}

/** A hand safe enough to bid Nil: no high spades, few spades, no unguarded high cards. */
export function goodNil(hand: readonly Card[]): boolean {
  const spades = hand.filter((c) => suitOf(c) === TRUMP);
  if (spades.length > 3 || spades.some((c) => strength(c) >= RANKS.indexOf('J'))) return false;
  for (const s of SUITS) {
    if (s === TRUMP) continue;
    const ranks = hand.filter((c) => suitOf(c) === s).map(strength).sort((a, b) => a - b);
    if (ranks.includes(RANKS.indexOf('A'))) return false;
    // A king or queen needs low cards beneath it to be ducked safely.
    if (ranks.some((r) => r >= RANKS.indexOf('Q')) && ranks.filter((r) => r <= RANKS.indexOf('6')).length < 2) return false;
  }
  return estimateTricks(hand) < 1.6;
}

function chooseBid(s: SpadesState, seat: number): SpadesAction {
  const hand = s.hands[seat];
  const mateBid = s.bids[partner(seat)];
  if (s.config.allowNil && mateBid !== 0 && goodNil(hand)) return { type: 'bid', bid: 0 };
  const est = estimateTricks(hand);
  let bid = Math.max(1, Math.min(13, Math.round(est * 1.15)));
  // Partner bid Nil: we must carry the side, so bid what we have but don't overreach.
  if (mateBid === 0) bid = Math.max(1, Math.floor(est));
  return { type: 'bid', bid };
}

function choosePlay(s: SpadesState, seat: number): Card {
  const hand = s.hands[seat];
  const cards = legalCards(hand, s.trick, s.spadesBroken);
  const played = new Set(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  s.trick.forEach((p) => played.add(p.card));
  const won = tricksPerSeat(s.tricks);
  const bids = s.bids as number[];
  const mate = partner(seat);
  const isBoss = (c: Card) =>
    RANKS.slice(strength(c) + 1).every((r) => played.has(`${r}${suitOf(c)}` as Card) || hand.includes(`${r}${suitOf(c)}` as Card));

  // ── Nil bidder: never win a trick if it can be avoided.
  if (bids[seat] === 0 && won[seat] === 0) {
    if (s.trick.length === 0) return cheapest(cards);
    const w = s.trick[winningIndex(s.trick)];
    const losers = cards.filter((c) => !beats(c, w.card));
    if (losers.length) return priciest(losers); // shed the most dangerous card that still loses
    return cheapest(cards);
  }

  const teamBid = (t: number) => [t, t + 2].reduce((a, x) => a + (bids[x] === 0 ? 0 : bids[x]), 0);
  const teamWon = (t: number) => [t, t + 2].reduce((a, x) => a + (bids[x] === 0 ? 0 : won[x]), 0);
  const myTeam = team(seat);
  const weNeed = Math.max(0, teamBid(myTeam) - teamWon(myTeam));
  const mateNil = bids[mate] === 0 && won[mate] === 0;
  const oppNil = [1 - myTeam, 3 - myTeam].find((x) => bids[x] === 0 && won[x] === 0);
  const theyNeed = Math.max(0, teamBid(1 - myTeam) - teamWon(1 - myTeam));
  const tricksLeft = 13 - s.tricks.length;
  // Set the opponents if their contract is in reach of being broken.
  const canSet = theyNeed > 0 && theyNeed > tricksLeft - weNeed - 1;
  const wantTricks = weNeed > 0 || canSet;

  if (s.trick.length === 0) {
    const trumps = cards.filter((c) => suitOf(c) === TRUMP);
    const bosses = cards.filter((c) => suitOf(c) !== TRUMP && isBoss(c));
    // Leading low into an opponent's Nil tries to make them win a trick.
    if (oppNil !== undefined && !mateNil) return cheapest(cards.filter((c) => suitOf(c) !== TRUMP).length ? cards.filter((c) => suitOf(c) !== TRUMP) : cards);
    if (mateNil && bosses.length) return priciest(bosses); // win the lead so partner can duck
    if (wantTricks) {
      const trumpBoss = trumps.find(isBoss);
      if (trumpBoss && trumps.length >= 4) return trumpBoss;
      if (bosses.length) return priciest(bosses);
    }
    const plain = cards.filter((c) => suitOf(c) !== TRUMP);
    return cheapest(plain.length ? plain : cards);
  }

  const w = s.trick[winningIndex(s.trick)];
  const last = s.trick.length === 3;
  const winners = cards.filter((c) => beats(c, w.card));

  // Protect a Nil partner: if they are still to play, or currently winning, take the trick high.
  if (mateNil) {
    const mateStillToPlay = !s.trick.some((p) => p.seat === mate);
    if (w.seat === mate || mateStillToPlay) {
      if (winners.length) return priciest(winners);
    }
    if (w.seat !== mate && !mateStillToPlay) return cheapest(cards);
  }

  // Opponent bid Nil and is currently winning: don't overtake them.
  if (oppNil !== undefined && w.seat === oppNil) return cheapest(cards.filter((c) => !beats(c, w.card)).length ? cards.filter((c) => !beats(c, w.card)) : cards);

  if (w.seat === mate && (last || isBoss(w.card) || suitOf(w.card) === TRUMP)) return cheapest(cards);

  if (winners.length && wantTricks) {
    const cheap = cheapest(winners);
    if (last || isBoss(cheap) || suitOf(cheap) === TRUMP) return cheap;
    const boss = winners.find(isBoss);
    if (boss) return boss;
  }
  // Contract safe: avoid bags by ducking with the highest card that still loses.
  if (!wantTricks) {
    const losers = cards.filter((c) => !beats(c, w.card));
    if (losers.length) return priciest(losers);
  }
  return cheapest(cards);
}

/** Behind by this much, a bot gambles on Blind Nil (it needs a big swing to catch up). */
export const BOT_BLIND_NIL_DEFICIT = 200;

/**
 * Blind Nil exchange. The bidder gives away its two most dangerous cards (high spades first);
 * the partner sends back its two lowest non-spades, which are the easiest cards to duck with.
 */
export function chooseExchange(s: SpadesState, seat: number): Card[] {
  const hand = s.hands[seat];
  if (s.exchange!.stage === 'give') return hand.slice().sort((a, b) => cost(b) - cost(a)).slice(0, 2);
  const given = s.exchange!.given;
  const pool = hand.filter((c) => !given.includes(c));
  return (pool.length >= 2 ? pool : hand).slice().sort((a, b) => cost(a) - cost(b)).slice(0, 2);
}

export function spadesBot(s: SpadesState, seat: number): SpadesAction {
  const legal = spadesEngine.legalActions(s, seat);
  if (!legal.length) throw new Error(`Bot has no legal action for seat ${seat}`);
  switch (s.phase) {
    case 'bidding': {
      if (!s.looked[seat]) {
        const deficit = s.scores[1 - team(seat)] - s.scores[team(seat)];
        const canBlind = legal.some((a) => a.type === 'blindNil');
        return canBlind && deficit >= BOT_BLIND_NIL_DEFICIT ? { type: 'blindNil' } : { type: 'look' };
      }
      return chooseBid(s, seat);
    }
    case 'exchange':
      return { type: 'exchange', cards: chooseExchange(s, seat) };
    case 'playing':
      return { type: 'play', card: choosePlay(s, seat) };
    default:
      return legal[0];
  }
}

export function spadesBotDelay(s: SpadesState): number {
  if (s.phase === 'roundOver') return 2500;
  if (s.phase === 'bidding' || s.phase === 'exchange') return 800;
  return 550 + (s.trick.length === 3 ? 350 : 0);
}
