import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rankOf, RANKS, suitOf, type Card, type Suit } from '../../engine/cards';
import { passTarget, PASS_COUNT, type HeartsAction, type HeartsView, type PassDir } from '../../games/hearts/engine';
import { t, tf, useLang, type StringKey } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { AppModal } from '../AppModal';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard } from '../PlayingCard';
import { FeltTable, POS, SeatBadge, TrickArea, useLingeringTrick, signed, num } from '../table/shared';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';

export interface HeartsTableProps {
  view: HeartsView;
  seats: SeatInfo[];
  onAction: (a: HeartsAction) => void;
  onLeave: () => void;
}

const DIR_KEY: Record<Exclude<PassDir, 'none'>, StringKey> = { left: 'hrLeft', right: 'hrRight', across: 'hrAcross' };
const DIR_ARROW: Record<PassDir, string> = { left: '←', right: '→', across: '↑', none: '•' };

export function HeartsTable({ view, seats, onAction, onLeave }: HeartsTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const myTurn = view.phase === 'playing' && view.turn === me && view.legal.length > 0;
  const trick = useLingeringTrick({ ...view, tricksWon: [view.tricksPlayed, 0] });
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  // The pass selection belongs to one deal; a new deal starts empty.
  const [pick, setPick] = useState<{ round: number; cards: Card[] }>({ round: view.round, cards: [] });
  const picked = useMemo(() => (pick.round === view.round && view.mustPass ? pick.cards : []), [pick, view.round, view.mustPass]);
  const setPicked = (f: (p: Card[]) => Card[]) => setPick({ round: view.round, cards: f(picked) });

  const wasMyTurn = useRef(false);
  useEffect(() => {
    const now = myTurn || view.mustPass;
    if (now && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = now;
  }, [myTurn, view.mustPass]);

  /** Score bubble: total, plus this hand's points while playing. */
  const bubble = (seat: number): string => {
    if (view.phase === 'passing') return view.passed[seat] ? `✓ ${t('hrPassed')}` : String(view.scores[seat]);
    const tk = view.taken[seat];
    return tk > 0 && view.phase === 'playing' ? `${num(view.scores[seat])} · +${tk}♥` : num(view.scores[seat]);
  };

  const passTo = passTarget(me, view.passDir);

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.topBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.myScore} accessibilityLabel={`${t('you')} ${view.scores[me]}`}>
          <Text style={styles.myScoreLabel}>{t('you')}</Text>
          <Text style={styles.myScoreValue}>{num(view.scores[me])}</Text>
          {view.phase === 'playing' && view.taken[me] > 0 ? <Text style={styles.myTaken}>+{view.taken[me]}♥</Text> : null}
        </View>
        <View style={styles.contract}>
          <Text style={styles.contractText} numberOfLines={1}>
            {DIR_ARROW[view.passDir]} {view.passDir === 'none' ? t('hrNoPass') : t(DIR_KEY[view.passDir])}
          </Text>
          <Text style={styles.contractSub} numberOfLines={1}>
            {t('hrLowWins')} · {view.targetScore}
          </Text>
        </View>
      </View>

      <FeltTable>
        {[1, 2, 3].map((offset) => {
          const seat = (me + offset) % 4;
          return (
            <SeatBadge
              key={seat}
              pos={rel(seat)}
              info={seats[seat]}
              count={view.handCounts[seat]}
              isTurn={view.phase === 'passing' ? !view.passed[seat] : view.phase === 'playing' && view.turn === seat}
              isDealer={view.dealer === seat}
              lastBid={bubble(seat)}
              shownCards={null}
              isDeclarer={false}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          {view.phase === 'passing' ? (
            <Animated.View entering={ZoomIn} style={styles.passBox}>
              <Text style={styles.passArrow}>{DIR_ARROW[view.passDir]}</Text>
              <Text style={styles.passTitle}>{view.mustPass ? t('hrPassTitle') : t('hrWaitingPass')}</Text>
              {view.passDir !== 'none' ? (
                <Text style={styles.passSub} numberOfLines={2}>
                  {tf('hrPassTo', { name: name(passTo), dir: t(DIR_KEY[view.passDir]) })}
                </Text>
              ) : null}
              {view.myPass ? (
                <View style={styles.passCards}>
                  {view.myPass.map((c) => (
                    <PlayingCard key={c} card={c} width={34} />
                  ))}
                </View>
              ) : null}
            </Animated.View>
          ) : (
            <TrickArea
              plays={trick}
              rel={rel}
              cardWidth={Math.min(64, width * 0.15)}
              winner={view.phase === 'playing' && view.trick.length === 0 ? (view.lastTrick?.winner ?? null) : null}
            />
          )}
        </View>
      </FeltTable>

      <Status view={view} myTurn={myTurn} name={name} picked={picked} onAction={onAction} onPass={() => {
        if (picked.length !== PASS_COUNT) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onAction({ type: 'pass', cards: picked });
        setPicked(() => []);
      }} />
      <Hand view={view} myTurn={myTurn} onAction={onAction} picked={picked} setPicked={setPicked} />
      <Summary view={view} onAction={onAction} onLeave={onLeave} name={name} />
    </Backdrop>
  );
}

function Status({
  view,
  myTurn,
  name,
  picked,
  onPass,
  onAction,
}: {
  view: HeartsView;
  myTurn: boolean;
  name: (s: number) => string;
  picked: Card[];
  onPass: () => void;
  onAction: (a: HeartsAction) => void;
}) {
  if (view.phase === 'roundOver' || view.phase === 'gameOver') return <View style={styles.actions} />;
  if (view.phase === 'moonChoice') {
    const mine = view.turn === view.seat;
    const choose = (choice: 'addOthers' | 'subtractSelf') => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onAction({ type: 'moon', choice });
    };
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.moonTitle}>{mine ? t('hrMoonChoose') : tf('hrMoonWaiting', { name: name(view.turn) })}</Text>
        {mine ? (
          <View style={styles.moonRow}>
            <GameButton label={t('ruleMoonOthers')} onPress={() => choose('addOthers')} size="md" />
            <GameButton label={t('hrMoonMinus')} onPress={() => choose('subtractSelf')} size="md" variant="accent" accent={['#7F9CF5', '#5A67D8']} />
          </View>
        ) : null}
      </Animated.View>
    );
  }
  if (view.mustPass) {
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <GameButton
          label={picked.length === PASS_COUNT ? t('hrPassBtn') : tf('hrPicked', { n: picked.length })}
          onPress={onPass}
          disabled={picked.length !== PASS_COUNT}
          size="md"
        />
      </Animated.View>
    );
  }
  if (view.phase === 'passing') {
    return (
      <View style={styles.actions}>
        <Text style={styles.waitText}>{t('hrWaitingPass')}</Text>
      </View>
    );
  }
  const from = view.passDir === 'none' ? null : [0, 1, 2, 3].find((s) => passTarget(s, view.passDir) === view.seat);
  return (
    <View style={styles.actions}>
      <Text style={myTurn ? styles.turnText : styles.waitText}>{myTurn ? t('yourTurn') : `${name(view.turn)} …`}</Text>
      <Text style={styles.brokenNote}>
        {view.heartsBroken ? `♥ ${t('hrBroken')}` : t('hrNotBroken')}
        {view.tricksPlayed === 0 && from !== undefined && from !== null && view.received.length ? ` · ${tf('hrReceived', { name: name(from) })} ★` : ''}
      </Text>
    </View>
  );
}

function sortHand(hand: Card[]): Card[] {
  const order: Suit[] = ['C', 'D', 'S', 'H'];
  return hand
    .slice()
    .sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || RANKS.indexOf(rankOf(b)) - RANKS.indexOf(rankOf(a)));
}

function Hand({
  view,
  myTurn,
  onAction,
  picked,
  setPicked,
}: {
  view: HeartsView;
  myTurn: boolean;
  onAction: (a: HeartsAction) => void;
  picked: Card[];
  setPicked: (f: (p: Card[]) => Card[]) => void;
}) {
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState<Card | null>(null);
  const playable = useMemo(() => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))), [view.legal]);
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const selected = sel && view.phase === 'playing' && view.hand.includes(sel) ? sel : null;
  const showReceived = view.phase === 'playing' && view.tricksPlayed === 0;
  const n = Math.max(hand.length, 1);
  const step = 0.5;
  const cardW = Math.min(72, (width - 20) / (n * step + (1 - step)));
  const onPress = (c: Card) => {
    if (view.mustPass) {
      Haptics.selectionAsync().catch(() => {});
      setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length < PASS_COUNT ? [...p, c] : p));
      return;
    }
    if (view.phase !== 'playing' || !myTurn || !playable.has(c)) return;
    if (selected === c) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      onAction({ type: 'play', card: c });
      setSel(null);
    } else {
      Haptics.selectionAsync().catch(() => {});
      setSel(c);
    }
  };
  return (
    <View style={styles.handWrap}>
      {selected ? <Text style={styles.hint}>{t('tapAgain')}</Text> : null}
      <View style={styles.hand}>
        {hand.map((c, i) => {
          const canPlay = myTurn && playable.has(c);
          const isNew = showReceived && view.received.includes(c);
          return (
            <View key={c} style={{ marginLeft: i ? -cardW * (1 - step) : 0 }}>
              <PlayingCard
                card={c}
                dealDelay={i * 45}
                width={cardW}
                selected={view.mustPass ? picked.includes(c) : selected === c}
                disabled={myTurn && !canPlay}
                onPress={view.mustPass || view.phase === 'playing' ? () => onPress(c) : undefined}
              />
              {isNew ? (
                <View style={styles.newDot} pointerEvents="none">
                  <Text style={styles.newDotText}>★</Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Summary({ view, onAction, onLeave, name }: { view: HeartsView; onAction: (a: HeartsAction) => void; onLeave: () => void; name: (s: number) => string }) {
  const r = view.lastRound;
  if (!r) return null;
  const visible = view.phase === 'roundOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const order = [0, 1, 2, 3].sort((a, b) => view.scores[a] - view.scores[b]);
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        {view.phase === 'gameOver' && view.winner === view.seat ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>{view.phase === 'gameOver' && view.winner !== null ? `${name(view.winner)} ${t('winner')}` : `${t('round')} ${r.round + 1}`}</Text>
          {r.moon !== null ? <Text style={styles.moon}>{tf('hrMoon', { name: name(r.moon) })}</Text> : null}
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.nameCell, styles.head]}>{t('fhPlayer')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('hrTaken')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('total')}</Text>
          </View>
          {order.map((s) => (
            <View key={s} style={styles.sheetRow}>
              <Text style={[styles.cell, styles.nameCell, s === view.seat && { color: colors.goldSoft }]} numberOfLines={1}>
                {s === view.winner ? '👑 ' : ''}
                {name(s)}
              </Text>
              <Text style={[styles.cell, { color: r.deltas[s] > 0 ? colors.them : r.deltas[s] < 0 ? colors.us : colors.text }]}>{signed(r.deltas[s])}</Text>
              <Text style={[styles.cell, styles.big]}>{num(view.scores[s])}</Text>
            </View>
          ))}

          {view.history.length > 1 ? (
            <>
              <Text style={styles.sheetTitle}>{t('hrSheet')}</Text>
              <View style={[styles.gridRow, styles.gridHead]}>
                <Text style={[styles.gridCell, styles.head]}>{t('hrHand')}</Text>
                {[0, 1, 2, 3].map((s) => (
                  <Text key={s} style={[styles.gridCell, styles.head, styles.gridName, s === view.seat && { color: colors.goldSoft }]} numberOfLines={2}>
                    {s === view.seat ? t('you') : name(s)}
                  </Text>
                ))}
              </View>
              <ScrollView style={{ maxHeight: 150, flexShrink: 1 }}>
                {view.history.map((h) => (
                  <View key={h.round} style={styles.gridRow}>
                    <Text style={[styles.gridCell, styles.label]}>
                      {h.round + 1} {DIR_ARROW[h.passDir]}
                    </Text>
                    {h.deltas.map((d, s) => (
                      <Text key={s} style={[styles.gridCell, h.moon === s && { color: colors.gold }]}>
                        {h.moon === s ? '🌙' : signed(d)}
                      </Text>
                    ))}
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}

          <Text style={styles.ruleNote}>{t('hrWinRule')}</Text>
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 14 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 14 }} />
          ) : (
            <Text style={styles.waitText}>
              {t('dealer')}: {name(view.turn)} …
            </Text>
          )}
        </View>
      </View>
    </AppModal>
  );
}


const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  myScore: { flexDirection: 'row', alignItems: 'baseline', gap: 6, borderWidth: 1.5, borderColor: colors.us, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.panel },
  myScoreLabel: { color: colors.us, fontWeight: '700', fontSize: 13 },
  myScoreValue: { color: colors.text, fontWeight: '800', fontSize: 18 },
  myTaken: { color: colors.them, fontWeight: '800', fontSize: 13 },
  contract: { flex: 1, alignItems: 'flex-end' },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 14 },
  contractSub: { color: colors.textDim, fontSize: 11 },
  center: { alignItems: 'center', justifyContent: 'center' },
  passBox: { alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.lg, paddingHorizontal: 18, paddingVertical: 10, borderWidth: 1, borderColor: colors.panelBorder, maxWidth: 230 },
  passArrow: { color: colors.gold, fontSize: 26, fontWeight: '900', lineHeight: 30 },
  passTitle: { color: colors.goldSoft, fontWeight: '800', textAlign: 'center' },
  passSub: { color: colors.text, fontSize: 12, marginTop: 2, textAlign: 'center' },
  passCards: { flexDirection: 'row', gap: 4, marginTop: 6, direction: 'ltr' },
  actions: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  brokenNote: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginTop: 2, textAlign: 'center' },
  handWrap: { alignItems: 'center', paddingTop: 26, minHeight: 130 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  // Above the hand (a lifted card reaches this line), on a pill so it stays readable.
  hint: { position: 'absolute', top: -8, zIndex: 2, color: colors.goldSoft, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 1, overflow: 'hidden' },
  newDot: { position: 'absolute', top: -8, left: 2, backgroundColor: colors.gold, borderRadius: 9, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', ...shadow },
  newDotText: { color: colors.ink, fontSize: 11, fontWeight: '900', lineHeight: 14 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  moonTitle: { color: colors.gold, fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  moonRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' },
  moon: { color: colors.gold, fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 15 },
  nameCell: { flex: 2, fontWeight: '700' },
  head: { fontWeight: '800', color: colors.textDim, fontSize: 13 },
  label: { color: colors.textDim },
  big: { fontSize: 18, fontWeight: '900', color: colors.goldSoft },
  sheetTitle: { color: colors.goldSoft, fontWeight: '800', fontSize: 14, textAlign: 'center', marginTop: 12, marginBottom: 2 },
  gridRow: { flexDirection: 'row', paddingVertical: 3 },
  gridHead: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  gridCell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 13 },
  gridName: { fontSize: 11, lineHeight: 14 },
  ruleNote: { color: colors.textDim, fontSize: 12, marginTop: 10, textAlign: 'center' },
});
