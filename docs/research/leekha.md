# Leekha / Likha (ليخة) — research notes (not yet implemented)

Researched 2026-11-29 (run 17). Leekha is a Levantine/Egyptian "avoid the penalty cards" game in the Hearts
family. It would reuse most of the Hearts engine, but the public sources disagree on core rules, so it is
**on hold until the owner decides** (per the project's rules-conflict policy).

## Sources found
- Jawaker — Leekha rules: https://blog.jawaker.com/en/leekha-rules-en/ (the only full write-up found)
- Microsoft Store "Likha" app listing (4 players, teams, "follow suit or else play a Likha card")
- skich.app Leekha page (search snippet only; page returns 404): targets 51 / 101 / 151, lowest score wins
- pagat.com has **no** Leekha/Likha page (pagat.com/reverse/likha.html → 404). No Wikipedia article.

## Agreed by every source
- 4 players, 52 cards, 13 each, A high, no trumps, follow suit.
- Penalty cards: Q♠ ("black leekha") = 13, 10♦ ("red leekha") = 10, each heart = 1 → **36 per hand**.
- **Leekha rule**: a player who cannot follow suit and holds the Q♠ or 10♦ **must** discard one of them
  (choice if holding both).
- Jawaker: pass 3 cards, alternating right / left each hand; the player on the dealer's right leads any card.

## Conflicts / open questions for the owner
1. **Partnerships or every player for themselves?** Jawaker and the MS Store app say partnerships, but Jawaker's
   own scoring section says points are counted individually and talks about "the player" reaching 101.
2. **Target and result**: Jawaker says the game ends at 101 and the *opposing team wins*; elsewhere on the same
   page play continues to the end of the hand and the *team with the lower total* wins. skich offers 51/101/151.
3. **Is there a moon-shot** (taking all 36)? Not mentioned anywhere.
4. **Leading hearts / leading a leekha card**: no source mentions a restriction. Real-table players we know of
   don't allow leading hearts until broken in some houses — unconfirmed.
5. **Must a following player who can't win drop the leekha "on" a trick?** (e.g. Q♠ must be played on a spade
   trick headed by K♠/A♠). Not covered.
6. Passing on the 4th hand: always alternate right/left, or a "keep" hand like Hearts?

## Proposal (to confirm)
Individual scoring (like Hearts) with optional partnership mode; 3-card pass alternating right/left; dealer's
right leads; Leekha discard obligation; no heart-lead restriction; target 101, lowest score wins (house rule 51/151).
Implementation would be a thin variant of `src/games/hearts/engine.ts`.
