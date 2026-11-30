import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withTiming, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rankOf, RANKS, suitOf, type Card, type Suit } from '../../engine/cards';
import { team, type BasraAction, type BasraTeamTally, type BasraView, type LastPlay } from '../../games/basra/engine';
import { t, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard } from '../PlayingCard';
import { FeltTable, POS, SeatBadge, useTimer, type Pos } from '../table/shared';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';

export interface BasraTableProps {
  view: BasraView;
  seats: SeatInfo[];
  onAction: (a: BasraAction) => void;
  onLeave: () => void;
}

export function BasraTable({ view, seats, onAction, onLeave }: BasraTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const me = view.seat;
  const n = view.players === 2 ? 2 : 4;
  // Head to head: the opponent sits across (top). Four players: physical anticlockwise order.
  const rel = (seat: number) => POS[n === 2 ? (seat === me ? 0 : 2) : (seat - me + 4) % 4];
  const sides = sideLabels(n);
  const myTurn = view.turn === me && view.legal.length > 0;
  const myTeam = team(me);
  const [picked, setPicked] = useState<Card | null>(null);
  const selected = picked && view.phase === 'playing' && view.hand.includes(picked) ? picked : null;
  const preview = selected ? view.previews[selected] : null;

  useEffect(() => {
    if (myTurn) Haptics.selectionAsync().catch(() => {});
  }, [myTurn]);

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.scores}>
          <TeamScore label={sides.mine} color={colors.us} score={view.scores[myTeam]} pile={view.pileCounts[myTeam]} basras={view.basras[myTeam].length} />
          <TeamScore label={sides.theirsShort} color={colors.them} score={view.scores[1 - myTeam]} pile={view.pileCounts[1 - myTeam]} basras={view.basras[1 - myTeam].length} />
        </View>
        <View style={styles.contract} accessibilityLabel={`${t('bsPack')} ${view.stockCount} · ${t('ruleTarget')} ${view.targetScore}`}>
          <Text style={styles.contractText}>
            🂠 {view.stockCount} · {view.targetScore}
          </Text>
        </View>
      </View>

      <FeltTable>
        {Array.from({ length: n - 1 }, (_x, i) => i + 1).map((offset) => {
          const seat = (me + offset) % n;
          return (
            <SeatBadge
              key={seat}
              pos={rel(seat)}
              info={seats[seat]}
              count={view.handCounts[seat]}
              isTurn={view.turn === seat && view.phase === 'playing'}
              isDealer={view.dealer === seat}
              lastBid={null}
              shownCards={null}
              isDeclarer={false}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          <Floor floor={view.floor} highlight={preview?.take ?? []} lastPlay={view.lastPlay} rel={rel} />
        </View>
        <BasraBanner lastPlay={view.lastPlay} seats={seats} />
      </FeltTable>

      <View style={styles.actions}>
        {preview && myTurn ? (
          <Animated.View entering={FadeIn}>
            <Text style={[styles.previewText, preview.basra > 0 && { color: colors.gold }]}>
              {preview.take.length
                ? `${preview.take.length === view.floor.length ? t('bsSweep') : `${t('bsTakes')} ${preview.take.length}`}${preview.basra ? ` · ${t('bsBasra')} +${preview.basra}` : ''}`
                : t('bsStays')}
            </Text>
            <Text style={styles.hint}>{t('tapAgain')}</Text>
          </Animated.View>
        ) : (
          <Text style={myTurn ? styles.turnText : styles.waitText}>
            {view.phase !== 'playing' ? '' : myTurn ? t('yourTurn') : `${seats[view.turn]?.name ?? ''} …`}
          </Text>
        )}
      </View>
      <Hand view={view} myTurn={myTurn} selected={selected} onSelect={setPicked} onAction={onAction} />
      <Summary view={view} me={me} onAction={onAction} onLeave={onLeave} seats={seats} />
    </Backdrop>
  );
}

/** Column/score labels: "Us/Them" for partnerships, "You/Opponent" head to head. */
function sideLabels(players: number) {
  return players === 2
    ? { mine: t('you'), theirs: t('bsOpponent'), theirsShort: t('bsRival') }
    : { mine: t('us'), theirs: t('them'), theirsShort: t('them') };
}

function TeamScore({ label, color, score, pile, basras }: { label: string; color: string; score: number; pile: number; basras: number }) {
  return (
    <View style={[styles.teamChip, { borderColor: color }]} accessibilityLabel={`${label} ${score}, ${t('bsCards')} ${pile}, ${t('bsBasras')} ${basras}`}>
      <View style={[styles.chipDot, { backgroundColor: color }]} />
      <Text style={[styles.chipLabel, { color }]}>{label}</Text>
      <Text style={styles.chipValue}>{score}</Text>
      <View style={styles.pill}>
        <Text style={styles.pillText}>
          🂠 {pile}
          {basras ? ` ★${basras}` : ''}
        </Text>
      </View>
    </View>
  );
}

/** The face-up cards in the middle, plus the last capture being gathered toward the capturer. */
function Floor({ floor, highlight, lastPlay, rel }: { floor: Card[]; highlight: Card[]; lastPlay: LastPlay | null; rel: (s: number) => Pos }) {
  const { width } = useWindowDimensions();
  const n = floor.length;
  // Keep clear of the side seats: about 3 cards a row, more when the floor fills up.
  const perRow = n <= 6 ? 3 : n <= 12 ? 4 : 5;
  const avail = Math.max(160, width - 190);
  const cardW = Math.min(56, (avail - (perRow - 1) * 6 - perRow * 4) / perRow);
  const marked = new Set(highlight);
  return (
    <View style={[styles.floorBox, { minHeight: cardW * 1.42 * 2 + 20 }]}>
      {n === 0 ? <Text style={styles.emptyFloor}>{t('bsEmptyFloor')}</Text> : null}
      <View style={[styles.floor, { maxWidth: perRow * (cardW + 4) + (perRow - 1) * 6 }]}>
        {floor.map((c) => (
          <Animated.View key={c} entering={ZoomIn.springify().damping(14)} exiting={ZoomOut.duration(160)} style={[styles.floorCard, marked.has(c) && styles.marked]}>
            <PlayingCard card={c} width={cardW} />
          </Animated.View>
        ))}
      </View>
      {lastPlay && lastPlay.captured.length ? <CaptureSweep key={`${lastPlay.seat}:${lastPlay.card}`} play={lastPlay} dir={rel(lastPlay.seat)} cardW={cardW} /> : null}
    </View>
  );
}

/** The capturing card on top of what it took, held for a moment, then swept to the capturer's side. */
function CaptureSweep({ play, dir, cardW }: { play: LastPlay; dir: Pos; cardW: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(750, withTiming(1, { duration: 420, easing: Easing.in(Easing.cubic) }));
  }, [p]);
  const dist = cardW * 3.2;
  const target = { bottom: { x: 0, y: dist }, top: { x: 0, y: -dist }, left: { x: -dist, y: 0 }, right: { x: dist, y: 0 } }[dir];
  const style = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    // Starts a third of the way toward the capturer so the floor stays readable underneath.
    transform: [{ translateX: target.x * (0.35 + 0.65 * p.value) }, { translateY: target.y * (0.35 + 0.65 * p.value) }, { scale: 1 - p.value * 0.4 }],
  }));
  const cards = [...play.captured, play.card];
  const w = cardW * 0.8;
  return (
    <Animated.View style={[styles.sweep, style]} pointerEvents="none">
      <Animated.View entering={ZoomIn.duration(180)} style={styles.sweepRow}>
        {cards.map((c, i) => (
          <PlayingCard key={c} card={c} width={w} style={{ marginLeft: i ? -w * 0.6 : 0, transform: [{ rotate: `${(i - cards.length / 2) * 5}deg` }] }} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function BasraBanner({ lastPlay, seats }: { lastPlay: LastPlay | null; seats: SeatInfo[] }) {
  const key = lastPlay && lastPlay.basra > 0 ? `${lastPlay.seat}:${lastPlay.card}` : null;
  const [done, setDone] = useState<string | null>(null);
  const timer = useTimer();
  useEffect(() => {
    if (!key) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    timer.set(() => setDone(key), 1800);
  }, [key, timer]);
  const shown = key && key !== done ? lastPlay : null;
  if (!shown) return null;
  return (
    <View style={styles.bannerWrap} pointerEvents="none">
      <Animated.View entering={ZoomIn.springify().damping(10)} exiting={ZoomOut} style={styles.basraBanner}>
        <Text style={styles.basraText}>{shown.basra > 10 ? t('bsDoubleBasra') : t('bsBasra')}</Text>
        <Text style={styles.basraSub}>
          {seats[shown.seat]?.name ?? ''} · +{shown.basra}
        </Text>
      </Animated.View>
    </View>
  );
}

function sortHand(hand: Card[]): Card[] {
  const order: Suit[] = ['S', 'H', 'C', 'D'];
  return hand.slice().sort((a, b) => RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)) || order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)));
}

function Hand({
  view,
  myTurn,
  selected,
  onSelect,
  onAction,
}: {
  view: BasraView;
  myTurn: boolean;
  selected: Card | null;
  onSelect: (c: Card | null) => void;
  onAction: (a: BasraAction) => void;
}) {
  const { width } = useWindowDimensions();
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const cardW = Math.min(84, (width - 40) / 4.4);
  return (
    <View style={styles.handWrap}>
      <View style={styles.hand}>
        {hand.map((c, i) => (
          <PlayingCard
            key={c}
            card={c}
            dealDelay={i * 70}
            width={cardW}
            selected={selected === c}
            style={{ marginLeft: i ? 6 : 0 }}
            onPress={() => {
              if (!myTurn) {
                onSelect(selected === c ? null : c);
                return;
              }
              if (selected === c) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                onAction({ type: 'play', card: c });
                onSelect(null);
              } else {
                Haptics.selectionAsync().catch(() => {});
                onSelect(c);
              }
            }}
          />
        ))}
      </View>
    </View>
  );
}

const ROWS: { key: keyof BasraTeamTally; label: () => string }[] = [
  { key: 'cards', label: () => t('bsCards') },
  { key: 'majority', label: () => t('bsMajority') },
  { key: 'jacksAces', label: () => t('bsJacksAces') },
  { key: 'twoClubs', label: () => '2♣' },
  { key: 'tenDiamonds', label: () => '10♦' },
  { key: 'basraPoints', label: () => t('bsBasras') },
  { key: 'total', label: () => t('bsDeal') },
];

function Summary({
  view,
  me,
  onAction,
  onLeave,
  seats,
}: {
  view: BasraView;
  me: number;
  onAction: (a: BasraAction) => void;
  onLeave: () => void;
  seats: SeatInfo[];
}) {
  const r = view.lastRound;
  if (!r) return null;
  const visible = view.phase === 'roundOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const myTeam = team(me);
  const cols = [myTeam, 1 - myTeam];
  const sides = sideLabels(view.players);
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        {view.phase === 'gameOver' && view.winnerTeam === myTeam ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>
            {view.phase === 'gameOver' && view.winnerTeam !== null
              ? `${view.players === 2 ? (seats[view.winnerTeam]?.name ?? '') : view.winnerTeam === myTeam ? t('us') : t('them')} ${t('winner')}`
              : `${t('round')} ${r.round + 1}`}
          </Text>
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.nameCell, styles.label]} />
            <Text style={[styles.cell, styles.head, { color: colors.us }]}>{sides.mine}</Text>
            <Text style={[styles.cell, styles.head, { color: colors.them }]}>{sides.theirs}</Text>
          </View>
          {ROWS.map((row) => (
            <View key={row.key} style={[styles.sheetRow, row.key === 'total' && styles.totalRow]}>
              <Text style={[styles.cell, styles.nameCell]} numberOfLines={1}>
                {row.label()}
              </Text>
              {cols.map((tm) => {
                const v = r.teams[tm][row.key];
                const extra = row.key === 'basraPoints' && r.teams[tm].basras ? ` (${r.teams[tm].basras})` : '';
                return (
                  <Text key={tm} style={[styles.cell, row.key === 'total' && styles.big, v === 0 && row.key !== 'cards' && styles.zero]}>
                    {v}
                    {extra}
                  </Text>
                );
              })}
            </View>
          ))}
          <View style={[styles.sheetRow, { borderBottomWidth: 0 }]}>
            <Text style={[styles.cell, styles.nameCell, styles.label]}>{t('total')}</Text>
            {cols.map((tm) => (
              <Text key={tm} style={[styles.cell, styles.big, { color: colors.gold }]}>
                {r.scoresAfter[tm]}
              </Text>
            ))}
          </View>
          {r.carryAfter ? <Text style={styles.ruleNote}>🔁 {t('bsCarry')} (+{r.carryAfter})</Text> : null}
          {r.lastTakerTeam !== null ? (
            <Text style={styles.ruleNote}>
              {t('bsLastCards')} {r.lastTakerTeam === myTeam ? sides.mine : sides.theirs}
            </Text>
          ) : null}
          <Text style={styles.ruleNote}>{t('bsWinRule')}</Text>
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 16 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 16 }} />
          ) : (
            <Text style={styles.waitText}>
              {t('dealer')}: {seats[view.turn]?.name ?? ''} …
            </Text>
          )}
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  scores: { flexDirection: 'row', gap: 6, flex: 1, flexWrap: 'wrap' },
  teamChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, backgroundColor: colors.panel },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  chipLabel: { fontSize: 12, fontWeight: '800' },
  chipValue: { fontSize: 15, fontWeight: '900', color: colors.text },
  pill: { paddingHorizontal: 5, borderRadius: radius.pill, backgroundColor: colors.glass },
  pillText: { color: colors.goldSoft, fontSize: 11, fontWeight: '700' },
  contract: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 13 },
  center: { alignItems: 'center', justifyContent: 'center' },
  floorBox: { alignItems: 'center', justifyContent: 'center' },
  // Floor cards keep their left-to-right order in Arabic too.
  floor: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, direction: 'ltr' },
  floorCard: { borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  marked: { borderColor: colors.gold, transform: [{ translateY: -4 }], ...shadow },
  emptyFloor: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  sweep: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  sweepRow: { flexDirection: 'row', direction: 'ltr' },
  bannerWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  basraBanner: { backgroundColor: colors.gold, paddingHorizontal: 26, paddingVertical: 10, borderRadius: radius.lg, alignItems: 'center', ...shadow },
  basraText: { color: colors.ink, fontSize: 30, fontWeight: '900' },
  basraSub: { color: colors.ink, fontSize: 13, fontWeight: '700', opacity: 0.8 },
  actions: { minHeight: 40, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  previewText: { color: colors.goldSoft, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  handWrap: { alignItems: 'center', paddingTop: 30, minHeight: 150 },
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  hint: { color: colors.textDim, fontSize: 12, textAlign: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  totalRow: { backgroundColor: colors.glass },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 15 },
  nameCell: { flex: 2, fontWeight: '700' },
  head: { fontWeight: '800', fontSize: 14 },
  label: { color: colors.textDim },
  zero: { color: colors.textDim },
  big: { fontSize: 18, fontWeight: '900', color: colors.goldSoft },
  ruleNote: { color: colors.textDim, fontSize: 12, marginTop: 8, textAlign: 'center' },
});
