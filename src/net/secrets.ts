import { randomBytes } from './secureRandom';

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A 128-bit+ unguessable token (reconnect tokens). */
export function secureToken(bytes = 18): string {
  return Array.from(randomBytes(bytes), (b) => B64URL[b & 63] + B64URL[b >> 6]).join('');
}

/** A secret 128-bit seed for a new game's shuffles (never sent to players; see engine/rng.ts). */
export function secureGameSeed(): string {
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A uniformly random 32-bit number. */
export function secureSeed(): number {
  const b = randomBytes(4);
  return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
}
