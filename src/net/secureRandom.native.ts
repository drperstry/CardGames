import { getRandomValues } from 'expo-crypto';

/** Cryptographically strong randomness on iOS/Android (see secureRandom.ts). */
export function randomBytes(n: number): Uint8Array {
  return getRandomValues(new Uint8Array(n));
}
