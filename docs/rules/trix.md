# Trix (تركس) — "Kingdoms" — rules as implemented

Sources: [pagat.com — Trex](https://www.pagat.com/compendium/trex.html) (primary),
[Jawaker — Trix rules](https://blog.jawaker.com/en/trix-rules-en/), [Jawaker — Trix Complex](https://blog.jawaker.com/en/trix-complex-en/).
All agree on every point value.

## Table
- 4 players, 52 cards (A high … 2 low), 13 each, dealt one at a time; play is anticlockwise.
- Individual scores by default. House rule **Partners**: players opposite are a team and the combined
  score decides the winner (each player still owns a kingdom and chooses contracts).

## Kingdoms
- Whoever is dealt the **7♥** in the first deal owns the first kingdom; that hand is its first deal.
- Kingdoms then pass to the right (owner → right → opposite → left): **4 kingdoms × 5 deals = 20 deals**.
- The owner deals every hand of their kingdom, chooses a contract each time (each contract once per
  kingdom), and leads the first trick (or starts the Trix layout).

## Contracts
| Contract | Arabic | Penalty / reward | Deal ends |
|---|---|---|---|
| King of Hearts | شيخ الكبة | −75 to the taker | when the K♥ is taken |
| Queens | البنات | −25 per queen | when all four are taken |
| Diamonds | الديناري | −10 per diamond | when all 13 are taken |
| Collections (Ltoosh) | اللطوش | −15 per trick | after 13 tricks |
| Trix | تركس | +200 / +150 / +100 / +50 by finishing order | when three players are out |

- Trick contracts: follow suit if able, otherwise any card; the highest card of the suit led wins; no trumps.
- **King of Hearts:** hearts may not be led while the leader holds another suit (house rule, on by default).
- **Doubling (exposing)** — King of Hearts and Queens, before the first lead, in turn from the owner:
  - taken by another player → taker −2×, the exposer +1×;
  - the exposer takes it themself → exposer −2×, the leader of that trick +1×;
  - the exposer led it and won → just −1×.
  Exposed cards are shown face up next to their owner. Each deal's total never changes (zero-sum).
- **Trix:** any jack may be played; then each suit builds one rank at a time up to the ace and down to
  the 2. You must play if you can, otherwise you pass. The owner starts.

## End
- After 20 deals the highest score (or team total) wins. Scores always sum to zero.

## House rule: Trix Complex (تركس كومبلكس) — off by default
Source: Jawaker's Trix Complex page. Each kingdom has **two** deals instead of five: **Trix** and **Complex**
(the owner picks the order), so the full game is 4 × 2 = 8 deals.
- **Complex** is a trick deal where every penalty counts at once: K♥ −75, each queen −25, each diamond −10,
  each trick −15. The Q♦ counts as a queen *and* a diamond. The deal always plays all 13 tricks and totals
  exactly **−500**, balancing Trix's +500 (Jawaker doesn't state the stacking explicitly; the matching totals are
  why we stack — see open questions).
- Doubling (exposing) works as in the King and Queens contracts: K♥ and queens may be exposed before the first lead.
- The "no heart lead" rule belongs to the King of Hearts contract and doesn't apply to Complex (no source extends it).
- Not to be confused with pagat's "Trex Complex", where the dealer may combine *two or more* of the four
  penalty contracts in one deal (pagat itself doesn't recommend it); not implemented.

## House rule: throw-in on four 2s (pagat) — off by default
When Trix is announced, a player holding all four 2s, or three 2s and the 3 of the fourth suit, may demand a
throw-in. The cards are redealt (same owner, same deal number) and the owner chooses again from the contracts not
yet played — Trix included. Qualifying players are asked in turn from the owner; each may also keep the hand.
Bots always throw in. Everyone sees "X threw in — new deal".

## House rule: forced penalty discard (pagat variation) — off by default
In King of Hearts, Queens and Diamonds, a player who can't follow suit must discard a penalty card (the K♥, a queen,
a diamond) if they hold one. Collections, Complex and Trix are unaffected.

## Open questions for the owner
- Complex: confirm that the Q♦ counts −25 and −10 and that the trick penalty stacks with the card penalties
  (our reading, because it makes the deal −500 against Trix's +500).
- Complex: should the King-contract heart-lead restriction apply? (We say no.)

## Not yet implemented / backlog
- pagat's "combine two or more contracts" Complex, fixed contract order variants, score-swap variants.
