# Hokm (حكم) — rules as implemented

Hokm ("command", from the Hakem — "ruler" — who commands the trump) is a partnership trick-taking game
from Iran that is also played in Iraq and around the Gulf. It is a fast, short-hand game: a hand ends as
soon as one side has seven tricks.

## Sources
- pagat.com, *Hokm* — https://www.pagat.com/whist/hokm.html (4-, 3- and 2-player rules)
- jahanshiri.ir, *Hokm (card game)* — https://www.jahanshiri.ir/cardgames/en/hokm (Persian-run rules site; 4-, 3- and 2-player rules)
- Cross-checked: gamerules.com / officialgamerules.org summaries agree on the scoring (1 / kot 2 / Hakem kot 3, game to 7).

pagat and jahanshiri.ir agree on **every** rule of the four-player game below, so there is no hold.

## Players and direction
- 4 players in two fixed partnerships, partners opposite. Deal and play go **anticlockwise**.
- 52 cards, A K Q J 10 9 8 7 6 5 4 3 2 in every suit.

## Choosing the first Hakem
- Cards are dealt face up one at a time, anticlockwise, until someone gets an **ace**: that player is
  the Hakem. (Both sources.)
- In real life dealing continues until a second ace picks the Hakem's partner, and players change seats
  so partners sit opposite. **App adaptation:** partnerships are already fixed by the seats (and can be
  arranged in the online waiting room), so only the first ace is drawn. The face-up cards of the last
  round of that draw are shown on the table with the player's name under each, the ace highlighted.
- The app starts the face-up draw with seat 0 (the host). Neither source says who starts flipping.

## Deal
- The **dealer is the player to the Hakem's left**; the Hakem (dealer's right) gets the first cards.
- 13 cards each in three rounds of **5, 4, 4**, anticlockwise from the Hakem.
- The deal pauses after the Hakem's first five cards: the Hakem names trump from those five only.
  jahanshiri.ir: "before his partner is dealt". In the app nobody else holds cards while the Hakem
  chooses (the opponents' and partner's card counts show 0), then everyone receives their 13.
- (Cutting by the Hakem's partner is not modelled: the shuffle is seeded and fair.)

## Play
- The Hakem leads the first trick. Follow suit if you can; otherwise play any card — there is no
  obligation to trump. Highest trump wins, otherwise the highest card of the suit led. The winner leads.
- The hand **ends as soon as a side has 7 tricks**; the remaining cards are not played.

## Scoring (per hand)
| Result | Points |
|---|---|
| A side reaches 7 tricks, the other has at least one | 1 |
| The Hakem's side takes the first 7 tricks (**kot**) | 2 |
| The opponents take the first 7 tricks (**Hakem kot**) | 3 |

- First side to **7 points** wins the match. The app also offers 3 or 5 as a quick match (lobby
  setting; 7 is the default and the only value the sources give).

## Next hand
- The Hakem's side won: the same player stays Hakem and the same dealer deals again.
- The other side won: the old Hakem becomes the dealer and the player to the Hakem's **right** becomes
  the new Hakem.
- In the app the next dealer presses "Deal next round" (bots do it themselves; the turn timer presses it
  for a human who doesn't).

## Bot
- Trump: the longest suit among the first five, ties broken by honours (A 4, K 3, Q 2, J 1).
- Play: the shared card-counting tracker (`src/engine/tracker.ts`) — cash only winners the later
  opponents can neither beat nor ruff, draw trumps on the Hakem's side while the opponents may still
  hold some, lead into the partner's void, don't overtake a partner's secure trick.
- On the first hand the bot Hakem waits ~2.8 s before naming trump so everyone can see the ace draw.

## Two players (house rule "Players: 2 · head to head")
pagat and jahanshiri.ir describe the two-player game the same way, so it is implemented as written:
- **First Hakem:** cards face up one at a time, alternately to the two players (seat 0 first), until an
  ace; the other player is the dealer.
- **Deal:** five cards to the Hakem and five to the dealer; the other 42 cards are the face-down stock.
- **Trump:** the Hakem names trump from their five cards.
- **Opening discard:** the Hakem discards 3 and the other player 2, face down. Both discards are hidden
  from the other player, so the app lets both discard at the same time (same information as discarding
  in turn).
- **Draw:** Hakem first, alternately. On your turn you look at the top card of the stock (only you see
  it). Keep it — the next card is then discarded face down after you see it — or discard it and take the
  next card, which you must keep. 21 turns empty the stock: both hold 13, 26 cards are out of play.
  The other player sees *which* card you kept (top or next) but not the cards; you see your own
  discards (you may remember them at a real table).
- **Play and scoring:** as with four: Hakem leads, follow suit or play anything, the hand ends when a
  player has 7 tricks; 1 point, kot 2 (Hakem takes the first 7) or 3 (the Hakem's opponent takes the
  first 7). First to 7 points (3/5 quick match). The Hakem keeps the role after a win; otherwise the old
  Hakem deals and the other player becomes Hakem.
- **Bot:** discards and draws by a keep value (trumps first, then high cards, a little for length);
  keeps a stock card when it is a trump, a queen or better, or lengthens a long suit; plays with the
  shared card tracker (head-to-head aware: no partner logic; the 26 discards count as "may be out").

## Open questions / variants not implemented
- **3 players** (51 cards, one 2 removed, 17 each, a hand is won by the first player whose tricks can't
  be equalled): pagat says a 7-7-3 tie gives the hand to the third player; a catsatcards summary gives it
  to the player with the fewest tricks — the same here, but other splits may differ. Not implemented
  until the owner wants it.
- Some players reportedly play all 13 tricks or score "sar" bonuses in regional variants; no written
  source was found, so they are not offered.
