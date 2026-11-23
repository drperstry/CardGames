import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef } from 'react';
import { getSettings } from '../settings';

/** Short synthesized effects (assets/sounds, generated in-repo — no third-party audio). */
const SOURCES = {
  card: require('../../assets/sounds/card.wav'),
  deal: require('../../assets/sounds/deal.wav'),
  trick: require('../../assets/sounds/trick.wav'),
  turn: require('../../assets/sounds/turn.wav'),
  round: require('../../assets/sounds/round.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;
const VOLUME: Record<SoundName, number> = { card: 0.7, deal: 0.5, trick: 0.45, turn: 0.5, round: 0.6 };

const players: Partial<Record<SoundName, AudioPlayer>> = {};

export function playSound(name: SoundName) {
  if (!getSettings().sound) return;
  try {
    let p = players[name];
    if (!p) {
      p = createAudioPlayer(SOURCES[name]);
      p.volume = VOLUME[name];
      players[name] = p;
    }
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    /* audio unavailable (e.g. web autoplay policy): stay silent */
  }
}

/** Minimal view shape every game's view satisfies. */
interface SoundView {
  phase: string;
  turn: number;
  handCounts: number[];
  tricksWon?: [number, number];
  legal: unknown[];
}

/** Plays table sounds by watching state changes, so it works for every game. */
export function useTableSounds(view: SoundView | null, mySeat: number | null) {
  const prev = useRef<SoundView | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!view || !p) return;
    const cards = (v: SoundView) => v.handCounts.reduce((a, b) => a + b, 0);
    const tricks = (v: SoundView) => (v.tricksWon ? v.tricksWon[0] + v.tricksWon[1] : 0);
    const ended = (v: SoundView) => ['roundOver', 'dealOver', 'gameOver'].includes(v.phase);
    if (ended(view) && !ended(p)) return playSound('round');
    if (cards(view) > cards(p) + 4) return playSound('deal');
    if (tricks(view) > tricks(p)) playSound('trick');
    else if (cards(view) < cards(p)) playSound('card');
    const myTurnNow = view.turn === mySeat && view.legal.length > 0;
    const myTurnBefore = p.turn === mySeat && p.legal.length > 0;
    if (myTurnNow && !myTurnBefore) playSound('turn');
  }, [view, mySeat]);
}
