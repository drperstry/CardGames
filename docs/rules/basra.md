# Basra (باصرة)

Fishing game popular in Egypt, Lebanon, Jordan, Yemen and Cyprus. Implemented for **four players in two partnerships**
(partners opposite, one shared capture pile per team) and for **two players head to head** (house rule "Players"). Engine: `src/games/basra/engine.ts`, tests: `src/games/basra/__tests__/basra.test.ts`.

## Sources
- pagat.com — Basra (main rules + regional variants: Jordan, Yemen/Egypt, Lebanon): https://www.pagat.com/fishing/basra.html
- Jawaker — Basra Rules: https://blog.jawaker.com/en/basra-rules-en
- Wikipedia — Bastra (Cypriot/Greek relative): https://en.wikipedia.org/wiki/Bastra

The core rules (matching and sum captures, jack sweeps the floor, basra = clearing the floor for 10, the 43-point
card table, cards left to the last capturer) agree across pagat and Jawaker. Differences are offered as house rules.

## Implemented rules (defaults follow pagat's main rules, which match Jawaker)
- **Deck / deal:** 52 cards. Four cards to each player, anticlockwise starting with the dealer's right; then four face up
  on the floor. Jacks (and the 7♦ while it is special) on the initial floor are buried in the pack and replaced.
- After everyone has played four cards, four more each (none to the floor) — three hands per deal with four players.
  The player to the dealer's right leads every hand; play goes anticlockwise. The deal passes to the right.
- **Turn:** play one card. Passing is not allowed.
- **Capturing:** a card takes floor cards of the same rank; a numeral (A = 1 … 10) also takes groups adding up to its
  value. One play takes every match and group it can (e.g. a 10 on 4, 6, 10 takes all three). If a card can capture it
  must; any card may be played though. Queens and kings have no value and take only their own rank.
  When several equally large sets are possible, the engine takes the one worth more points (e.g. the 2♣).
- **Jack:** takes the whole floor; never a basra. On an empty floor it stays and can be taken later (by a jack or the komi).
- **7♦ (komi):** takes the whole floor; a basra only when the floor is all numerals totalling 10 or less.
  On the floor it is an ordinary 7.
- **Basra:** a capture that empties the floor (other than by a jack / non-qualifying komi) scores 10.
- **End of deal:** floor cards left go to the team that captured last (no basra).
- **Scoring per deal:** 27+ cards 30 · each jack and ace 1 · 2♣ 2 · 10♦ 3 · each basra 10 (43 + basras).
  26–26: the 30 carries over to the next deal's majority (and keeps accumulating).
- **Winning:** first side to 101; if both pass it on the same deal the higher score wins; equal → keep playing.

## Two players (added 2026-11-30)
- pagat: the Egyptian game is "for two or four players"; Khuri: "can be played with 2, 3 or 4 players"; Lebanese Basra
  is "for two or four players". Jawaker describes Basra *only* as a two-player game: "Four cards are dealt to each
  player, and four cards are revealed on the table between the players."
- No source changes the scoring, target or capture rules for two players, so everything above applies unchanged with
  each player as a side: four cards each (dealer's opponent first), four to the floor, then four more each with no floor
  cards → **six hands per deal**; most cards (27+) 30; the deal alternates.
- Three players: only Khuri mentions it and gives no scoring (who gets the majority with three piles?), so it is not
  implemented — see open questions.

## House rules (lobby / match settings)
| Setting | Default | Alternative | Source |
|---|---|---|---|
| Players | 4 (two partnerships) | 2 (head to head — Jawaker's form) | pagat, Jawaker |
| Target | 101 (pagat, Yemen) | 121 (Jawaker, Egypt per pagat) | pagat, Jawaker |
| 7♦ special (komi) | on | off = ordinary 7 (Lebanese) | pagat |
| Jack on a lone jack = double basra (20) | off | on (Yemen/Egypt per Lobashev) | pagat |

## Not implemented / open questions for the owner
- Three-player Basra: no source says how the 30-point majority works with three individual piles (most cards? 27+?).
  Pagat's Lebanese two-player deal (six cards each, four deals) is part of the Lebanese scoring package below.
- Lebanese scoring (majority 3, deal six cards each, basra only on a lone card) and the Jordanian basra value
  (twice the capturing card) — could be added as a "scoring table" house rule if wanted.
- Lobashev's extra komi basra conditions (floor of only tens/courts, or equal groups each under 10).
- Whether a basra on the very last card of a deal counts (pagat and Jawaker don't exclude it, so it counts here).
- Players choosing among different capture sets (we auto-take the largest, highest-scoring set).
