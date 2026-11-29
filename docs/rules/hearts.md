# Hearts (هارتس) — rules as implemented

Engine: `src/games/hearts/engine.ts` · Bot: `src/games/hearts/bot.ts` · Tests: `src/games/hearts/__tests__/hearts.test.ts`

## Sources
- pagat.com — Hearts: https://www.pagat.com/reverse/hearts.html (primary; standard American Hearts plus listed variations)
- Bicycle Cards — How to play Hearts: https://bicyclecards.com/how-to-play/hearts

The two sources agree on the core game: 4 players, no partners, no trumps, hearts 1 point each and the Q♠ 13,
the 2♣ leads, hearts can't be led until broken, shooting the moon, play to 100 and the lowest score wins.
They differ on three details, which are **house rules** in the app (defaults in bold):

| Detail | pagat (standard) | Bicycle | App setting |
|---|---|---|---|
| Points (hearts / Q♠) on the first trick | allowed; banning them is a listed variation | not allowed when void in clubs | **No points on the first trick: on** (unless the hand is all hearts + Q♠) |
| Q♠ breaks hearts | no; listed as a variation | yes | **off** |
| Shooting the moon | shooter chooses: −26 to self or +26 to everyone else | +26 to everyone else | **Others +26** / Shooter −26 / Shooter's choice |
| Target | 100 | 100 (some play 50) | **100** / 50 |

Neither source says what happens on a tie for the lowest score. pagat's variations section mentions playing extra
hands until one player clearly leads; the app does that.

## Implemented rules
- 52 cards, 13 each, dealt one at a time **clockwise** starting on the dealer's left; the deal passes to the left.
- **Passing** (pagat): before play everyone picks 3 cards and passes them face down — hand 1 to the **left**, hand 2 to the
  **right**, hand 3 **across**, hand 4 **no passing**, then the cycle repeats. Players choose simultaneously and only pick up
  the cards passed to them after everyone has passed.
- **Play** clockwise. The holder of the **2♣** leads it to the first trick. Follow suit if able; otherwise play anything
  (but see the first-trick house rule). Highest card of the led suit wins; the winner leads next. No trumps.
- **Hearts can't be led** until a heart has been played (discarded) to an earlier trick, unless the leader holds only hearts.
  The Q♠ may be led at any time after the first trick.
- **Scoring**: each heart taken = 1 point, the Q♠ = 13 (26 per hand). **Shooting the moon** (taking all 13 hearts and the
  Q♠): the shooter scores 0 and everyone else +26 (default), or the shooter −26 (house rule), or — with
  **Shooter's choice** (pagat's standard rule) — the hand pauses after the last trick and the shooter picks one of the
  two. Bots pick the option that wins the game outright, avoid one that ends the game with someone else lowest, and
  otherwise the one that leaves them furthest ahead (ties → others +26).
- **End**: when someone reaches the target (≥ 100) at the end of a hand, the player with the **lowest** score wins; a tie
  for lowest plays another hand.

## UI
Pass picker (tap 3 cards, the centre shows the direction and who receives them; seats tick ✓ once they've passed),
received cards marked ★ until the first trick, points taken this hand on every seat, "hearts broken" note, hand summary
with moon banner and a per-hand score sheet (pass direction per hand). The turn timer also covers the pass: when it
runs out, every player who hasn't passed yet has a pass made for them.

## Bot
Passes the Q♠/A♠/K♠ unless it holds four or more low spades, then high hearts and cards that empty a short side suit.
Leads low from its safest suit and "smokes out" the queen with low spades; ducks under the current winner, unloads high
clubs on the point-free first trick, drops the Q♠ under a winning K/A♠ or when void, then big spades, then high hearts.
Stops a moon shot by taking a pointed trick from, or refusing to feed, a player holding all the points so far.
Over 400 hands against three random players it averages 1.8 points per hand (random players: 7.6–10.6).

## Not yet implemented (backlog)
- Omnibus (J♦ −10), Black Maria, partnership and 3/5-player Hearts.
