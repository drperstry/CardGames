import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../Text';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isRed, rankOf, RANKS, SUIT_SYMBOL, suitOf, type Card, type Suit } from '../../engine/cards';
import { team, type TarneebAction, type TarneebView } from '../../games/tarneeb/engine';
import { t, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard, suitName } from '../PlayingCard';
import { POS, ScoreChip, SeatBadge, TrickArea, useLingeringTrick, FeltTable } from '../table/shared';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';

export interface TarneebTableProps {
  view: TarneebView;
  seats: SeatInfo[];
  onAction: (a: TarneebAction) => void;
  onLeave: () => void;
}

export function TarneebTable({ view, seats, onAction, onLeave }: TarneebTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const myTurn = view.turn === me && view.legal.length > 0;
  const myTeam = team(me);
  const trick = useLingeringTrick(view);

  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const bubble = (seat: number): string | null => {
    if (view.phase !== 'bidding') return null;
    const b = [...view.bids].reverse().find((x) => x.seat === seat);
    if (!b) return null;
    return b.bid === 'pass' ? t('pass') : String(b.bid);
  };

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.scores}>
          <ScoreChip label={t('us')} value={view.scores[myTeam]} color={colors.us} tricks={view.phase === 'playing' ? view.tricksWon[myTeam] : null} />
          <ScoreChip label={t('them')} value={view.scores[1 - myTeam]} color={colors.them} tricks={view.phase === 'playing' ? view.tricksWon[1 - myTeam] : null} />
        </View>
        <View style={styles.contract}>
          {view.high && view.trump ? (
            <Text style={styles.contractText}>
              {view.high.bid}{' '}
              <Text style={{ color: isRed(view.trump) ? '#FF8A8A' : colors.text }}>{SUIT_SYMBOL[view.trump]}</Text>
              {' · '}
              {team(view.high.seat) === myTeam ? t('us') : t('them')}
            </Text>
          ) : (
            <Text style={styles.contractDim}>
              {t('target')} {view.targetScore}
            </Text>
          )}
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
              isTurn={view.turn === seat && view.phase !== 'roundOver'}
              isDealer={view.dealer === seat}
              lastBid={bubble(seat)}
              shownCards={null}
              isDeclarer={view.phase === 'playing' && view.high?.seat === seat}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          {view.phase === 'bidding' || view.phase === 'trump' ? (
            <Animated.View entering={ZoomIn} style={styles.biddingBox}>
              <Text style={styles.biddingTitle}>{view.phase === 'trump' ? t('chooseTrump') : t('bidding')}</Text>
              <Text style={styles.biddingHigh}>{view.high ? `${view.high.bid} · ${seats[view.high.seat]?.name ?? ''}` : '—'}</Text>
            </Animated.View>
          ) : (
            <TrickArea plays={trick} rel={rel} cardWidth={Math.min(64, width * 0.15)} winner={view.phase === 'playing' && view.trick.length === 0 ? (view.lastTrick?.winner ?? null) : null} />
          )}
        </View>
      </FeltTable>

      <Actions view={view} myTurn={myTurn} onAction={onAction} seats={seats} />
      <Hand view={view} myTurn={myTurn} onAction={onAction} />
      <Summary view={view} myTeam={myTeam} onAction={onAction} onLeave={onLeave} seats={seats} />
    </Backdrop>
  );
}

function Actions({ view, myTurn, onAction, seats }: { view: TarneebView; myTurn: boolean; onAction: (a: TarneebAction) => void; seats: SeatInfo[] }) {
  const tap = (a: TarneebAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onAction(a);
  };
  if (view.phase === 'roundOver' || view.phase === 'gameOver') return <View style={styles.actions} />;
  if (!myTurn || view.phase === 'playing') {
    return (
      <View style={styles.actions}>
        <Text style={myTurn ? styles.turnText : styles.waitText}>{myTurn ? t('yourTurn') : `${seats[view.turn]?.name ?? ''} …`}</Text>
      </View>
    );
  }
  if (view.phase === 'trump') {
    return (
      <Animated.View entering={FadeIn} style={[styles.actions, styles.row]}>
        {view.legal.map((a) =>
          a.type === 'trump' ? (
            <Pressable key={a.suit} onPress={() => tap(a)} style={({ pressed }) => [styles.suitBtn, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={suitName(a.suit)}>
              <Text style={[styles.suitText, { color: isRed(a.suit) ? colors.red : colors.black }]}>{SUIT_SYMBOL[a.suit]}</Text>
            </Pressable>
          ) : null,
        )}
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn} style={[styles.actions, styles.row]}>
      {view.legal.map((a) => (
        <GameButton
          key={a.type === 'bid' ? a.bid : 'pass'}
          label={a.type === 'pass' ? t('pass') : a.type === 'bid' ? String(a.bid) : ''}
          variant={a.type === 'pass' ? 'ghost' : 'gold'}
          size="sm"
          style={a.type === 'bid' ? { minWidth: 46 } : undefined}
          onPress={() => tap(a)}
        />
      ))}
    </Animated.View>
  );
}

function sortHand(hand: Card[], trump: Suit | null): Card[] {
  const base: Suit[] = ['S', 'H', 'C', 'D'];
  const order = trump ? [trump, ...base.filter((s) => s !== trump)] : base;
  return hand
    .slice()
    .sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || RANKS.indexOf(rankOf(b)) - RANKS.indexOf(rankOf(a)));
}

function Hand({ view, myTurn, onAction }: { view: TarneebView; myTurn: boolean; onAction: (a: TarneebAction) => void }) {
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<Card | null>(null);
  const playable = useMemo(() => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))), [view.legal]);
  const hand = useMemo(() => sortHand(view.hand, view.trump), [view.hand, view.trump]);
  const selected = picked && view.phase === 'playing' && view.hand.includes(picked) ? picked : null;
  const n = Math.max(hand.length, 1);
  const step = 0.5; // 13 cards: tighter fan than Baloot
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

function Summary({
  view,
  myTeam,
  onAction,
  onLeave,
  seats,
}: {
  view: TarneebView;
  myTeam: number;
  onAction: (a: TarneebAction) => void;
  onLeave: () => void;
  seats: SeatInfo[];
}) {
  const r = view.lastRound;
  if (!r) return null;
  const visible = view.phase === 'roundOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const bidderUs = team(r.bidder) === myTeam;
  const rows: [string, string | number, string | number][] = [
    [t('tricks'), r.tricks[myTeam], r.tricks[1 - myTeam]],
    [t('total'), signed(r.awarded[myTeam]), signed(r.awarded[1 - myTeam])],
  ];
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
          {view.phase === 'gameOver' && view.winnerTeam === myTeam ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>
            {view.phase === 'gameOver' && view.winnerTeam !== null
              ? `${view.winnerTeam === myTeam ? t('us') : t('them')} ${t('winner')}`
              : `${seats[r.bidder]?.name ?? ''} · ${r.bid} ${SUIT_SYMBOL[r.trump]}`}
          </Text>
          <Text style={[styles.banner, { color: r.made ? colors.gold : colors.danger }]}>
            {r.kaboot ? t('kaboot') : r.made ? t('contractMade') : t('contractFailed')} ({bidderUs ? t('us') : t('them')})
          </Text>
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.label]} />
            <Text style={[styles.cell, styles.head, { color: colors.us }]}>{t('us')}</Text>
            <Text style={[styles.cell, styles.head, { color: colors.them }]}>{t('them')}</Text>
          </View>
          {rows.map(([label, a, b]) => (
            <View key={label} style={styles.sheetRow}>
              <Text style={[styles.cell, styles.label]}>{label}</Text>
              <Text style={styles.cell}>{a}</Text>
              <Text style={styles.cell}>{b}</Text>
            </View>
          ))}
          <View style={[styles.sheetRow, { borderBottomWidth: 0 }]}>
            <Text style={[styles.cell, styles.label]}>{t('scoreSheet')}</Text>
            <Text style={[styles.cell, styles.big]}>{view.scores[myTeam]}</Text>
            <Text style={[styles.cell, styles.big]}>{view.scores[1 - myTeam]}</Text>
          </View>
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

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  scores: { flexDirection: 'row', gap: 8, flex: 1 },
  contract: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 15 },
  contractDim: { color: colors.textDim, fontSize: 13 },
  table: { flex: 1, margin: 10, borderRadius: 140, backgroundColor: colors.feltLight, borderWidth: 6, borderColor: '#3B2A17', alignItems: 'center', justifyContent: 'center', ...shadow },
  center: { alignItems: 'center', justifyContent: 'center' },
  biddingBox: { alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.lg, paddingHorizontal: 22, paddingVertical: 14, borderWidth: 1, borderColor: colors.panelBorder },
  biddingTitle: { color: colors.goldSoft, fontWeight: '700' },
  biddingHigh: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 4 },
  actions: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center' },
  bidBtn: { backgroundColor: colors.gold, borderRadius: radius.pill, minWidth: 42, paddingVertical: 10, paddingHorizontal: 10, alignItems: 'center', ...shadow },
  bidText: { color: colors.ink, fontWeight: '900', fontSize: 16 },
  passBtn: { backgroundColor: colors.panel, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.panelBorder },
  passText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  suitBtn: { backgroundColor: colors.cardFace, width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', ...shadow },
  suitText: { fontSize: 30 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  handWrap: { alignItems: 'center', paddingTop: 26, minHeight: 130 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  hint: { position: 'absolute', top: -2, color: colors.goldSoft, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  banner: { fontSize: 16, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sheetRow: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 16 },
  head: { fontWeight: '800' },
  label: { color: colors.textDim },
  big: { fontSize: 22, fontWeight: '900', color: colors.goldSoft },
  primary: { marginTop: 16, backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
});
