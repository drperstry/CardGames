import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card } from '../../engine/cards';
import { SHAYEB, type ShayebAction, type ShayebView } from '../../games/shayeb/engine';
import { t, tf, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { AppModal } from '../AppModal';
import { Backdrop, Confetti, GameButton } from '../kit';
import { cardName, CardBack, PlayingCard } from '../PlayingCard';
import { playSound } from '../sound';
import { FeltTable, POS, SeatBadge, num, useTimer, type Pos } from '../table/shared';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';

export interface ShayebTableProps {
  view: ShayebView;
  seats: SeatInfo[];
  onAction: (a: ShayebAction) => void;
  onLeave: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function ShayebTable({ view, seats, onAction, onLeave }: ShayebTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const name = (seat: number) => (seat === me ? t('you') : (seats[seat]?.name ?? ''));
  const can = (type: ShayebAction['type']) => view.legal.some((a) => a.type === type);
  const myDraw = view.giver !== null && can('draw');
  const pairsPrompt = can('throwPairs');
  const playing = view.phase === 'opening' || view.phase === 'draw' || view.phase === 'pairs';
  const out = view.out.includes(me);
  const status = statusLine(view, me, name, myDraw, pairsPrompt, out);

  useEffect(() => {
    if (myDraw || pairsPrompt) Haptics.selectionAsync().catch(() => {});
  }, [myDraw, pairsPrompt]);

  const roundLabel =
    view.scoring === 'placement' ? tf('syRoundOf', { n: view.round + 1, total: view.rounds }) : `${t('round')} ${view.round + 1} · ⚠ ${view.penaltyLimit}`;

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.myScore} accessibilityLabel={`${t('you')} ${view.scores[me]}`}>
          <Text style={styles.myScoreLabel}>{t('you')}</Text>
          <Text style={styles.myScoreValue}>
            {view.scoring === 'penalty' ? '⚠ ' : ''}
            {num(view.scores[me])}
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={styles.roundPill}>
          <Text style={styles.roundText}>{roundLabel}</Text>
        </View>
      </View>

      <FeltTable>
        {[1, 2, 3].map((offset) => {
          const seat = (me + offset) % 4;
          const place = view.out.indexOf(seat);
          const bubble = place >= 0 ? `${MEDALS[place] ?? ''} ${t('sySafe')}` : `${view.scoring === 'penalty' ? '⚠ ' : '★ '}${num(view.scores[seat])}`;
          return (
            <SeatBadge
              key={seat}
              pos={rel(seat)}
              info={seats[seat]}
              count={view.handCounts[seat]}
              isTurn={playing && (view.phase === 'opening' ? !view.opened[seat] : view.turn === seat)}
              isDealer={view.dealer === seat}
              lastBid={bubble}
              shownCards={null}
              isDeclarer={false}
            />
          );
        })}
        <View style={styles.center}>
          {myDraw ? (
            <GiverFan count={view.handCounts[view.giver!]} giverName={name(view.giver!)} onDraw={(index) => onAction({ type: 'draw', index })} />
          ) : (
            <Pile view={view} />
          )}
        </View>
        <DrawFlight draw={view.lastDraw} rel={rel} />
        <DrawNotice view={view} me={me} name={name} />
      </FeltTable>

      <View style={styles.actions}>
        <Text style={[styles.status, (myDraw || pairsPrompt) && { color: colors.turnGlow }]} numberOfLines={2}>
          {status}
        </Text>
        {pairsPrompt ? (
          <Animated.View entering={FadeInDown} style={styles.buttons}>
            <GameButton label={t('syKeep')} variant="ghost" onPress={() => onAction({ type: 'keep' })} />
            <GameButton
              label={`${t('syThrowPairs')} (${view.myPairs.length / 2})`}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                onAction({ type: 'throwPairs' });
              }}
            />
          </Animated.View>
        ) : null}
      </View>
      <MyFan view={view} onAction={onAction} />
      <Summary view={view} me={me} name={name} onAction={onAction} onLeave={onLeave} />
    </Backdrop>
  );
}

function statusLine(view: ShayebView, me: number, name: (s: number) => string, myDraw: boolean, pairsPrompt: boolean, out: boolean): string {
  if (view.phase === 'opening') return pairsPrompt ? t('syOpening') : t('syOpeningWait');
  if (pairsPrompt) return t('syPairsNow');
  if (myDraw) return tf('syDrawFrom', { name: name(view.giver!) });
  if (out && (view.phase === 'draw' || view.phase === 'pairs')) return t('syYouSafe');
  if (view.phase === 'draw') {
    // Who the turn player draws from: the nearest previous seat still holding cards.
    let g = view.turn;
    for (let k = 1; k < 4; k++) {
      const p = (view.turn - k + 4) % 4;
      if (view.handCounts[p] > 0) {
        g = p;
        break;
      }
    }
    return tf('syDrawing', { a: name(view.turn), b: name(g) });
  }
  if (view.phase === 'pairs') return `${name(view.turn)} …`;
  return '';
}

/** The face-down fan of the player you draw from: tap to lift a card, tap again to take it. */
function GiverFan({ count, giverName, onDraw }: { count: number; giverName: string; onDraw: (i: number) => void }) {
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<number | null>(null);
  // Stay clear of the side seats.
  const avail = Math.max(150, width - 200);
  const cardW = Math.min(48, Math.max(30, avail / Math.max(1, count * 0.55 + 0.45)));
  const step = count > 1 ? Math.min(cardW * 0.95, (avail - cardW) / (count - 1)) : 0;
  const sel = picked !== null && picked < count ? picked : null;
  return (
    <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.giverBox}>
      <Text style={styles.giverName} numberOfLines={1}>
        {giverName}
      </Text>
      <View style={[styles.giverFan, { width: cardW + step * (count - 1), height: cardW * 1.42 + 16 }]}>
        {Array.from({ length: count }, (_x, i) => (
          <PlayingCard
            key={i}
            width={cardW}
            selected={sel === i}
            accessibilityLabel={`${t('syDrawFrom').replace('{name}', giverName)} ${i + 1}/${count}`}
            style={{ position: 'absolute', left: i * step, top: 12, transform: [{ rotate: `${(i - (count - 1) / 2) * 3}deg` }] }}
            onPress={() => {
              if (sel === i) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                setPicked(null);
                onDraw(i);
              } else {
                Haptics.selectionAsync().catch(() => {});
                setPicked(i);
              }
            }}
          />
        ))}
      </View>
      <Text style={styles.hint}>{t('syTapDraw')}</Text>
    </Animated.View>
  );
}

/** Pile of thrown pairs: the last pair face up on top. */
function Pile({ view }: { view: ShayebView }) {
  const top = view.lastThrow?.cards.slice(-2) ?? [];
  return (
    <View style={styles.pile} accessibilityLabel={`${t('syPile')} ${view.discardCount / 2}`}>
      <View style={styles.pileCards}>
        {view.discardCount > 2 ? <CardBack width={44} /> : null}
        {top.map((c, i) => (
          <Animated.View key={`${view.lastThrow?.n}:${c}`} entering={ZoomIn.delay(i * 90).springify().damping(13)} style={{ marginLeft: view.discardCount > 2 || i ? -26 : 0, transform: [{ rotate: `${i ? 8 : -6}deg` }] }}>
            <PlayingCard card={c} width={48} />
          </Animated.View>
        ))}
      </View>
      <Text style={styles.pileCount}>
        {t('syPile')} · {view.discardCount / 2}
      </Text>
    </View>
  );
}

/** A face-down card travelling from the giver to the drawer. */
function DrawFlight({ draw, rel }: { draw: ShayebView['lastDraw']; rel: (s: number) => Pos }) {
  if (!draw) return null;
  return <Flight key={draw.n} from={rel(draw.from)} to={rel(draw.to)} />;
}

const OFFSET: Record<Pos, { x: number; y: number }> = {
  bottom: { x: 0, y: 150 },
  top: { x: 0, y: -150 },
  left: { x: -120, y: 0 },
  right: { x: 120, y: 0 },
};

function Flight({ from, to }: { from: Pos; to: Pos }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 520, easing: Easing.inOut(Easing.cubic) });
    playSound('card');
  }, [p]);
  const a = OFFSET[from];
  const b = OFFSET[to];
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.85 ? 1 : (1 - p.value) / 0.15,
    transform: [{ translateX: a.x + (b.x - a.x) * p.value }, { translateY: a.y + (b.y - a.y) * p.value }, { rotate: `${p.value * 200}deg` }],
  }));
  return (
    <View style={styles.flightWrap} pointerEvents="none">
      <Animated.View style={style}>
        <CardBack width={40} />
      </Animated.View>
    </View>
  );
}

/** Short banner when a draw involves me (what I took / what was taken from me), with the Shayeb drama. */
function DrawNotice({ view, me, name }: { view: ShayebView; me: number; name: (s: number) => string }) {
  const d = view.lastDraw;
  const key = d && d.card && (d.to === me || d.from === me) ? d.n : null;
  const [done, setDone] = useState<number | null>(null);
  const timer = useTimer();
  const shayeb = d?.card === SHAYEB;
  useEffect(() => {
    if (key === null || !d) return;
    if (d.card === SHAYEB) {
      Haptics.notificationAsync(d.to === me ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    timer.set(() => setDone(key), 1700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, timer]);
  if (key === null || key === done || !d) return null;
  const text = shayeb
    ? d.to === me
      ? t('syGotShayeb')
      : t('syShayebGone')
    : d.to === me
      ? tf('syYouDrew', { card: cardName(d.card as Card) })
      : tf('syTookYours', { name: name(d.to), card: cardName(d.card as Card) });
  return (
    <View style={styles.noticeWrap} pointerEvents="none">
      <Animated.View entering={ZoomIn.springify().damping(12)} style={[styles.notice, shayeb && d.to === me && styles.noticeBad, shayeb && d.from === me && styles.noticeGood]}>
        <PlayingCard card={d.card as Card} width={38} />
        <Text style={[styles.noticeText, shayeb && { color: '#fff' }]}>{text}</Text>
      </Animated.View>
    </View>
  );
}

/** My cards in the order I hold them. Tap two to swap; shuffle; pairs glow. */
function MyFan({ view, onAction }: { view: ShayebView; onAction: (a: ShayebAction) => void }) {
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState<number | null>(null);
  const hand = view.hand;
  const n = hand.length;
  const canFan = view.legal.some((a) => a.type === 'shuffle');
  const pairs = new Set(view.myPairs);
  const avail = width - 28;
  const cardW = Math.min(68, Math.max(40, (avail / Math.max(1, n * 0.58 + 0.42)) | 0));
  const step = n > 1 ? Math.min(cardW + 4, (avail - cardW) / (n - 1)) : 0;
  const newCard = view.lastDraw && view.lastDraw.to === view.seat ? view.lastDraw.card : null;
  const prevLen = useRef(n);
  useEffect(() => {
    if (n !== prevLen.current) setSel(null);
    prevLen.current = n;
  }, [n]);
  const selected = sel !== null && sel < n ? sel : null;
  if (!n) return <View style={styles.handWrap} />;
  return (
    <View style={styles.handWrap}>
      <View style={[styles.hand, { width: cardW + step * (n - 1), height: cardW * 1.42 + 24 }]}>
        {hand.map((c, i) => (
          <View key={c} style={{ position: 'absolute', left: i * step, top: 18 }}>
            <PlayingCard
              card={c}
              width={cardW}
              dealDelay={i * 45}
              selected={selected === i}
              style={pairs.has(c) ? styles.pairGlow : c === newCard ? styles.newGlow : undefined}
              onPress={
                canFan
                  ? () => {
                      if (selected === null) {
                        Haptics.selectionAsync().catch(() => {});
                        setSel(i);
                      } else if (selected === i) setSel(null);
                      else {
                        onAction({ type: 'swap', i: selected, j: i });
                        setSel(null);
                      }
                    }
                  : undefined
              }
            />
            {c === SHAYEB ? <Text style={styles.oldMan}>👴</Text> : null}
          </View>
        ))}
      </View>
      {canFan && n > 1 ? (
        <View style={styles.fanTools}>
          <Text style={styles.hint} numberOfLines={2}>
            {t('sySwapHint')}
          </Text>
          <Pressable
            onPress={() => {
              setSel(null);
              onAction({ type: 'shuffle' });
            }}
            style={styles.shuffleBtn}
            accessibilityRole="button"
            accessibilityLabel={t('syShuffle')}
          >
            <Text style={styles.shuffleText}>🔀 {t('syShuffle')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const shayebLine = (seat: number, me: number, name: (s: number) => string) => (seat === me ? t('syYouShayeb') : tf('syShayebIs', { name: name(seat) }));

function Summary({
  view,
  me,
  name,
  onAction,
  onLeave,
}: {
  view: ShayebView;
  me: number;
  name: (s: number) => string;
  onAction: (a: ShayebAction) => void;
  onLeave: () => void;
}) {
  const r = view.lastRound;
  const visible = (view.phase === 'roundOver' || view.phase === 'gameOver') && !!r;
  const shake = useSharedValue(0);
  useEffect(() => {
    if (visible && r?.shayeb === me) shake.value = withSequence(withTiming(-8, { duration: 60 }), withTiming(8, { duration: 60 }), withTiming(-5, { duration: 60 }), withTiming(0, { duration: 60 }));
  }, [visible, r, me, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  if (!r) return null;
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const over = view.phase === 'gameOver' && view.winners;
  const rows = [0, 1, 2, 3].sort((a, b) => (view.scoring === 'penalty' ? view.scores[a] - view.scores[b] : view.scores[b] - view.scores[a]));
  const title = over
    ? view.winners!.length > 1
      ? `${view.winners!.map(name).join(' · ')} ${t('syShareWin')}`
      : view.winners![0] === me
        ? t('syYouWin')
        : `${name(view.winners![0])} ${t('winner')}`
    : shayebLine(r.shayeb, me, name);
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        {over && view.winners!.includes(me) ? <Confetti /> : null}
        <Animated.View style={[styles.card, shakeStyle]}>
          <Text style={styles.title}>{title}</Text>
          {over ? <Text style={styles.subTitle}>{shayebLine(r.shayeb, me, name)}</Text> : null}
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.nameCell, styles.dim]}>{`${t('round')} ${r.round + 1}`}</Text>
            <Text style={[styles.cell, styles.head]}>{t('syThisRound')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('total')}</Text>
          </View>
          <ScrollView style={{ maxHeight: 260, flexShrink: 1 }}>
            {rows.map((seat) => {
              const place = r.order.indexOf(seat);
              return (
                <View key={seat} style={[styles.sheetRow, seat === me && styles.meRow]}>
                  <Text style={[styles.cell, styles.nameCell]} numberOfLines={1}>
                    {seat === r.shayeb ? '👴 ' : `${MEDALS[place] ?? ''} `}
                    {name(seat)}
                  </Text>
                  <Text style={[styles.cell, r.points[seat] === 0 && styles.dim]}>{num(r.points[seat])}</Text>
                  <Text style={[styles.cell, styles.big]}>{num(view.scores[seat])}</Text>
                </View>
              );
            })}
          </ScrollView>
          <Text style={styles.ruleNote}>{view.scoring === 'penalty' ? `${t('syPenaltyRule')} · ${tf('syPenaltyTo', { n: view.penaltyLimit })}` : t('syPlacementRule')}</Text>
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 16 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 16 }} />
          ) : (
            <Animated.View entering={FadeIn}>
              <Text style={styles.waitText}>
                {t('dealer')}: {name(view.turn)} …
              </Text>
            </Animated.View>
          )}
        </Animated.View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  myScore: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.us, backgroundColor: colors.panel },
  myScoreLabel: { color: colors.us, fontSize: 12, fontWeight: '800' },
  myScoreValue: { color: colors.text, fontSize: 15, fontWeight: '900' },
  roundPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  roundText: { color: colors.gold, fontWeight: '800', fontSize: 13 },
  center: { alignItems: 'center', justifyContent: 'center' },
  giverBox: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: radius.lg, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8 },
  giverName: { color: colors.goldSoft, fontWeight: '800', fontSize: 13 },
  // Positions are physical: keep the fan left-to-right in Arabic too.
  giverFan: { direction: 'ltr' },
  pile: { alignItems: 'center', gap: 6 },
  pileCards: { flexDirection: 'row', alignItems: 'center', direction: 'ltr', minHeight: 70 },
  pileCount: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  flightWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  noticeWrap: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.goldSoft, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.lg, maxWidth: '90%', ...shadow },
  noticeBad: { backgroundColor: colors.danger },
  noticeGood: { backgroundColor: colors.us },
  noticeText: { color: colors.ink, fontWeight: '900', fontSize: 15, flexShrink: 1 },
  actions: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, gap: 6, marginTop: 4 },
  status: { color: colors.textDim, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
  hint: { color: colors.textDim, fontSize: 11, textAlign: 'center', flexShrink: 1 },
  handWrap: { alignItems: 'center', minHeight: 150, paddingTop: 4 },
  hand: { direction: 'ltr' },
  pairGlow: { borderRadius: 8, shadowColor: colors.gold, shadowOpacity: 0.9, shadowRadius: 8, borderWidth: 2, borderColor: colors.gold },
  newGlow: { borderRadius: 8, borderWidth: 2, borderColor: colors.turnGlow },
  oldMan: { position: 'absolute', top: 4, right: -4, fontSize: 18 },
  fanTools: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, marginTop: 2 },
  shuffleBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  shuffleText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  subTitle: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginBottom: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  meRow: { backgroundColor: colors.glass },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 15 },
  nameCell: { flex: 2, fontWeight: '700', textAlign: 'auto' },
  head: { fontWeight: '800', fontSize: 13, color: colors.textDim },
  dim: { color: colors.textDim },
  big: { fontSize: 17, fontWeight: '900', color: colors.goldSoft },
  ruleNote: { color: colors.textDim, fontSize: 12, marginTop: 10, textAlign: 'center' },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 12 },
});
