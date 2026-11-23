export const SUITS = ['S', 'H', 'D', 'C'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'] as const;
export type Rank = (typeof RANKS)[number];

/** A card is encoded as rank+suit, e.g. "AS" (ace of spades), "TH" (ten of hearts). */
export type Card = `${Rank}${Suit}`;

export const rankOf = (c: Card): Rank => c[0] as Rank;
export const suitOf = (c: Card): Suit => c[1] as Suit;
export const makeCard = (r: Rank, s: Suit): Card => `${r}${s}` as Card;

export function buildDeck(ranks: readonly Rank[] = RANKS): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (const r of ranks) deck.push(makeCard(r, s));
  return deck;
}

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL: Record<Rank, string> = {
  '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A',
};
export const isRed = (s: Suit) => s === 'H' || s === 'D';

export function removeCard(hand: readonly Card[], card: Card): Card[] {
  const i = hand.indexOf(card);
  if (i < 0) throw new Error(`Card ${card} not in hand`);
  return [...hand.slice(0, i), ...hand.slice(i + 1)];
}
