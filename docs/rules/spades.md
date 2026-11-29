# Spades (سبيدز) — rules as implemented

Engine: `src/games/spades/engine.ts` · Bot: `src/games/spades/bot.ts` · Tests: `src/games/spades/__tests__/spades.test.ts`

## Sources
- pagat.com — Spades: https://www.pagat.com/auctionwhist/spades.html (primary; standard partnership game, Nil, bags, variants)
- Bicycle Cards — How to play Spades: https://bicyclecards.com/how-to-play/spades (agrees on deal, bidding, breaking spades, 10/trick + 1/overtrick, 10-bag penalty, 500 target)

Both sources agree on the core game. Blind Nil is a pagat variant (Bicycle doesn't mention it) and is available as a
**house rule, off by default**. The −200 "lose" rule and special bids (Boston, 10-for-200, etc.) are not implemented.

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
| Blind Nil | off | pagat variant, see below (turning it on also turns Nil bids on) |

## Blind Nil (house rule)
Source: pagat "Spades" § Blind Nil. As implemented:
- Only a player whose side is **at least 100 points behind** may bid it ("usually agreed" — pagat). Such players'
  cards stay **face down** at the deal; on their turn to bid they choose **Blind Nil** or **See my cards**
  (after looking, only normal bids are possible).
- Worth **+200 / −200**. Like Nil, the bidder's tricks don't count toward the partner's bid but are bags.
- **No Blind Double Nil**: once a player bids Blind Nil, their partner must look at their cards (pagat mentions Blind
  Double Nil only as a rare variant).
- After the bidding, the Blind Nil bidder passes **two cards** face down to their partner, who then passes **two
  cards** back (any two, including ones just received); then the dealer's left leads as usual. Only the two
  partners see the exchanged cards; they're marked ★ in the hand until the first trick is complete.
- Not implemented variants (pagat): 50/100 values, half penalty, no exchange, one card + suit request, "no bag
  penalty with Blind Nil".
- Bots bid Blind Nil only when their side is **200+** behind; when passing they give away their two highest cards
  (spades first) and return their two lowest non-spades. A human whose turn timer runs out is played by the bot
  logic, so a timeout at the face-down prompt picks Blind Nil only in that 200+ situation.

## Not yet implemented (backlog)
- Optional "lose at −200", 10-for-200 / Boston bonuses.

## Bot
Trick estimate with spades trump (×1.15, tuned on 400 deals: ~97% contracts made, ~1.5 bags per side per deal in self-play). Bids Nil on hands with no spade above 10, ≤ 3 spades and no unguarded honours; never Nil when its partner already bid Nil. Nil bidder ducks with the highest losing card; partner covers a Nil partner who is still to play or winning; leads low into an opponent's Nil; ducks to avoid bags once the contract is safe and tries to set the opponents when their contract is in reach.
