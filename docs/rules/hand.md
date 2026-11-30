# Hand (هاند) — rules as implemented

Hand is the rummy game of the Arab Middle East. It is played with two packs and two jokers.
The app implements **pagat's description** (Jordan, Lebanon, Palestine). This is the only complete,
self-consistent source. The Saudi differences documented by Jawaker are available as house rules,
and each of them also appears in pagat's own list of variations. Engine: `src/games/hand/` (`melds.ts`
holds the meld logic, `engine.ts` the turn flow and scoring, `bot.ts` the bot). Tests:
`src/games/hand/__tests__/hand.test.ts`.

## Sources
- pagat.com, "Hand" (John McLeod, from Sultan Ratrout; updated 2019): https://pagat.com/rummy/hand.html
- Jawaker, "Saudi Hand Rules": https://blog.jawaker.com/en/hand-saudi-rules-en/ and https://fb.jawaker.com/en/rules/hand_saudi
- catsatcards.com "Hand" (background only): https://catsatcards.com/Games/Hand.htm

## Players, cards, direction
- Two, three or four players, each playing alone (house rule "Players", default 4). pagat: "Hand can be played
  by 2, 3 or 4 players playing as individuals, or by 4 players in fixed partnerships"; pagat gives no rule changes
  for the smaller tables, so the deal (14 each, 15 to the dealer's right), the exhausted-stock rule ("equal to the
  number of players") and the scoring are the same. Partnerships are not implemented yet.
- 106 cards: two 52-card packs and two jokers. Each physical card has its own id (`AS0` / `AS1`, `JK0` / `JK1`).
- Dealing and play go anticlockwise. In the app's seat numbering the next player is `seat + 1`.

## Deal
- 14 cards each. The player to the dealer's right gets 15 and starts by discarding one card. That
  player may do nothing else on that turn. The rest of the cards form the stock.
- **Indicator** (pagat): the top card of the stock is turned face up beside it and stays out of play.
  - If it is a suit card (2–K), the two aces of its suit are wild, and the jokers become natural aces of that suit.
  - If it is an ace, the two jokers are wild and every ace is natural.
  - If it is a joker, it is buried in the middle of the stock and the next card is turned instead.
- With the **jokers-only** house rule (Jawaker's Saudi Hand, also a pagat variation), no indicator is
  turned up: the jokers are wild and the aces are natural.

## Melds
- A **run** is 3 or more consecutive cards of one suit. The ace can be low (A-2-3) or high (Q-K-A), but a
  run can't wrap round (K-A-2 is not allowed), so a run has at most 13 cards.
- A **group** is 3 or 4 cards of the same rank, all in different suits.
- A meld may contain **only one wild card**. A wild needs at least two natural cards with it. In a run the
  wild stands for one fixed position. If the wild could go at either end, it goes at the high end unless
  the player chooses the low end (`wildHigh: false`).

## A turn
1. **Draw** from the stock, or **take** the top discard. A taken discard must go straight into a *new*
   meld together with at least two cards from your hand. In the app, taking the discard and laying down
   that meld (plus any other melds) is one action (`take`), so nobody can take a card and then fail to use it.
2. **Meld** (`meld`, a batch of melds), **lay off** single cards on any meld on the table (`layoff`), and
   **exchange** a wild on the table (`swap`):
   - in a run, give the natural card the wild stands for;
   - in a group of three natural cards and a wild, give the card of the missing suit;
   - in a group of two natural cards and a wild, give *both* missing cards at once.
   The wild goes into your hand, and you may use it straight away or keep it.
3. **Discard** one card. Every turn ends with a discard.

## Opening
- Your first melds (your **opening**) must be worth at least **51**, counted from your own hand. Taking
  the discard to open is allowed. Card values for the opening: ace 11 (also in A-2-3, unless the house rule
  counts it as 1), K/Q/J/10 are 10, other cards their face value. A wild counts as the card it stands for.
- You can't lay off or exchange wilds until you have opened. Once you have opened, even earlier in the
  same turn, any meld is allowed.
- **Going out in one turn** is the exception: an unopened player who melds every card except the
  discard in one turn does not need 51.
- You must keep at least one card to discard. On your first turn you must keep two, because you can't
  go out on your first turn.
- A single card can be added to a group of two natural cards and a wild only when doing so lets you
  go out (pagat).
- House rules: the minimum can be 61, 71 or 91 (pagat variations). With **rising opening** (Jawaker Saudi,
  pagat variation), each opening in a round must beat the previous opening by at least 1.

## End of a round
- **Going out**: meld or lay off every card except one, then discard that card.
- **Exhausted stock**: if a turn ends with only as many cards in the stock as there are players (4),
  the round ends with no score and the same dealer deals again.
- **Scoring** (pagat):

  | | Winner | Players who never opened | Players who opened |
  |---|---|---|---|
  | Normal | −30 | 100 | value of the cards left in hand |
  | **Full hand** (every card melded in one turn, no earlier melds, no lay-offs or exchanges) | −60 | 200 | twice the value of the cards left |

  Cards left in hand count 15 for a wild, 11 for an ace (including a joker that is a natural ace), 10 for
  K/Q/J/10, and face value for the rest.
- **Next dealer** (pagat): the player who scored worst in the round just played. If the dealer is among
  the tied players, the dealer deals again; otherwise the deal goes to the first tied player anticlockwise
  from the dealer. House rule: the deal simply passes to the right.

## Match
- 7 scored rounds (pagat) or 5 (Jawaker Saudi, house rule). Rounds with no score don't count.
- The lowest total wins. If players are tied for lowest, extra rounds are played until one is lowest alone.
- If the last round is dealt three times without a score, the match ends on the current totals (pagat).

## Simplifications in the app (documented, not invented rules)
- **Announcing "one / two / three cards"**: every player's card count is always shown at the table, so
  announcing happens automatically. The pagat penalty for forgetting to announce can't arise.
- **Redeal on four identical pairs**: in pagat this redeal is optional for the player who holds the pairs.
  The app doesn't offer it yet (P3).
- An unopened player going out in one turn may meld everything in one batch. pagat also lets that player
  lay off some cards in the same turn without reaching 51. The app requires 51 before any lay-off (P3).
- The Egyptian / Gulf bonus multipliers that pagat mentions (discarding a wild as the 15th card, one-colour
  or one-suit full hands, up to −960) are not implemented (P3).

## Open questions for the owner
1. **Jawaker Saudi scoring**: Jawaker says points are added "for players who laid down sets: 11 per Ace and
   15 per joker". It is unclear whether this means cards left in hand (as pagat says) or also cards on the
   table. The app uses pagat's rule (cards left in hand).
2. **Saudi wild cards**: Jawaker says jokers "can stand in for any card the player does not hold". The
   jokers-only rule plus one wild per meld is our reading of that. Jawaker doesn't say whether one meld may
   hold both jokers.
3. **Rising opening**: Jawaker's wording ("each new laydown must total more than the previous laydown")
   could also apply to every lay-down after opening, not just to openings. The app applies it to openings,
   which is the version pagat lists.
4. Partnerships (pagat) are not implemented yet (2–4 individual players are, since 2026-11-30). pagat does not mention five players.
