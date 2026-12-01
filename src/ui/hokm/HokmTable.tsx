import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isRed, RANK_LABEL, rankOf, RANKS, SUIT_SYMBOL, suitOf, type Card, type Suit } from '../../engine/cards';
import { team, TRICKS_TO_WIN, type HokmAction, type HokmHandSummary, type HokmView } from '../../games/hokm/engine';
import { t, tf, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { AppModal } from '../AppModal';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard, suitName } from '../PlayingCard';
import { FeltTable, num, POS, ScoreChip, SeatBadge, signed, TrickArea, useLingeringTrick } from '../table/shared';
import { TeamScoreSheet } from '../table/TeamScoreSheet';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';

export interface HokmTableProps {
  view: HokmView;
  seats: SeatInfo[];
  onAction: (a: HokmAction) => void;
  onLeave: () => void;
}

const suitColor = (s: Suit, onDark = true) => (isRed(s) ? (onDark ? '#FF8A8A' : colors.red) : onDark ? colors.text : colors.black);
/** Short card label ("Q♠") kept left-to-right inside Arabic sentences. */
const short = (c: Card) => `\u2066${RANK_LABEL[rankOf(c)]}${SUIT_SYMBOL[suitOf(c)]}\u2069`;
/** "Us/Them" for partnerships, "You/Rival" head to head. */
const sideLabels = (players: number) => (players === 2 ? { mine: t('you'), theirs: t('bsRival') } : { mine: t('us'), theirs: t('them') });
const resultText = (r: HokmHandSummary) => (r.result === 'kot' ? t('hkKot') : r.result === 'hakemKot' ? t('hkHakemKot') : t('hkHandWon'));

export function HokmTable({ view, seats, onAction, onLeave }: HokmTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const n = view.players === 2 ? 2 : 4;
  // Head to head: the opponent sits across (top). Four players: physical anticlockwise order.
  const rel = (seat: number) => POS[n === 2 ? (seat === me ? 0 : 2) : (seat - me + 4) % 4];
  const sides = sideLabels(n);
  const myTurn = view.turn === me && view.legal.length > 0;
  const myTeam = team(me);
  const trick = useLingeringTrick(view);
  const [sheetOpen, setSheetOpen] = useState(false);
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  // Two players: cards picked for the opening discard, remembered per hand so a new deal starts clean.
  const [picks, setPicks] = useState<{ round: number; cards: Card[] }>({ round: -1, cards: [] });
  const toss = view.discardNeed > 0 && picks.round === view.round ? picks.cards : [];
  const setToss = (cards: Card[]) => setPicks({ round: view.round, cards });

  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const live = view.phase === 'playing';
  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <Pressable style={styles.scores} onPress={() => setSheetOpen(true)} accessibilityRole="button" accessibilityLabel={t('scoreSheet')}>
          <ScoreChip label={sides.mine} value={view.scores[myTeam]} color={colors.us} tricks={live ? view.tricksWon[myTeam] : null} />
          <ScoreChip label={sides.theirs} value={view.scores[1 - myTeam]} color={colors.them} tricks={live ? view.tricksWon[1 - myTeam] : null} />
        </Pressable>
        <View style={styles.contract} accessibilityLabel={view.trump ? `${t('hkHakem')} ${name(view.hakem)} · ${suitName(view.trump)}` : `${t('target')} ${view.targetScore}`}>
          {view.trump ? (
            <Text style={styles.contractText}>
              👑 <Text style={{ color: suitColor(view.trump) }}>{SUIT_SYMBOL[view.trump]}</Text> · {team(view.hakem) === myTeam ? sides.mine : sides.theirs}
            </Text>
          ) : (
            <Text style={styles.contractDim}>
              {t('target')} {num(view.targetScore)}
            </Text>
          )}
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
              isTurn={view.phase === 'discard' ? view.discarded[seat] === false : view.turn === seat && (view.phase === 'playing' || view.phase === 'trump' || view.phase === 'draw')}
              isDealer={view.dealer === seat}
              lastBid={null}
              shownCards={null}
              isDeclarer={view.hakem === seat}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          {view.phase === 'trump' ? (
            <TrumpBox view={view} name={name} />
          ) : view.phase === 'discard' || view.phase === 'draw' ? (
            <StockBox view={view} name={name} />
          ) : (
            <TrickArea plays={trick} rel={rel} cardWidth={Math.min(64, width * 0.15)} winner={live && view.trick.length === 0 ? (view.lastTrick?.winner ?? null) : null} />
          )}
        </View>
      </FeltTable>

      {view.hakem === me && view.phase === 'playing' ? <Text style={styles.youHakem}>👑 {t('hkHakem')}</Text> : null}
      <Actions view={view} myTurn={myTurn} onAction={onAction} name={name} toss={toss} />
      <Hand view={view} myTurn={myTurn} onAction={onAction} toss={toss} setToss={setToss} />
      <Summary view={view} myTeam={myTeam} onAction={onAction} onLeave={onLeave} name={name} sheetOpen={sheetOpen} setSheetOpen={setSheetOpen} />
      {view.phase === 'playing' || view.phase === 'trump' ? (
        <HokmScoreSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} view={view} myTeam={myTeam} name={name} />
      ) : null}
    </Backdrop>
  );
}

/** While the Hakem looks at five cards: who is Hakem (and, in the first hand, the ace that made them Hakem). */
function TrumpBox({ view, name }: { view: HokmView; name: (s: number) => string }) {
  const mine = view.hakem === view.seat;
  const draw = view.round === 0 ? view.aceDraw.slice(-4) : [];
  return (
    <Animated.View entering={ZoomIn} style={styles.box}>
      {draw.length ? (
        <>
          <View style={styles.drawRow}>
            {draw.map((p, i) => (
              <View key={p.card} style={styles.drawCard}>
                <PlayingCard card={p.card} width={28} selected={i === draw.length - 1} />
                <Text style={styles.drawName} numberOfLines={1}>
                  {name(p.seat)}
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.notice}>{tf('hkFirstAce', { name: name(view.hakem) })}</Text>
        </>
      ) : null}
      {mine ? null : <Text style={styles.boxSub}>{tf('hkChoosing', { name: name(view.hakem) })}</Text>}
    </Animated.View>
  );
}

/** Two players: the face-down stock, your peek at its top card, and what the last draw did. */
function StockBox({ view, name }: { view: HokmView; name: (s: number) => string }) {
  const d = view.lastDraw;
  const note = !d
    ? null
    : d.seat === view.seat && d.kept && d.thrown
      ? tf(d.keptFirst ? 'hkYouKept' : 'hkYouTookNext', { kept: short(d.kept), thrown: short(d.thrown) })
      : tf(d.keptFirst ? 'hkTheyKept' : 'hkTheyTookNext', { name: name(d.seat) });
  return (
    <View style={styles.box}>
      <View style={styles.stockRow}>
        <View style={styles.stockPile} accessibilityLabel={`${t('hkStock')} ${view.stockCount}`}>
          <PlayingCard width={44} />
          <Text style={styles.drawName} numberOfLines={1}>
            {t('hkStock')} · {num(view.stockCount)}
          </Text>
        </View>
        {view.peek ? (
          <Animated.View key={view.stockCount} entering={ZoomIn} style={styles.stockPile}>
            <PlayingCard card={view.peek} width={44} selected />
          </Animated.View>
        ) : null}
      </View>
      {view.phase === 'discard' ? (
        view.discardNeed ? null : (
          <Text style={styles.boxSub}>{tf('hkDiscardWait', { name: name(view.discarded.findIndex((x) => !x)) })}</Text>
        )
      ) : note ? (
        <Text key={view.stockCount} style={styles.boxSub}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

function Actions({ view, myTurn, onAction, name, toss }: { view: HokmView; myTurn: boolean; onAction: (a: HokmAction) => void; name: (s: number) => string; toss: Card[] }) {
  if (view.phase === 'handOver' || view.phase === 'gameOver') return <View style={styles.actions} />;
  if (view.phase === 'discard') {
    if (!view.discardNeed) return <View style={styles.actions} />;
    const ready = toss.length === view.discardNeed;
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.turnText}>{tf('hkDiscardN', { n: num(view.discardNeed) })}</Text>
        <GameButton
          label={tf('hkDiscardBtn', { n: `${num(toss.length)}/${num(view.discardNeed)}` })}
          disabled={!ready}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onAction({ type: 'discard', cards: toss });
          }}
          style={{ marginTop: 6 }}
        />
      </Animated.View>
    );
  }
  if (view.phase === 'draw') {
    if (!myTurn) {
      return (
        <View style={styles.actions}>
          <Text style={styles.waitText}>{tf('hkDrawing', { name: name(view.turn) })}</Text>
        </View>
      );
    }
    const draw = (keep: boolean) => {
      Haptics.selectionAsync().catch(() => {});
      onAction({ type: 'draw', keep });
    };
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.drawPrompt}>{t('hkDrawPrompt')}</Text>
        <View style={[styles.row, { marginTop: 6 }]}>
          <GameButton label={`✋ ${t('hkKeepTop')}`} onPress={() => draw(true)} />
          <GameButton label={`🂠 ${t('hkTakeNext')}`} variant="ghost" onPress={() => draw(false)} />
        </View>
      </Animated.View>
    );
  }
  if (view.phase === 'trump' && myTurn) {
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.turnText}>{t('hkChooseFive')}</Text>
        <View style={[styles.row, { marginTop: 6 }]}>
          {view.legal.map((a) =>
            a.type === 'trump' ? (
              <Pressable
                key={a.suit}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onAction(a);
                }}
                style={({ pressed }) => [styles.suitBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={suitName(a.suit)}
              >
                <Text style={[styles.suitText, { color: suitColor(a.suit, false) }]}>{SUIT_SYMBOL[a.suit]}</Text>
              </Pressable>
            ) : null,
          )}
        </View>
      </Animated.View>
    );
  }
  return (
    <View style={styles.actions}>
      <Text style={myTurn ? styles.turnText : styles.waitText}>{myTurn ? t('yourTurn') : `${name(view.turn)} …`}</Text>
      {view.phase === 'playing' ? <Text style={styles.goal}>{tf('hkFirstToSevenShort', { n: num(TRICKS_TO_WIN) })}</Text> : null}
    </View>
  );
}

function sortHand(hand: Card[], trump: Suit | null): Card[] {
  const base: Suit[] = ['S', 'H', 'C', 'D'];
  const order = trump ? [trump, ...base.filter((s) => s !== trump)] : base;
  return hand
    .slice()
    .sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || RANKS.indexOf(rankOf(b)) - RANKS.indexOf(rankOf(a)));
}

function Hand({
  view,
  myTurn,
  onAction,
  toss,
  setToss,
}: {
  view: HokmView;
  myTurn: boolean;
  onAction: (a: HokmAction) => void;
  toss: Card[];
  setToss: (cards: Card[]) => void;
}) {
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<Card | null>(null);
  const playable = useMemo(() => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))), [view.legal]);
  const hand = useMemo(() => sortHand(view.hand, view.trump), [view.hand, view.trump]);
  const selected = picked && view.phase === 'playing' && view.hand.includes(picked) ? picked : null;
  const n = Math.max(hand.length, 1);
  const step = n <= 5 ? 0.8 : 0.5;
  const discarding = view.discardNeed > 0;
  const cardW = Math.min(72, (width - 20) / (n * step + (1 - step)));
  return (
    <View style={styles.handWrap}>
      {selected ? <Text style={styles.hint}>{t('tapAgain')}</Text> : null}
      <View style={styles.hand}>
        {hand.map((c, i) => {
          const canPlay = myTurn && playable.has(c);
          return (
            <PlayingCard
              key={c}
              card={c}
              dealDelay={i * 45}
              width={cardW}
              selected={discarding ? toss.includes(c) : selected === c}
              disabled={myTurn && view.phase === 'playing' && !canPlay}
              style={{ marginLeft: i ? -cardW * (1 - step) : 0 }}
              onPress={
                discarding
                  ? () => {
                      Haptics.selectionAsync().catch(() => {});
                      if (toss.includes(c)) setToss(toss.filter((x) => x !== c));
                      else if (toss.length < view.discardNeed) setToss([...toss, c]);
                    }
                  : view.phase === 'playing'
                  ? () => {
                      if (!canPlay) return;
                      if (selected === c) {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        onAction({ type: 'play', card: c });
                        setPicked(null);
                      } else {
                        Haptics.selectionAsync().catch(() => {});
                        setPicked(c);
                      }
                    }
                  : undefined
              }
            />
          );
        })}
      </View>
    </View>
  );
}

function Summary({
  view,
  myTeam,
  onAction,
  onLeave,
  name,
  sheetOpen,
  setSheetOpen,
}: {
  view: HokmView;
  myTeam: number;
  onAction: (a: HokmAction) => void;
  onLeave: () => void;
  name: (s: number) => string;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
}) {
  const r = view.lastHand;
  if (!r) return null;
  const visible = view.phase === 'handOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const weWon = r.winnerTeam === myTeam;
  const sides = sideLabels(view.players);
  const rows: [string, string, string][] = [
    [t('tricks'), num(r.tricks[myTeam]), num(r.tricks[1 - myTeam])],
    [t('hkPoints'), signed(r.awarded[myTeam]), signed(r.awarded[1 - myTeam])],
  ];
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        {view.phase === 'gameOver' && view.winnerTeam === myTeam ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>
            {view.phase === 'gameOver' && view.winnerTeam !== null
              ? `${view.winnerTeam === myTeam ? sides.mine : sides.theirs} ${t('winner')}`
              : `👑 ${name(r.hakem)} · ${SUIT_SYMBOL[r.trump]}`}
          </Text>
          <Text style={[styles.banner, { color: weWon ? colors.gold : colors.danger }]}>
            {resultText(r)} ({weWon ? sides.mine : sides.theirs})
          </Text>
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.label]} />
            <Text style={[styles.cell, styles.head, { color: colors.us }]}>{sides.mine}</Text>
            <Text style={[styles.cell, styles.head, { color: colors.them }]}>{sides.theirs}</Text>
          </View>
          {rows.map(([label, a, b]) => (
            <View key={label} style={styles.sheetRow}>
              <Text style={[styles.cell, styles.label]}>{label}</Text>
              <Text style={styles.cell}>{a}</Text>
              <Text style={styles.cell}>{b}</Text>
            </View>
          ))}
          <View style={[styles.sheetRow, { borderBottomWidth: 0 }]}>
            <Text style={[styles.cell, styles.label]}>{t('total')}</Text>
            <Text style={[styles.cell, styles.big]}>{num(view.scores[myTeam])}</Text>
            <Text style={[styles.cell, styles.big]}>{num(view.scores[1 - myTeam])}</Text>
          </View>
          {view.phase === 'handOver' ? (
            <Text style={styles.nextHakem}>
              👑 {t('hkNextHakem')}: {name(r.nextHakem)}
            </Text>
          ) : null}
          <Pressable onPress={() => setSheetOpen(true)} style={styles.sheetLink} accessibilityRole="button">
            <Text style={styles.sheetLinkText}>📋 {t('scoreSheet')}</Text>
          </Pressable>
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 16 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 16 }} />
          ) : (
            <Text style={styles.waitText}>
              {t('dealer')}: {name(view.turn)} …
            </Text>
          )}
        </View>
      </View>
      <HokmScoreSheet visible={visible && sheetOpen} onClose={() => setSheetOpen(false)} view={view} myTeam={myTeam} name={name} />
    </AppModal>
  );
}

/** One line per hand: the Hakem, trump, tricks and kot marks, points and running totals. */
function HokmScoreSheet({ visible, onClose, view, myTeam, name }: { visible: boolean; onClose: () => void; view: HokmView; myTeam: number; name: (s: number) => string }) {
  const rows = view.history.map((r) => ({
    title: `👑 ${name(r.hakem)}`,
    subtitle: `${SUIT_SYMBOL[r.trump]} · ${num(r.tricks[myTeam])}–${num(r.tricks[1 - myTeam])}${r.result === 'win' ? '' : ` · 💥 ${r.result === 'kot' ? t('hkKot') : t('hkHakemKot')}`}`,
    points: [r.awarded[myTeam], r.awarded[1 - myTeam]] as [number, number],
    running: [r.scoresAfter[myTeam], r.scoresAfter[1 - myTeam]] as [number, number],
  }));
  return (
    <TeamScoreSheet
      visible={visible}
      onClose={onClose}
      subtitle={`${t('target')}: ${num(view.targetScore)} · ${view.history.length ? t('hkPointsRule') : t('sheetEmpty')}`}
      firstHead={t('hkHakem')}
      rows={rows}
      totals={[view.scores[myTeam], view.scores[1 - myTeam]]}
      sides={view.players === 2 ? [t('you'), t('bsRival')] : undefined}
    />
  );
}

const styles = StyleSheet.create({
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  scores: { flexDirection: 'row', gap: 8, flex: 1 },
  contract: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 15 },
  contractDim: { color: colors.textDim, fontSize: 13 },
  center: { alignItems: 'center', justifyContent: 'center' },
  box: { alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.lg, paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, borderColor: colors.panelBorder, maxWidth: 210 },
  boxSub: { color: colors.text, fontSize: 13, marginTop: 4, textAlign: 'center' },
  drawRow: { flexDirection: 'row', gap: 6, direction: 'ltr', marginBottom: 4 },
  drawCard: { alignItems: 'center', width: 38 },
  drawName: { color: colors.textDim, fontSize: 10, marginTop: 2 },
  stockPile: { alignItems: 'center', minWidth: 70 },
  stockRow: { flexDirection: 'row', gap: 12, direction: 'ltr', alignItems: 'flex-end' },
  drawPrompt: { color: colors.goldSoft, fontSize: 13, textAlign: 'center', fontWeight: '700' },
  notice: { color: colors.goldSoft, fontSize: 12, marginBottom: 6, textAlign: 'center' },
  youHakem: { alignSelf: 'center', color: colors.gold, fontWeight: '800', fontSize: 13 },
  actions: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  suitBtn: { backgroundColor: colors.cardFace, width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', ...shadow },
  suitText: { fontSize: 30 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  goal: { color: colors.textDim, fontSize: 11, marginTop: 2 },
  handWrap: { alignItems: 'center', paddingTop: 26, minHeight: 130 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  // Above the hand (a lifted card reaches this line), on a pill so it stays readable.
  hint: { position: 'absolute', top: -8, zIndex: 2, color: colors.goldSoft, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 1, overflow: 'hidden' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  banner: { fontSize: 16, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sheetRow: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 16 },
  head: { fontWeight: '800' },
  label: { color: colors.textDim },
  big: { fontSize: 22, fontWeight: '900', color: colors.goldSoft },
  nextHakem: { color: colors.goldSoft, textAlign: 'center', marginTop: 10, fontWeight: '700' },
  sheetLink: { alignSelf: 'center', marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.glass },
  sheetLinkText: { color: colors.goldSoft, fontWeight: '700', fontSize: 14 },
});
