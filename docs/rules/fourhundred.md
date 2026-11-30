# 400 (أربعمية) — rules as implemented

Also called "41" or "Tarneeb 400". Played in Lebanon, Syria, Palestine, Jordan and Iraq.

Sources:
- [pagat.com — Forty-One (41 / 400)](https://www.pagat.com/auctionwhist/41.html) — base game and the Lebanese 400 point table.
- [Jawaker — Tarneeb 400 rules](https://blog.jawaker.com/en/tarneeb400-rules-en/) — the scoring most app players know.
- [Wikipedia — 400 (card game)](https://en.wikipedia.org/wiki/400_(card_game)).

All three agree on the framework below. Where they disagree, the app offers each documented version as a
house rule and picks a default (see "Choices and open questions").

## Table
- 4 players, partners opposite; seats in play order (anticlockwise); team = seat % 2.
- 52 cards, A high … 2 low. **Hearts are always trump.**
- Deal 13 each, anticlockwise starting with the dealer's right, in packets of 1-2-2-2-2-2-2 (pagat).
  The deal passes to the right after each hand.

## Bidding
- One round only, starting at the dealer's right and ending with the dealer. **No passing**, no suit named.
- Each player bids how many tricks **they personally** will take: 2 to 13.
- Minimum bid rises with the player's own score (all three sources): **3 at 30+, 4 at 40+, 5 at 50+**.
  *(house rule, default on)*
- The four bids must total at least **11**, otherwise the hand is thrown in and the deal passes to the next
  player (pagat, Wikipedia). The table shows "Bids too low — new deal".
  - House rule *Required total rises* (Jawaker, Wikipedia): 12 / 13 / 14 once **any** player has 30 / 40 / 50.
    Default off (see open questions).

## Play
- The player on the dealer's right leads the first trick. Follow suit if you can; otherwise play any card —
  there is no obligation to trump. Highest heart wins, otherwise the highest card of the led suit.
  The winner leads next.

## Scoring (per player)
A player who takes at least their bid scores the bid's value; extra tricks are worth nothing.
A player who takes fewer **loses** the same value.

| Bid | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Jawaker (default) | 2 | 3 | 4 | 10 | 12 | 14 | 16 | 27 | 40 | 40 | 40 | 40 |
| pagat (Lebanese 400) | 2 | 3 | 4 | 10 | 12 | 14 | 16 | 27 | 30 | 33 | 36 | wins/loses the game |

- On 30+ points, a bid of 5 scores 5 and 6 scores 6 (7 still 14) — Jawaker table and Wikipedia.
  *(house rule, default on)*. The player's score **before** the deal decides this.
- pagat 13: taking all 13 tricks wins the game for the team at once, whatever the partner's score; failing
  loses the game.

## Winning
- A team wins when **one partner reaches 41** (house rule: 44, pagat) **and the other partner is above 0**.
- If both teams qualify on the same deal, the higher partnership total wins (pagat); if the totals are equal,
  play continues.

## Choices and open questions (for the owner)
1. **Bids 10–13**: Jawaker = 40 each; pagat = 30/33/36 and 13 decides the game; Wikipedia = a made 10 wins.
   Default Jawaker because most players learn the game there. pagat's version is a house rule; Wikipedia's is not offered.
2. **Required total**: Jawaker and Wikipedia mention 12/13/14 at 30/40/50 but don't say whose score
   counts. We use the highest score at the table. Default off until confirmed.
3. **Failed bid**: pagat says you lose the bid's table value. Jawaker only says "subtracted". Wikipedia's example
   (failed 5 = −10) matches pagat, so we use the table value.
4. Not implemented (mentioned only by Wikipedia): redeal for a hand with no court cards, claiming the
   remaining tricks, partner-communication penalties, playing on to 51 when two opponents both reach 41.
5. pagat's Syrian base game (bids from 1, 1–6 at face value, 7+ doubled) is not offered yet.

## Bot (implementation notes)
- Bidding: individual trick estimate; the dealer lifts the last bid to save the deal only when it is within reach.
- Play, level "Strong" (default): card counting with the shared tracker (`src/engine/tracker.ts`) — knows
  voids and outstanding cards, cashes winners only when no later opponent can beat or ruff them, draws
  trumps while the opponents may still hold some and our side still needs tricks, leads into the partner's
  void when the partner still needs tricks, and only fights for a trick when it helps its own bid or can
  break an opponent's. Level "Easy" is the original play without card memory.
- Measured: +0.34 ± 0.05 points per deal per team for Strong vs. Easy over 3000 paired deals (same cards,
  teams swapped).
