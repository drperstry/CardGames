import type { Seed } from './rng';

/**
 * Contract every game engine implements. Engines are pure: no I/O, no clocks,
 * no Math.random. The host session drives them and distributes per-seat views.
 */
export type Seat = number;
/** A number (tests, replays) or a 128-bit secret string (real tables) — see rng.ts. */
export type { Seed } from './rng';

export interface GameEngine<State, Action, View, Config = unknown> {
  readonly id: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  /** Create a new game. `seed` drives all shuffles. */
  init(config: Config, seed: Seed): State;
  /** Seat(s) whose input is awaited right now (empty when nothing is pending). */
  pendingSeats(state: State): Seat[];
  /** All legal actions for a seat in the current state. */
  legalActions(state: State, seat: Seat): Action[];
  /** Apply an action. Must throw `IllegalActionError` for anything not legal. */
  apply(state: State, seat: Seat, action: Action): State;
  /** What a given seat is allowed to see (hides other players' cards). */
  view(state: State, seat: Seat): View;
  isOver(state: State): boolean;
  /** Actions that aren't moves (e.g. rearranging your own cards): they never restart the turn clock. */
  isSideAction?(action: Action): boolean;
}

export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

/** Structural equality for small JSON-like action objects. */
export function sameAction(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}
