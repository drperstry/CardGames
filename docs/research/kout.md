# Kout Bo 4 / Bo 6 (كوت بو ستة) — research notes (not yet implemented)

Only one public source exists: Jawaker ([Bo 6](https://blog.jawaker.com/en/koutbo6-rules-en/),
[Bo 4](https://blog.jawaker.com/en/koutbo4-rules-en/)). pagat.com has no Kout page.

## Clear from the source
- Bo 6: 6 players, 2 teams of 3, 52 cards + red and black joker = 54, 9 cards each. Bo 4: 2 teams of 2,
  remove 2–5 and the red 6s → 36 cards, 9 each. Anticlockwise.
- Ranking: red joker > ace of trump (Hukm) > black joker > other trumps > other suits (A high).
- Bidding from the dealer's right: 5 ("Bab") to 9 ("Bawn") tricks; "Taf" = pass; if all pass the last
  player must bid 5 ("Mulzum"). The winner names trump and leads any card.
- Follow suit; trumping when void is optional; jokers may be played at any time.
- Made: +bid; failed: opponents +2×bid (failed Mulzum: opponents +5). Bawn made: +36.
- Game to 101, or 51 while the other team has 0; a first-round Bawn made wins outright.

## Needs a decision before implementing
- Joker **leads**: "J, Q, K, A of trump already played" — earlier tricks of this deal (likely) or earlier deals?
- Forced illegal joker lead (last card): exact handling of trump/"no rank" is unclear.
- Can a passed player bid again? Dealer rotation? Is Bawn's 36 instead of or in addition to 9?
- Bo 6 needs a 6-seat table layout (the app currently renders 4 seats).
- Bo 8 is undocumented.
