# Trix (تركس) — "Kingdoms" — rules as implemented

Sources: [pagat.com — Trex](https://www.pagat.com/compendium/trex.html) (primary),
[Jawaker — Trix rules](https://blog.jawaker.com/en/trix-rules-en/). Both agree on every point value.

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

## Not yet implemented / backlog
- "Trix Complex" (several penalty contracts in one deal), fixed contract order variants, score-swap variants.
- Throw-in when Trix is chosen and a player holds four 2s (or three 2s + the 3 of the fourth suit).
- Forced discard of penalty cards when void (pagat variation).
