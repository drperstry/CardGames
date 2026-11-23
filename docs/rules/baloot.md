# Baloot (بلوت) — rules as implemented

Sources: [pagat.com/jass/baloot.html](https://pagat.com/jass/baloot.html) (primary),
[Jawaker Baloot rules](https://blog.jawaker.com/en/baloot-rules-en/), [Wikipedia](https://en.wikipedia.org/wiki/Baloot).
Where sources conflict we follow pagat and expose the Jawaker behaviour as a house-rule option when practical.

## Table
- 4 players, partners sit opposite. Seats are numbered 0–3 **in play order (anticlockwise)**; team = seat % 2.
- 32 cards (7–A). P1 = player to the dealer's right = `dealer + 1`. Next dealer = P1.

## Deal
1. 5 cards each in packets of 3 then 2, starting with P1, ending with the dealer.
2. Card 21 is turned face up (the *buyer card*).
3. After bidding: declarer (or the Ashkal bidder's partner) takes the buyer card + 2 cards, everyone else 3 → 8 each.

## Bidding
**Round 1** (P1 → dealer): Pass · **Hokum** (trump = buyer card suit) · **Sun** (no trump) · **Ashkal** (P3/dealer only; Sun with the partner taking the buyer card as declarer).
- Sun beats Hokum. Between Suns, the bidder earliest in rotation from P1 wins.
- Implementation: after the first lap, an *overcall lap* lets players (in order from P1) switch to Sun: if a Hokum stands everyone may (the Hokum bidder may convert); if a Sun stands only earlier seats may. First to call Sun wins.
- All pass → **Round 2**: Pass · Hokum in a suit other than the buyer card's · Sun. Sun ends bidding immediately. After a Hokum only later seats may still say Sun. All pass → redeal by the next dealer.

## Doubling (house rule `allowDoubling`, default on)
Before the first lead. Opponents of the declarer (in rotation) may **Double** (choosing *locked* or *open*); declarer may **Three**; doubler **Four** (locked/open); declarer **Qahwa** (winner of the hand wins the match).
- Sun may only be doubled when one team has >100 and the other <100; no escalation beyond Double.
- **Locked** (final call Double/Four with locked): nobody may lead a trump unless holding only trumps.
- Counting team = opponents of whoever made the last call (undoubled: declarer's opponents).

## Card order and points
| | Rank (high→low) | Points |
|---|---|---|
| Sun / non-trump | A 10 K Q J 9 8 7 | 11 10 4 3 2 0 0 0 |
| Hokum trump | J 9 A 10 K Q 8 7 | 20 14 11 10 4 3 0 0 |

Last trick +10. Totals: Sun 130, Hokum 162.

## Play obligations
- Sun: follow suit if able, else anything.
- Hokum: follow suit if able. Trump led → must beat an *opponent's* winning trump if able (partner winning → any trump).
- Void in led suit: if partner is winning → free, **except** the third player when the leader (partner) led a non-trump that is not the highest remaining card of its suit (no Ace / *Ekka*) — then they must trump.
  If an opponent is winning → must trump; if the winning card is a trump must overtrump; if unable to overtrump → any card.
- Ekka is applied automatically: a lead that is the highest unplayed card of its suit counts as Ekka.
- First lead: P1 (pagat). House rule `firstLead: 'declarer'` gives Jawaker behaviour.

## Projects (مشاريع) — game points
| Project | Sun | Hokum |
|---|---|---|
| Sira (3 in sequence) | 4 | 2 |
| Fifty (4 in sequence) | 10 | 5 |
| Hundred (5+ in sequence, or four K/Q/J/10; four A in Hokum) | 20 | 10 |
| Four Hundred (four A, Sun only) | 40 | — |
| Baloot (K+Q of trump, Hokum only) | — | 2 |

- Sequence order A K Q J 10 9 8 7. A card belongs to at most one project; up to two projects per hand.
- Declared during your turn in the first trick. Compare each team's best: value → four-of-a-kind beats sequence → higher top card → earlier seat from P1. Only the winning team scores (all its declared projects); they are shown during trick 2.
- Baloot is always scored by its holder (never multiplied), unless that player's scored **Hundred** is a sequence containing both K and Q of trump, or four Kings / four Queens.

## Round scoring
1. Counting team's raw points C (incl. last trick).
2. Convert: Hokum `G = floor((C + 4) / 10)` (5 rounds down), other team `16 − G`. Sun: units digit 5 → `C / 5`, else `round(C/10) × 2`; other team `26 − G`.
3. Add scored projects and Baloot.
4. Higher total wins. Tie → the team that lost more in rounding (raw − unit×G, unit 10 Hokum / 5 Sun) wins; still tied → declarer.
5. Undoubled & declarer wins → each team keeps its own points. Declarer loses (**Khasara**) → opponents take everything (16/26 + all projects + Baloot).
   Doubled ×m → winner takes `m × (16|26)` + projects ×2 + Baloot.
6. **Kaboot** (all 8 tricks): 25 Hokum / 44 Sun (× multiplier) + winner's projects (×2 if doubled) + their Baloot.
- Match to **152**; if both teams pass 152 the higher wins; an exact tie plays another hand. A won Qahwa wins the match.

## Known simplifications / backlog
- Projects are auto-detected; the player chooses *whether* to declare, not which subset.
- Regional variants not yet offered: Ashkal in round 2 (Riyadh), third bidding round on an exposed Ace, Kawesh redeal.
