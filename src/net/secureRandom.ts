/**
 * Cryptographically strong randomness for secrets and shuffles (web + Node/Jest: Web Crypto).
 * Native builds use `secureRandom.native.ts` (expo-crypto). Never Math.random: its output can be
 * predicted, which would let someone guess a reconnect token or the deck order.
 */
export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}
