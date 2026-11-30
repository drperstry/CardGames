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

## Real-table mode: cheating and catching (house rule `allowCheating`, default on)
At a real majlis nobody stops you from playing a wrong card — your opponents have to notice. The app mirrors that:
- On your turn you may play **any** card. Cards that break the rules (not following suit, not trumping / over-trumping when required, leading trump in a locked double) get a red border and a warning before you confirm.
- Every illegal play is recorded on the host only; other players' devices never receive it.
- Any player may press **Catch cheat** — during play (after the first card) or on the round summary before the next deal. One accusation per round. Like pointing at the table, the accuser must say exactly what happened:
  1. **Who** — one of the two opponents.
  2. **Which card** — one of that player's plays this round (shown with its trick number).
  3. **What they did** — the type of cheat:
     - *Didn't follow suit* (revoke): played another suit while holding the led suit.
     - *Didn't trump* (Hokum): void in the led suit and had to cut, but discarded.
     - *Didn't over-trump* (Hokum): had to beat a winning trump (following a trump lead, or cutting over an opponent's trump) and didn't.
     - *Led trump in a locked double*.
  Only options that are plausible from what was visible on the table are offered (e.g. a card that followed suit in Sun can't be accused).
- **Correct** (that exact play broke that exact rule): the round ends; the catching team takes the full round as if the buyer failed: 16/26 × multiplier + all scored projects (×2 if doubled) + Baloot. The cheaters get 0.
- **Wrong** — wrong player, wrong card, *or* the right card with the wrong type of cheat: the accused team takes the round the same way.
- A won Qahwa or reaching 152 is only settled after the review window (the next dealer presses *Continue*).
- Bots never cheat. They call out an opponent only on **proof** from the table and their own hand, naming the exact play: a revoke (showed out of a suit, later played it), or in Hokum a failure to trump (discarded against an opponent's plain winning card, later played a trump, and every card of the led suit is accounted for so it can't have been a revoke instead).

## Sawa (سوا) — claiming the remaining tricks, and the Ekka call
Sources: Arabic rules summaries agree that a player whose remaining cards all win may say *"عندي سوا"*; the round then ends and they take every trick still unplayed. If the cards did not justify it, the round's points go in full to the other team and the claimer's team scores zero (e.g. [balootx.com — قوانين البلوت بالتفصيل](https://balootx.com/%D9%82%D9%88%D8%A7%D9%86%D9%8A%D9%86-%D8%A7%D9%84%D8%A8%D9%84%D9%88%D8%AA-%D8%A8%D8%A7%D9%84%D8%AA%D9%81%D8%B5%D9%8A%D9%84/), forum summaries collected 2026-11-29). pagat and Jawaker's published rules don't describe the claim. One store rule page ([rb3haa.com](https://rb3haa.com/%D9%82%D9%88%D8%A7%D9%86%D9%8A%D9%86-%D8%A7%D9%84%D8%A8%D9%84%D9%88%D8%AA/page-1379636210)) says the opponents may instead choose to continue playing; we use the common rule.

As implemented:
- Offered to the player **on lead** (start of a trick) from the **second trick** on (projects are settled in trick 1), with at least 2 cards left.
- The claimer shows their hand. The claim is checked against the real hands: it holds if, playing by the rules, **the claimer can win every remaining trick themself whatever the opponents play** (the partner is assumed to cooperate, e.g. discard a high card rather than overtake). Locked doubles are respected (trumps can't be led to draw).
- **Good claim**: the remaining tricks are played out automatically (claimer wins each, incl. the last-trick 10) and the round is scored normally — Kaboot, Khasara checks, projects and Baloot all apply.
- **Wrong claim**: the round is scored like a Khasara against the claimer's team — the other team takes 16/26 × multiplier + every scored project (×2 if doubled) + Baloot; the claimer's team gets 0. The summary shows the hand that was claimed with. No cheat accusation can be made after a failed Sawa.
- The app asks for confirmation; it never hints whether the claim is good (that would leak hidden cards).
- Bots claim only when it is certain from what they can see (every card they hold is the top outstanding card of its suit, and in Hokum they can draw every outstanding trump first) — so a bot's Sawa never fails.
- **Ekka (إكة)**: in Hokum, when a player leads a side-suit card that is not an Ace but is the highest card of that suit still out, the table shows "<name>: Ekka!" — the call players make so the partner need not trump (the third-hand rule in *Play obligations* already treats such a lead as an Ace).

## Regional house rules: Kawesh and Ashkal in round 2 (both off by default)
Source: [pagat — Baloot, Variations](https://www.pagat.com/jass/baloot.html) (checked 2026-11-30).

- **Kawesh (كوش) / Saneen** — pagat: *"Some allow a player whose first 5 cards consist only of 9's 8's and 7's to annul the hand in the first round of bidding. An annulled hand is known as Kawesh or Saneen. There is no score for the hand. The cards are shuffled and the next dealer deals."*
  As implemented (`kawesh`): a player whose five cards are only 7s/8s/9s gets a **Kawesh** button on their turn anywhere in bidding round 1 (also after someone has bid). The hand is shown to the table, nothing is scored, the round number stays, and the deal passes to the next dealer (dealer's right, as for an all-pass redeal). The new deal shows "Kawesh by <name>" with the five cards while it is being bid; an all-pass redeal now also shows "Everyone passed — new deal". Bots always call Kawesh when they can, unless their partner already holds the bid.
- **Ashkal in the second round (Riyadh)** — pagat: *"In some regions, for example in Riyadh, Ashkal bids by the third and fourth players are allowed in the second round as well as in the first round."*
  As implemented (`ashkalRound2`): in round 2 the third player and the dealer may say Ashkal wherever Sun is allowed; like a round-2 Sun it ends the bidding at once, and the bidder's partner takes the buyer card and declares Sun.
- Note: Saudi tournament pages (e.g. [مدونة نرد](https://www.dice-blog.net/post/%D9%82%D9%88%D8%A7%D9%86%D9%8A%D9%86-%D9%84%D8%B9%D8%A8%D8%A9-%D8%A7%D9%84%D8%A8%D9%84%D9%88%D8%AA)) use **التكويش** for a different thing: asking the referee to annul the deal after a procedural mistake (e.g. a misdeal or an exposed card). That is not modelled — the app deals itself.

### Open questions for the owner
1. Kawesh timing: pagat only says "in the first round of bidding". We allow it at the player's turn at any point in round 1, even after a Hokum bid. Should it be allowed only before anyone has bid, or also out of turn?
2. Kawesh dealer: pagat says the next dealer deals; some groups may let the same dealer redeal. We follow pagat.
3. **Third bidding round on an Ace** (pagat: *"if all pass in the first and second rounds of bidding, and the exposed card is an Ace, there is a 'third round' in which the player to dealer's right, but only this player, is allowed to bid"*) — not implemented: no source says what that player may bid (Hokum in the Ace's suit? Sun? any suit?) or what happens after. Please confirm the rule.

## Known simplifications / backlog
- Projects are auto-detected; the player chooses *whether* to declare, not which subset.
- Regional variants not yet offered: third bidding round on an exposed Ace (see open questions above).
