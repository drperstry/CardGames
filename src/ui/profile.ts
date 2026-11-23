import { getSettings, updateSettings, useSettings } from '../settings';

/** Player name, persisted with the rest of the settings. */
export function setPlayerName(n: string) {
  updateSettings({ name: n.slice(0, 24) });
}

export function getPlayerName(fallback: string) {
  return getSettings().name.trim() || fallback;
}

export function usePlayerName() {
  return useSettings().name;
}
