# Spades (سبيدز) — rules as implemented

Engine: `src/games/spades/engine.ts` · Bot: `src/games/spades/bot.ts` · Tests: `src/games/spades/__tests__/spades.test.ts`

## Sources
- pagat.com — Spades: https://www.pagat.com/auctionwhist/spades.html (primary; standard partnership game, Nil, bags, variants)
- Bicycle Cards — How to play Spades: https://bicyclecards.com/how-to-play/spades (agrees on deal, bidding, breaking spades, 10/trick + 1/overtrick, 10-bag penalty, 500 target)

Both sources agree on the core game. Blind Nil, the −200 "lose" rule, and special bids (Boston, 10-for-200, etc.) are
variants (pagat lists them as such; Bicycle doesn't mention them) and are **not** implemented.

## Implemented rules
- 4 players, fixed partnerships sitting opposite. 52 cards, 13 each, **spades are always trump**.
- **Clockwise** play (unlike the Gulf/Levant games in the app). Cards dealt one at a time starting on the dealer's left; deal passes to the left after each hand.
- **Bidding**: one round, starting on the dealer's left; every player bids 1–13 tricks or **Nil** (0). No passing. A side's contract is the sum of its partners' non-Nil bids.
- **Play**: dealer's left leads the first trick. Follow suit if able; otherwise any card. **Spades may not be led until broken** (a spade has been played) unless the leader holds only spades. Highest spade wins, else highest card of the led suit; winner leads next.
- **Scoring** (per side):
  - Contract made: +10 × bid, plus +1 per overtrick ("bag").
  - Contract set: −10 × bid.
  - Nil: +100 if the Nil bidder takes no tricks, −100 otherwise; the partner's bid is scored on its own. A failed Nil's tricks do **not** count toward the partner's contract but do count as bags (pagat).
  - Both partners Nil: no contract; each Nil scored separately; any tricks are bags.
  - **Bags**: accumulated across hands; each time a side reaches 10 bags it loses 100 and 10 bags are removed (the remainder carries over).
- **Winning**: first side to the target (500 default; 300 / 200 for a shorter match). If both reach it on the same hand, the higher score wins; an exact tie plays another hand (Bicycle).

## House rules (lobby / match settings)
| Setting | Default | Notes |
|---|---|---|
| Target | 500 | 200 / 300 / 500 |
| Nil bids | on | off → minimum bid 1 (Bicycle's basic game) |
| Bag penalty | on | off → overtricks are +1 with no penalty |

## Not yet implemented (backlog)
- Blind Nil (±200, only when the side is 100+ behind, with a two-card exchange between partners — pagat).
- Optional "lose at −200", 10-for-200 / Boston bonuses.

## Bot
Trick estimate with spades trump (×1.15, tuned on 400 deals: ~97% contracts made, ~1.5 bags per side per deal in self-play). Bids Nil on hands with no spade above 10, ≤ 3 spades and no unguarded honours; never Nil when its partner already bid Nil. Nil bidder ducks with the highest losing card; partner covers a Nil partner who is still to play or winning; leads low into an opponent's Nil; ducks to avoid bags once the contract is safe and tries to set the opponents when their contract is in reach.
