# Tarneeb (طرنيب) — rules as implemented

Sources: [pagat.com — Tarneeb](https://www.pagat.com/auctionwhist/tarneeb.html) (primary),
[Jawaker — Tarneeb rules](https://blog.jawaker.com/en/tarneeb-rules-en/),
[Jawaker — Tarneeb Masrawy](https://blog.jawaker.com/en/tarneeb-masrawy-rules-en/) (Egyptian, for comparison),
[RulesPal — Tarneeb](https://rulespal.com/tarneeb/rulebook) (repeats pagat's doubled-contract example). Where they conflict we follow pagat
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

## Variants and house rules (2026-11-30, all from pagat)

### Egyptian Tarneeb (`variant: 'egyptian'`)
- Each bid names a number of tricks **and** the trump: denominations rank **♣ < ♦ < ♥ < ♠ < No trump**.
  To overcall, bid the same number in a higher denomination or a higher number in any. Lowest 7♣, highest 13 NT.
- On your turn: pass, bid higher, or **double** if the high bid is an opponent's (and not already doubled).
  Passing or doubling does **not** stop you from bidding later — even the high bidder may raise.
- The auction ends after **a full round of four calls without a bid** (three passes don't end it). A double is
  not a bid, so a doubled contract can stand; a new bid cancels the double. All four pass at the start → the
  same dealer redeals (or the dealer must bid, with that house rule).
- The declarer leads; trump (or No trump) is as bid. No trick-taking change except that under No trump no card trumps.
- **Doubling** multiplies only the bidding side's gain or loss; the opponents' tricks on a failed contract are not
  doubled. pagat's example (10♥ doubled): 11 tricks = 22; 8 tricks = −20 and the opponents 5; 13 tricks = 32
  (kaboot 16 × 2). Tested exactly.
- House rule **Redouble** (pagat: "some players allow"): the bidding side may answer a double, ×4.
- Choosing Egyptian in the lobby sets the target to 41 (pagat: "usually 41"); it can be changed.

### Lebanese one-bid auction (`auction: 'oneBid'`, classic only)
pagat: "each player is allowed only one bid… the dealer, who bids last, needs only to equal the highest bid". Each
player passes or bids once, higher than the current high; the dealer may equal it and then becomes the bidder.
After the dealer speaks the high bidder names trump. A 13 doesn't stop the dealer from equalling it. All pass →
same dealer redeals (dealer-must-bid applies).

### No trump in the classic game (`noTrump`)
pagat: "there is also the option to announce that the hand will be played without trumps". When on, the declarer
may name No trump instead of a suit. pagat gives no separate score for it, so it scores like any other contract
(see open questions).

### Throw-ins (`throwIns`)
- A hand with "no card that could take a trick if an opponent led the suit from the top down" — no ace, no king
  in a suit of 2+, no queen in a suit of 3+, no jack in a suit of 4+ — may be thrown in before its owner's first
  call; **the next dealer** deals.
- A hand with **10+ cards of one suit** must pass, bid 13 (any 13 in Egyptian; doubling is still allowed) or throw
  in; **the same dealer** redeals.
- The table shows the reason and a Throw-in button, and "X threw in — new deal" afterwards.

### Bot in the variants
Picks the denomination with the best trick estimate; prefers No trump on a hand with every suit stopped when its
No-trump estimate is within a trick of the best suit. Doubles when its own defensive tricks plus ~1.5 from the
partner should set the contract; redoubles when its side's estimate is 1.5 tricks over the bid. Throws in every
worthless hand; with 10+ of a suit bids 13 only when its estimate is 12+.

## Open questions (for the owner)
- Jawaker's *Tarneeb Masrawy* differs from pagat's Egyptian game: suit order ♣ < ♠ < ♥ < ♦, no No trump, no
  redouble, a "Dakak" rule (a ≤4-point hand lets its team open at 8) and "out of call" with 9+ of a suit. We follow
  pagat; say if the Jawaker version should be added as an option.
- Should No trump score differently from a suit contract (pagat gives no number)?
- Egyptian bid of 13: we keep 26 / −16 (× the double), as in the basic game.

## Not yet implemented / backlog
- Real-table cheating mode (revokes) like Baloot.
- Score sheet per hand (history exists in the engine).
