# Estimation — research notes (not yet implemented)

Estimation is on hold because the public sources disagree on core rules, and the project rule is
"no incorrect behaviour". This file records what was found so a later run (or a rules decision from
the owner) can unblock it.

## Sources checked (2026-11-23)
- pagat.com — **no Estimation page** (`/exact/estimation.html` is 404; not in the A–Z index).
- [Jawaker — Estimation rules](https://blog.jawaker.com/en/estimation-rules-en/) — short; mixes in Tarneeb wording.
- [gamerules.com — Estimation](https://gamerules.com/rules/estimation/) — base mechanics, no bonuses.
- [bargames101 — Estimation](https://bargames101.com/estimation-card-game/) — bonus table, partly garbled.

## Points the sources agree on
- 4 players, individual scores, 52 cards (A high), 13 each, **18 hands**.
- Hands 1–13: auction for the trump (tricks + suit, minimum **4**, or a **Dash** = zero tricks);
  the highest bidder is the caller and fixes trump.
- Then the other players state their own estimates; none may exceed the caller's bid.
- Hands 14–18 ("speed"): trump fixed per hand — No Trump, ♠, ♥, ♦, ♣ — and everyone just estimates.
- Follow suit; trumps beat other suits; highest total after 18 hands wins.

## Conflicts / gaps that need a decision
| Topic | Jawaker | gamerules.com | bargames101 |
|---|---|---|---|
| Deal / play direction | anticlockwise | anticlockwise | clockwise |
| First lead | caller | dealer's right | highest bidder |
| Suit ranking for equal bids | ♦ > ♥ > ♠ > ♣ (ambiguous wording) | — | garbled |
| Total of estimates ≠ 13 | yes (last player adjusts) | — | implied |
| Exact hit | 10 + tricks (+10 caller/"with", +10 sole winner, +10 risk) | tricks won | table: regular +10, with +20, risk +20, double risk +30… |
| Miss | −difference (−10 more for caller/with, sole loser, risk) | −difference | table: −10 / −20 / −30 |
| Dash | +25 over / +33 under (−25/−33) | ordinary zero bid | +33 / −23 |
| Doubling | next hand ×2 if everybody misses ("Sa'aydeh") | — | ×2 if anyone estimates 8+ |
| Passing in the auction | not described | not described | not described |

## Proposal (for the owner to confirm)
Use Jawaker as the reference (it is the most-played app version in the region): anticlockwise, caller
leads, estimates may not total 13, Jawaker's +10 bonus structure, Dash ±25/±33, Sa'aydeh doubling;
treat a pass as allowed in the auction with the dealer forced to bid 4 if all others pass.
