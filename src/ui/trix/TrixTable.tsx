import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../Text';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RANKS, SUIT_SYMBOL, suitOf, rankOf, type Card, type Suit } from '../../engine/cards';
import { teamScores, type TrixAction, type TrixView } from '../../games/trix/engine';
import { t, tf, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard } from '../PlayingCard';
import { POS, SeatBadge, TrickArea, useLingeringTrick, FeltTable, num, signed } from '../table/shared';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';
import { CONTRACT_ICON, CONTRACT_KEY, TrixScoreSheet, TrixSheetGrid } from './TrixScoreSheet';

export interface TrixTableProps {
  view: TrixView;
  seats: SeatInfo[];
  onAction: (a: TrixAction) => void;
  onLeave: () => void;
}

export function TrixTable({ view, seats, onAction, onLeave }: TrixTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const myTurn = view.turn === me && view.legal.length > 0;
  const trick = useLingeringTrick(view);
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  const [sheetOpen, setSheetOpen] = useState(false);
  const summaryShown = !!view.lastDeal && (view.phase === 'dealOver' || view.phase === 'gameOver');

  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const exposedBy = (seat: number) => {
    const cards = view.doubled.filter((d) => d.seat === seat).map((d) => d.card);
    return cards.length ? cards : null;
  };

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.topBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <Pressable
          onPress={() => setSheetOpen(true)}
          style={({ pressed }) => [styles.myScore, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel={t('scoreSheet')}
        >
          <Text style={styles.myScoreLabel}>{view.partners ? t('us') : t('you')}</Text>
          <Text style={styles.myScoreValue}>{num(view.partners ? teamScores(view.scores)[me % 2] : view.scores[me])}</Text>
          <Text style={styles.sheetIcon}>📋</Text>
        </Pressable>
        <View style={styles.contract}>
          <Text style={styles.contractText} numberOfLines={1}>
            {view.contract ? t(CONTRACT_KEY[view.contract]) : t('chooseContract')}
          </Text>
          <Text style={styles.contractSub}>
            {t('kingdom')}: {name(view.owner)} · {view.deal + 1}/{view.totalDeals}
          </Text>
          {view.contract === 'complex' || (view.phase === 'choose' && view.contracts.includes('complex')) ? (
            <Text style={styles.complexHelp} numberOfLines={1}>
              {t('complexHelp')}
            </Text>
          ) : null}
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
              isTurn={view.turn === seat && view.phase !== 'dealOver'}
              isDealer={view.owner === seat}
              lastBid={num(view.scores[seat])}
              shownCards={exposedBy(seat)}
              isDeclarer={false}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          {view.phase === 'choose' || view.phase === 'throwIn' ? (
            <Animated.View entering={ZoomIn} style={styles.notice}>
              {view.thrownInBy !== null ? <Text style={styles.noticeAlert}>{tf('thrownIn', { name: name(view.thrownInBy) })}</Text> : null}
              <Text style={styles.noticeText}>
                {view.phase === 'throwIn' ? `${name(view.turn)} · ${t('ruleThrowIn')} …` : `${name(view.owner)} · ${t('chooseContract')}`}
              </Text>
            </Animated.View>
          ) : view.contract === 'trix' ? (
            <LayoutView layout={view.layout} cardWidth={Math.min(40, width * 0.1)} />
          ) : (
            <TrickArea plays={trick} rel={rel} cardWidth={Math.min(62, width * 0.15)} winner={view.phase === 'playing' && view.trick.length === 0 ? (view.lastTrick?.winner ?? null) : null} />
          )}
        </View>
        {exposedBy(me) ? (
          <View style={styles.myExposed} pointerEvents="none">
            {exposedBy(me)!.map((c) => (
              <PlayingCard key={c} card={c} width={26} />
            ))}
          </View>
        ) : null}
      </FeltTable>

      <Actions view={view} myTurn={myTurn} onAction={onAction} name={name} />
      <Hand view={view} myTurn={myTurn} onAction={onAction} />
      <DealSummary view={view} onAction={onAction} onLeave={onLeave} name={name} />
      {/* While the summary is up the sheet shows inside it (iOS can't stack two sibling modals). */}
      <TrixScoreSheet visible={sheetOpen && !summaryShown} onClose={() => setSheetOpen(false)} history={view.history} seat={me} partners={view.partners} name={name} />
    </Backdrop>
  );
}

function LayoutView({ layout, cardWidth }: { layout: TrixView['layout']; cardWidth: number }) {
  const suits: Suit[] = ['S', 'H', 'D', 'C'];
  const card = (idx: number, s: Suit) => `${RANKS[idx]}${s}` as Card;
  return (
    <View style={{ gap: 6 }}>
      {suits.map((s) => {
        const l = layout[s];
        return (
          <View key={s} style={styles.layoutRow}>
            {l ? (
              <>
                <PlayingCard card={card(l.low, s)} width={cardWidth} />
                {l.low < 9 && l.high > 9 ? <PlayingCard card={card(9, s)} width={cardWidth} style={{ marginLeft: -cardWidth * 0.35 }} /> : null}
                {l.high !== l.low ? <PlayingCard card={card(l.high, s)} width={cardWidth} style={{ marginLeft: -cardWidth * 0.35 }} /> : null}
              </>
            ) : (
              <View style={[styles.layoutEmpty, { width: cardWidth, height: cardWidth * 1.42 }]}>
                <Text style={styles.layoutEmptyText}>J{SUIT_SYMBOL[s]}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Actions({ view, myTurn, onAction, name }: { view: TrixView; myTurn: boolean; onAction: (a: TrixAction) => void; name: (s: number) => string }) {
  const tap = (a: TrixAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onAction(a);
  };
  if (view.phase === 'dealOver' || view.phase === 'gameOver') return <View style={styles.actions} />;
  if (myTurn && view.phase === 'choose') {
    return (
      <Animated.View entering={FadeIn} style={[styles.actions, styles.row]}>
        {view.contracts.map((c) => {
          const available = view.legal.some((a) => a.type === 'choose' && a.contract === c);
          return (
            <Pressable
              key={c}
              disabled={!available}
              onPress={() => tap({ type: 'choose', contract: c })}
              style={({ pressed }) => [styles.contractBtn, !available && styles.used, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !available }}
            >
              <Text style={styles.contractIcon}>{CONTRACT_ICON[c]}</Text>
              <Text style={styles.contractLabel}>{t(CONTRACT_KEY[c])}</Text>
            </Pressable>
          );
        })}
      </Animated.View>
    );
  }
  if (myTurn && view.phase === 'throwIn') {
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.turnText}>{t('throwInPrompt')}</Text>
        <View style={[styles.row, { marginTop: 6 }]}>
          <GameButton variant="danger" label={t('throwIn')} onPress={() => tap({ type: 'throwIn' })} />
          <GameButton variant="ghost" label={t('keepHand')} onPress={() => tap({ type: 'keepHand' })} />
        </View>
      </Animated.View>
    );
  }
  if (myTurn && view.phase === 'doubling') {
    return (
      <Animated.View entering={FadeIn} style={[styles.actions, styles.row]}>
        {view.legal.map((a) =>
          a.type === 'double' ? (
            <GameButton
              key={a.card}
              variant="danger"
              label={`${t('double')} ${rankOf(a.card) === 'T' ? '10' : rankOf(a.card)}${SUIT_SYMBOL[suitOf(a.card)]}`}
              onPress={() => tap(a)}
            />
          ) : (
            <GameButton key="done" variant="ghost" label={t('done')} onPress={() => tap(a)} />
          ),
        )}
      </Animated.View>
    );
  }
  if (myTurn && view.legal.some((a) => a.type === 'pass')) {
    return (
      <View style={styles.actions}>
        <GameButton variant="ghost" label={t('pass')} onPress={() => tap({ type: 'pass' })} />
      </View>
    );
  }
  return (
    <View style={styles.actions}>
      <Text style={myTurn ? styles.turnText : styles.waitText}>{myTurn ? t('yourTurn') : `${name(view.turn)} …`}</Text>
    </View>
  );
}

function sortHand(hand: Card[]): Card[] {
  const order: Suit[] = ['S', 'H', 'C', 'D'];
  return hand.slice().sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || RANKS.indexOf(rankOf(b)) - RANKS.indexOf(rankOf(a)));
}

function Hand({ view, myTurn, onAction }: { view: TrixView; myTurn: boolean; onAction: (a: TrixAction) => void }) {
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<Card | null>(null);
  const playable = useMemo(() => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))), [view.legal]);
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const selected = picked && view.phase === 'playing' && view.hand.includes(picked) ? picked : null;
  const step = 0.5;
  const cardW = Math.min(72, (width - 20) / (Math.max(hand.length, 1) * step + (1 - step)));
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
              selected={selected === c}
              disabled={myTurn && view.phase === 'playing' && !canPlay}
              style={{ marginLeft: i ? -cardW * (1 - step) : 0 }}
              onPress={
                view.phase === 'playing'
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

function DealSummary({ view, onAction, onLeave, name }: { view: TrixView; onAction: (a: TrixAction) => void; onLeave: () => void; name: (s: number) => string }) {
  const [sheet, setSheet] = useState(false);
  const d = view.lastDeal;
  if (!d) return null;
  const visible = view.phase === 'dealOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextDeal');
  const order = [0, 1, 2, 3].sort((a, b) => view.scores[b] - view.scores[a]);
  const showSheet = sheet && view.history.length > 0;
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
          {view.phase === 'gameOver' && !!view.winners?.includes(view.seat) ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>
            {view.phase === 'gameOver' && view.winners
              ? `${view.winners.map(name).join(' & ')} ${t('winner')}`
              : `${t(CONTRACT_KEY[d.contract])} · ${name(d.owner)}`}
          </Text>
          {showSheet ? (
            <TrixSheetGrid history={view.history} seat={view.seat} partners={view.partners} name={name} maxHeight={300} />
          ) : (
            <ScrollView style={{ maxHeight: 300, flexShrink: 1 }}>
              {order.map((s) => (
                <View key={s} style={styles.sheetRow}>
                  <Text style={[styles.cell, styles.label, s === view.seat && { color: colors.goldSoft }]} numberOfLines={1}>
                    {name(s)}
                  </Text>
                  <Text style={[styles.cell, { color: d.points[s] < 0 ? colors.them : d.points[s] > 0 ? colors.us : colors.text }]}>{signed(d.points[s])}</Text>
                  <Text style={[styles.cell, styles.big]}>{num(view.scores[s])}</Text>
                </View>
              ))}
              {view.partners ? (
                <Text style={styles.waitText}>
                  {t('us')} {num(teamScores(view.scores)[view.seat % 2])} · {t('them')} {num(teamScores(view.scores)[1 - (view.seat % 2)])}
                </Text>
              ) : null}
            </ScrollView>
          )}
          <Pressable onPress={() => setSheet((x) => !x)} style={({ pressed }) => [styles.sheetToggle, pressed && { opacity: 0.75 }]} accessibilityRole="button">
            <Text style={styles.sheetToggleText}>{showSheet ? `↩ ${t('trixThisDeal')}` : `📋 ${t('scoreSheet')}`}</Text>
          </Pressable>
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 16 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextDeal' })} size="lg" style={{ marginTop: 16 }} />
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
  root: { flex: 1, backgroundColor: colors.felt },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  myScore: { flexDirection: 'row', alignItems: 'baseline', gap: 6, borderWidth: 1.5, borderColor: colors.us, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.panel },
  myScoreLabel: { color: colors.us, fontWeight: '700', fontSize: 13 },
  myScoreValue: { color: colors.text, fontWeight: '800', fontSize: 18 },
  sheetIcon: { fontSize: 12 },
  sheetToggle: { alignSelf: 'center', marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder },
  sheetToggleText: { color: colors.goldSoft, fontWeight: '700', fontSize: 13 },
  contract: { flex: 1, alignItems: 'flex-end' },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 15 },
  contractSub: { color: colors.textDim, fontSize: 11 },
  table: { flex: 1, margin: 10, borderRadius: 140, backgroundColor: colors.feltLight, borderWidth: 6, borderColor: '#3B2A17', alignItems: 'center', justifyContent: 'center', ...shadow },
  center: { alignItems: 'center', justifyContent: 'center' },
  notice: { backgroundColor: colors.panel, borderRadius: radius.lg, paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, borderColor: colors.panelBorder },
  noticeText: { color: colors.goldSoft, fontWeight: '700', textAlign: 'center' },
  noticeAlert: { color: colors.text, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  complexHelp: { color: colors.textDim, fontSize: 11, textAlign: 'center', marginTop: 2 },
  myExposed: { position: 'absolute', bottom: 10, flexDirection: 'row', gap: 4 },
  layoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  layoutEmpty: { borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center' },
  layoutEmptyText: { color: colors.textDim, fontSize: 11 },
  actions: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center' },
  contractBtn: { backgroundColor: colors.gold, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center', minWidth: 64, ...shadow },
  contractIcon: { color: colors.ink, fontWeight: '900', fontSize: 16 },
  contractLabel: { color: colors.ink, fontWeight: '700', fontSize: 11 },
  used: { opacity: 0.3 },
  goldBtn: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16, ...shadow },
  goldText: { color: colors.ink, fontWeight: '800', fontSize: 15 },
  ghostBtn: { backgroundColor: colors.panel, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.panelBorder },
  ghostText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  handWrap: { alignItems: 'center', paddingTop: 26, minHeight: 130 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  // Above the hand (a lifted card reaches this line), on a pill so it stays readable.
  hint: { position: 'absolute', top: -8, zIndex: 2, color: colors.goldSoft, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 1, overflow: 'hidden' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 19, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  sheetRow: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 16 },
  label: { color: colors.textDim, flex: 1.6 },
  big: { fontSize: 18, fontWeight: '900', color: colors.goldSoft },
  primary: { marginTop: 16, backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
});
