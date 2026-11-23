import Storage from 'expo-sqlite/kv-store';

/** Native key-value storage (SQLite-backed, synchronous API). Never throws. */
export const kv = {
  get(key: string): string | null {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      Storage.setItemSync(key, value);
    } catch {
      /* storage unavailable: keep in memory only */
    }
  },
};
