import type { Mode } from './rules';

export const TOTAL_GAME_POINTS: Record<Mode, number> = { sun: 26, hokum: 16 };
export const TOTAL_RAW: Record<Mode, number> = { sun: 130, hokum: 162 };
export const KABOOT_POINTS: Record<Mode, number> = { sun: 44, hokum: 25 };
const UNIT: Record<Mode, number> = { sun: 5, hokum: 10 };

/** Convert raw card points to game points (pagat rounding rules). */
export function toGamePoints(raw: number, mode: Mode): number {
  if (mode === 'hokum') return Math.floor((raw + 4) / 10);
  if (raw % 10 === 5) return raw / 5;
  return Math.round(raw / 10) * 2;
}

export interface RoundInput {
  mode: Mode;
  declarerTeam: number;
  /** 1 = undoubled, 2 double, 3 three, 4 four. */
  multiplier: number;
  /** Team whose raw points are converted first (opponents of the last caller). */
  countingTeam: number;
  raw: [number, number]; // includes last-trick bonus
  tricksWon: [number, number];
  /** Game-point value of each team's scored projects (only one team can have >0). */
  projects: [number, number];
  /** Baloot points held by each team (0 or 2). */
  baloot: [number, number];
}

export interface RoundScore {
  winnerTeam: number;
  kaboot: boolean;
  /** Game points before awarding (cards only). */
  cardGame: [number, number];
  /** Points actually added to each team's running score. */
  awarded: [number, number];
  declarerFailed: boolean;
}

export function scoreRound(r: RoundInput): RoundScore {
  const { mode, multiplier: m } = r;
  const projMult = m > 1 ? 2 : 1;
  const total = TOTAL_GAME_POINTS[mode];

  const kabootTeam: number | null = r.tricksWon[0] === 8 ? 0 : r.tricksWon[1] === 8 ? 1 : null;
  if (kabootTeam !== null) {
    const awarded: [number, number] = [0, 0];
    awarded[kabootTeam] = KABOOT_POINTS[mode] * m + r.projects[kabootTeam] * projMult + r.baloot[kabootTeam];
    const cardGame: [number, number] = [0, 0];
    cardGame[kabootTeam] = KABOOT_POINTS[mode];
    return { winnerTeam: kabootTeam, kaboot: true, cardGame, awarded, declarerFailed: kabootTeam !== r.declarerTeam };
  }

  const c = r.countingTeam;
  const o = 1 - c;
  const cardGame: [number, number] = [0, 0];
  cardGame[c] = toGamePoints(r.raw[c], mode);
  cardGame[o] = total - cardGame[c];

  const sum = (t: number) => cardGame[t] + r.projects[t] + r.baloot[t];
  const s0 = sum(0);
  const s1 = sum(1);
  let winner: number;
  if (s0 !== s1) winner = s0 > s1 ? 0 : 1;
  else {
    const loss = (t: number) => r.raw[t] - UNIT[mode] * cardGame[t];
    const l0 = loss(0);
    const l1 = loss(1);
    winner = l0 === l1 ? r.declarerTeam : l0 > l1 ? 0 : 1;
  }

  const awarded: [number, number] = [0, 0];
  const allProjects = r.projects[0] + r.projects[1];
  const allBaloot = r.baloot[0] + r.baloot[1];
  if (m === 1 && winner === r.declarerTeam) {
    awarded[0] = s0;
    awarded[1] = s1;
  } else {
    awarded[winner] = total * m + allProjects * projMult + allBaloot;
  }
  return { winnerTeam: winner, kaboot: false, cardGame, awarded, declarerFailed: winner !== r.declarerTeam };
}
