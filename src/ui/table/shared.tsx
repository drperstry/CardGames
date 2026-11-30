import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Animated, { Easing, SlideInDown, SlideInLeft, SlideInRight, SlideInUp, useAnimatedStyle, useSharedValue, withDelay, withTiming, ZoomIn } from 'react-native-reanimated';
import type { Card } from '../../engine/cards';
import { t } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { PlayingCard } from '../PlayingCard';
import { Avatar } from '../kit';
import { colors, gradients, radius, shadow } from '../theme';

// ───────────────────────── Turn clock ─────────────────────────

export interface TurnClock {
  endsAt: number | null;
  totalMs: number | null;
  pending: number[];
}
export const TurnClockContext = createContext<TurnClock>({ endsAt: null, totalMs: null, pending: [] });

/** Live progress of the turn clock: seconds left and fraction remaining (1 → 0). */
export function useTurnProgress(): { secondsLeft: number; fraction: number } | null {
  const { endsAt, totalMs } = useContext(TurnClockContext);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return;
    const h = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(h);
  }, [endsAt]);
  if (endsAt === null) return null;
  const left = Math.max(0, endsAt - now);
  return { secondsLeft: Math.ceil(left / 1000), fraction: totalMs ? Math.min(1, left / totalMs) : 1 };
}

export const clockColor = (fraction: number) => (fraction > 0.5 ? colors.us : fraction > 0.2 ? colors.gold : colors.danger);

/** Thin bar that shrinks as the turn runs out. */
export function TimerBar({ seat, width = 72 }: { seat: number; width?: number }) {
  const { pending } = useContext(TurnClockContext);
  const progress = useTurnProgress();
  if (!progress || !pending.includes(seat)) return null;
  return (
    <View style={[styles.timerTrack, { width }]} accessibilityLabel={`${progress.secondsLeft} ${t('secondsLeft')}`}>
      <View style={[styles.timerFill, { width: width * progress.fraction, backgroundColor: clockColor(progress.fraction) }]} />
    </View>
  );
}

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
      <View style={[styles.chipDot, { backgroundColor: color }]} />
      <Text style={[styles.chipLabel, { color }]}>{label}</Text>
      <Text style={styles.chipValue}>{num(value)}</Text>
      {tricks !== null ? (
        <View style={styles.chipTricksPill}>
          <Text style={styles.chipTricks}>🂠 {tricks}</Text>
        </View>
      ) : null}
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
      <View>
        <Avatar seat={info?.seat ?? 0} name={info?.name ?? '?'} bot={info?.kind === 'bot'} active={isTurn} size={48} />
        {isDealer ? (
          <View style={styles.dealerChip}>
            <Text style={styles.dealerText}>{t('dealerShort')}</Text>
          </View>
        ) : null}
        {isDeclarer ? <Text style={styles.declarerTag}>👑</Text> : null}
      </View>
      <View style={[styles.namePill, isTurn && styles.namePillTurn]}>
        <Text style={[styles.seatName, isTurn && { color: colors.ink }]} numberOfLines={1}>
          {info?.name || '…'}
          {info && !info.connected ? ` · ${t('disconnected')}` : ''}
        </Text>
      </View>
      <TimerBar seat={info?.seat ?? -1} />
      <View style={styles.backs}>
        {Array.from({ length: Math.min(count, 8) }).map((_, i) => (
          <View key={i} style={[styles.miniBack, { marginLeft: i ? -10 : 0, transform: [{ rotate: `${(i - Math.min(count, 8) / 2) * 4}deg` }] }]} />
        ))}
        {count > 8 ? <Text style={styles.moreCards}>{count}</Text> : null}
      </View>
      {lastBid ? (
        <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.bubble}>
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

/** Wooden rim + felt with a soft centre light: the table every game is played on. */
export function FeltTable({ children }: { children: ReactNode }) {
  return (
    <LinearGradient colors={gradients.rim} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.rim}>
      <LinearGradient colors={gradients.felt} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.felt}>
        <View style={styles.feltLight} pointerEvents="none" />
        <View style={styles.feltInnerRing} pointerEvents="none" />
        <Text style={styles.feltLogo} pointerEvents="none">
          ♠ ♥ ♣ ♦
        </Text>
        {children}
      </LinearGradient>
    </LinearGradient>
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

/** Cards fly in from the side of the player who played them. */
const ENTER_FROM: Record<Pos, ComponentProps<typeof Animated.View>['entering']> = {
  bottom: SlideInDown.springify().damping(16).stiffness(170),
  top: SlideInUp.springify().damping(16).stiffness(170),
  left: SlideInLeft.springify().damping(16).stiffness(170),
  right: SlideInRight.springify().damping(16).stiffness(170),
};

export function TrickArea({ plays, rel, cardWidth, winner = null }: { plays: Play[]; rel: (s: number) => Pos; cardWidth: number; winner?: number | null }) {
  // Each card lands in front of the player who played it, slightly tilted like a real table.
  const offsets: Record<Pos, { x: number; y: number; r: string }> = {
    bottom: { x: 0, y: cardWidth * 0.62, r: '-3deg' },
    top: { x: 0, y: -cardWidth * 0.62, r: '4deg' },
    left: { x: -cardWidth * 0.95, y: 0, r: '-8deg' },
    right: { x: cardWidth * 0.95, y: 0, r: '7deg' },
  };
  // A finished trick is gathered and slides to the winner after a short look.
  const sweep = useSharedValue(0);
  const sweepKey = winner !== null && plays.length ? `${winner}:${plays.map((p) => p.card).join()}` : null;
  useEffect(() => {
    sweep.value = 0;
    if (sweepKey) sweep.value = withDelay(650, withTiming(1, { duration: 380, easing: Easing.in(Easing.cubic) }));
  }, [sweepKey, sweep]);
  const dir = winner !== null ? rel(winner) : 'bottom';
  const dist = cardWidth * 2.6;
  const target = { bottom: { x: 0, y: dist }, top: { x: 0, y: -dist }, left: { x: -dist, y: 0 }, right: { x: dist, y: 0 } }[dir];
  const gather = useAnimatedStyle(() => ({
    opacity: 1 - sweep.value * 0.9,
    transform: [{ translateX: target.x * sweep.value }, { translateY: target.y * sweep.value }, { scale: 1 - sweep.value * 0.45 }],
  }));
  return (
    <Animated.View style={[{ width: cardWidth * 3.4, height: cardWidth * 3.8, alignItems: 'center', justifyContent: 'center' }, gather]}>
      {plays.map((p) => {
        const o = offsets[rel(p.seat)];
        return (
          <Animated.View
            key={p.card}
            entering={ENTER_FROM[rel(p.seat)]}
            style={{ position: 'absolute', transform: [{ translateX: o.x }, { translateY: o.y }, { rotate: o.r }] }}
          >
            <PlayingCard card={p.card} width={cardWidth} />
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}


const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: radius.pill, paddingStart: 8, paddingEnd: 6, paddingVertical: 3, backgroundColor: colors.panel },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipLabel: { fontWeight: '800', fontSize: 13 },
  chipValue: { color: colors.text, fontWeight: '900', fontSize: 18 },
  chipTricksPill: { backgroundColor: colors.glass, borderRadius: radius.pill, paddingHorizontal: 6 },
  chipTricks: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  seat: { position: 'absolute', alignItems: 'center', width: 112 },
  seatTop: { top: 6 },
  seatLeft: { left: -6, top: '36%' },
  seatRight: { right: -6, top: '36%' },
  dealerChip: { position: 'absolute', right: -8, bottom: -4, backgroundColor: colors.gold, borderRadius: 9, minWidth: 18, height: 18, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  dealerText: { color: colors.ink, fontWeight: '900', fontSize: 10, lineHeight: 14 },
  declarerTag: { position: 'absolute', top: -14, alignSelf: 'center', left: 14, fontSize: 16 },
  namePill: { marginTop: 4, backgroundColor: colors.panel, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 1, maxWidth: 112 },
  namePillTurn: { backgroundColor: colors.turnGlow },
  seatName: { color: colors.text, fontSize: 12, fontWeight: '700' },
  backs: { flexDirection: 'row', marginTop: 4, alignItems: 'center' },
  miniBack: { width: 14, height: 20, borderRadius: 3, backgroundColor: colors.backTop, borderWidth: 1, borderColor: colors.gold },
  moreCards: { color: colors.textDim, fontSize: 11, fontWeight: '800', marginStart: 4 },
  bubble: { marginTop: 5, backgroundColor: colors.cardFace, paddingHorizontal: 12, paddingVertical: 2, borderRadius: radius.pill, ...shadow },
  bubbleText: { color: colors.ink, fontWeight: '900', fontSize: 14 },
  shown: { flexDirection: 'row', marginTop: 4, paddingLeft: 6 },
  timerTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.35)', marginTop: 4, overflow: 'hidden' },
  timerFill: { height: 5, borderRadius: 3 },
  rim: { flex: 1, margin: 10, borderRadius: 150, padding: 7, ...shadow },
  felt: { flex: 1, borderRadius: 144, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  feltLight: { position: 'absolute', width: '90%', height: '60%', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.07)' },
  feltInnerRing: { position: 'absolute', top: 10, bottom: 10, left: 10, right: 10, borderRadius: 136, borderWidth: 1.5, borderColor: 'rgba(242, 193, 78, 0.22)' },
  feltLogo: { position: 'absolute', bottom: '18%', color: 'rgba(255,255,255,0.08)', fontSize: 26, letterSpacing: 6 },
});

/**
 * "+8" / "-7" for score changes. Wrapped in left-to-right marks on both sides so the sign stays
 * in front of the number inside Arabic (RTL) text: with only a leading mark the sign sits between
 * a left-to-right mark and a number and still resolves right-to-left ("8+").
 */
export const signed = (n: number) => `\u200E${n > 0 ? `+${n}` : String(n)}\u200E`;
export const num = (n: number) => (n < 0 ? `\u200E${n}\u200E` : String(n));
