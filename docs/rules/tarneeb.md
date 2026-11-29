# Tarneeb (طرنيب) — rules as implemented

Sources: [pagat.com — Tarneeb](https://www.pagat.com/auctionwhist/tarneeb.html) (primary),
[Jawaker — Tarneeb rules](https://blog.jawaker.com/en/tarneeb-rules-en/). Where they conflict we follow pagat
and offer the other behaviour as a house rule.

## Table
- 4 players, partners opposite; seats numbered in play order (anticlockwise); team = seat % 2.
- 52 cards, A high … 2 low. 13 cards each, dealt one at a time starting with the player to the dealer's right.
- The deal passes to the right after each hand.

## Bidding
- Starts with the player to the dealer's right, anticlockwise. A bid is the number of tricks the team
  will win: **7 to 13**; each bid must be higher than the last.
- **A pass is final** — that player is out of the auction. Bidding goes round until only the highest
  bidder remains. A bid of 13 ends the auction at once.
- All four pass → the **same dealer** shuffles and deals again.
  House rule *Dealer must bid 7*: if the first three pass, the dealer may not pass.
- The winning bidder then names the **trump suit (tarneeb)** and leads the first trick.

## Play
- Follow suit if you can; otherwise play anything — there is **no obligation to trump**.
- Highest trump wins the trick; otherwise the highest card of the suit led. The winner leads next.

## Scoring
| Result | Bidding team | Opponents |
|---|---|---|
| Made (bid < 13) | + tricks won | 0 |
| Failed (bid < 13) | − bid | + their tricks |
| All 13 tricks without bidding 13 (Kaboot) | +16 | 0 |
| Bid 13 and made | +26 | 0 |
| Bid 13 and failed | −16 | + their tricks (house rule: ×2, pagat) |

- Game to **31** (house rule: 41, 51 or 61). The game ends after a hand where a team has reached the
  target and the scores differ; the higher score wins. Scores can go negative.

## Bot
Bids from a trick estimate (high cards, long trumps, ruffing value, +2.5 for the partner) and names its best suit.
Level **normal** (default) counts cards with the shared tracker (`src/engine/tracker.ts`): it knows each player's
shown voids and the outstanding cards, draws trumps with a boss trump only while an opponent may still hold one,
cashes plain winners only when no opponent still to play can beat or ruff them, leads into its partner's void when
the partner may ruff and no opponent can overruff, and discards from its shortest side suit. Over 3000 paired
deals (same cards, teams swapped) it beats the older **easy** play by +0.12 ± 0.05 points per deal — a small but
measurable edge. Level selection isn't exposed in the UI yet.

## Not yet implemented / backlog
- No-trump contracts (pagat basic variant), Egyptian suit-bidding with doubling, one-bid Lebanese auction.
- Throw-in for very weak hands; mandatory pass/kaboot with 10+ cards of one suit.
- Real-table cheating mode (revokes) like Baloot.
