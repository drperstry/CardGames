import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { Card } from '../../engine/cards';
import { t } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { PlayingCard } from '../PlayingCard';
import { colors, radius } from '../theme';

/** Seconds left until `endsAt` (local clock), ticking 4×/s; null when no timer. */
export function useCountdown(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return;
    const h = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(h);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** Shared table pieces used by every game's table view. */
export type Pos = 'bottom' | 'right' | 'top' | 'left';
export const POS: Pos[] = ['bottom', 'right', 'top', 'left'];
export interface Play {
  seat: number;
  card: Card;
}

export function ScoreChip({ label, value, color, tricks }: { label: string; value: number; color: string; tricks: number | null }) {
  return (
    <View style={[styles.chip, { borderColor: color }]}>
      <Text style={[styles.chipLabel, { color }]}>{label}</Text>
      <Text style={styles.chipValue}>{value}</Text>
      {tricks !== null ? <Text style={styles.chipTricks}>· {tricks}</Text> : null}
    </View>
  );
}

export function SeatBadge(props: {
  pos: Pos;
  info?: SeatInfo;
  count: number;
  isTurn: boolean;
  isDealer: boolean;
  lastBid: string | null;
  shownCards: Card[] | null;
  isDeclarer: boolean;
}) {
  const { pos, info, count, isTurn, isDealer, lastBid, shownCards, isDeclarer } = props;
  const posStyle = pos === 'top' ? styles.seatTop : pos === 'left' ? styles.seatLeft : styles.seatRight;
  return (
    <View style={[styles.seat, posStyle]}>
      <View style={[styles.avatar, isTurn && styles.avatarTurn]}>
        <Text style={styles.avatarText}>{(info?.name || '?').slice(0, 1).toUpperCase()}</Text>
        {isDealer ? <Text style={styles.dealerChip}>D</Text> : null}
      </View>
      <Text style={styles.seatName} numberOfLines={1}>
        {info?.name || '…'}
        {info?.kind === 'bot' ? ' 🤖' : ''}
        {info && !info.connected ? ` · ${t('disconnected')}` : ''}
      </Text>
      <View style={styles.backs}>
        {Array.from({ length: Math.min(count, 8) }).map((_, i) => (
          <View key={i} style={[styles.miniBack, { marginLeft: i ? -9 : 0 }]} />
        ))}
      </View>
      {isDeclarer ? <Text style={styles.declarerTag}>★</Text> : null}
      {lastBid ? (
        <Animated.View entering={ZoomIn} style={styles.bubble}>
          <Text style={styles.bubbleText}>{lastBid}</Text>
        </Animated.View>
      ) : null}
      {shownCards ? (
        <View style={styles.shown}>
          {shownCards.map((c) => (
            <PlayingCard key={c} card={c} width={26} style={{ marginLeft: -6 }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Keep the completed trick visible briefly, like players glancing at it before it's collected. */
export interface TrickViewLike {
  phase: string;
  trick: Play[];
  lastTrick: { plays: Play[] } | null;
  tricksWon: [number, number];
}

export function useLingeringTrick(view: TrickViewLike) {
  const [linger, setLinger] = useState<Play[] | null>(null);
  const n = view.tricksWon[0] + view.tricksWon[1];
  const lastCount = useRef(n);
  const timer = useTimer();
  useEffect(() => {
    if (n > lastCount.current && view.lastTrick) {
      setLinger(view.lastTrick.plays);
      timer.set(() => setLinger(null), 1100);
    }
    lastCount.current = n;
  }, [n, view.lastTrick, timer]);
  if (view.phase !== 'playing') return view.trick;
  return view.trick.length ? view.trick : linger ?? [];
}

/** A single timeout that survives re-renders and is cleared on unmount. */
export function useTimer() {
  const ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const api = useMemo(
    () => ({
      set(fn: () => void, ms: number) {
        if (ref.current) clearTimeout(ref.current);
        ref.current = setTimeout(fn, ms);
      },
    }),
    [],
  );
  useEffect(() => () => {
    if (ref.current) clearTimeout(ref.current);
  }, []);
  return api;
}

export function TrickArea({ plays, rel, cardWidth }: { plays: Play[]; rel: (s: number) => Pos; cardWidth: number }) {
  // Each card lands in front of the player who played it, slightly tilted like a real table.
  const offsets: Record<Pos, { x: number; y: number; r: string }> = {
    bottom: { x: 0, y: cardWidth * 0.62, r: '-3deg' },
    top: { x: 0, y: -cardWidth * 0.62, r: '4deg' },
    left: { x: -cardWidth * 0.95, y: 0, r: '-8deg' },
    right: { x: cardWidth * 0.95, y: 0, r: '7deg' },
  };
  return (
    <View style={{ width: cardWidth * 3.4, height: cardWidth * 3.8, alignItems: 'center', justifyContent: 'center' }}>
      {plays.map((p) => {
        const o = offsets[rel(p.seat)];
        return (
          <Animated.View
            key={p.card}
            entering={ZoomIn.duration(220)}
            style={{ position: 'absolute', transform: [{ translateX: o.x }, { translateY: o.y }, { rotate: o.r }] }}
          >
            <PlayingCard card={p.card} width={cardWidth} />
          </Animated.View>
        );
      })}
    </View>
  );
}


const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'baseline', gap: 6, borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.panel },
  chipLabel: { fontWeight: '700', fontSize: 13 },
  chipValue: { color: colors.text, fontWeight: '800', fontSize: 18 },
  chipTricks: { color: colors.textDim, fontSize: 12 },
  seat: { position: 'absolute', alignItems: 'center', width: 110 },
  seatTop: { top: 8 },
  seatLeft: { left: 0, top: '38%' },
  seatRight: { right: 0, top: '38%' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#24473A', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.panelBorder },
  avatarTurn: { borderColor: colors.turnGlow, shadowColor: colors.turnGlow, shadowOpacity: 0.9, shadowRadius: 10, elevation: 10 },
  avatarText: { color: colors.text, fontWeight: '800', fontSize: 18 },
  dealerChip: { position: 'absolute', right: -6, bottom: -4, backgroundColor: colors.gold, color: colors.ink, fontWeight: '900', fontSize: 10, borderRadius: 8, paddingHorizontal: 4, overflow: 'hidden' },
  seatName: { color: colors.text, fontSize: 12, marginTop: 3, maxWidth: 110 },
  backs: { flexDirection: 'row', marginTop: 3 },
  miniBack: { width: 14, height: 20, borderRadius: 3, backgroundColor: '#7A1E2C', borderWidth: 1, borderColor: colors.gold },
  declarerTag: { position: 'absolute', top: -4, left: 24, color: colors.gold, fontSize: 14 },
  bubble: { marginTop: 4, backgroundColor: colors.cardFace, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  bubbleText: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  shown: { flexDirection: 'row', marginTop: 4, paddingLeft: 6 },
});
