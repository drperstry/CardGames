import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rankOf, RANKS, suitOf, type Card, type Suit } from '../../engine/cards';
import { EXCHANGE_COUNT, partner, team, type SpadesAction, type SpadesView, type TeamRoundResult } from '../../games/spades/engine';
import { t, tf, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard } from '../PlayingCard';
import { FeltTable, POS, SeatBadge, TrickArea, useLingeringTrick, signed } from '../table/shared';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';

export interface SpadesTableProps {
  view: SpadesView;
  seats: SeatInfo[];
  onAction: (a: SpadesAction) => void;
  onLeave: () => void;
}

const bidLabel = (b: number, blind = false) => (b === 0 ? t(blind ? 'spBlindNil' : 'spNil') : String(b));
/** Sum of a team's non-Nil bids so far. */
const teamBid = (bids: (number | null)[], tm: number) => [tm, tm + 2].reduce((a, s) => a + (bids[s] ?? 0), 0);

export function SpadesTable({ view, seats, onAction, onLeave }: SpadesTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const myTurn = view.turn === me && view.legal.length > 0;
  const trick = useLingeringTrick(view);
  const myTeam = team(me);
  const myExchange = view.phase === 'exchange' && view.turn === me;
  // The exchange selection belongs to one deal and one stage.
  const stageKey = `${view.round}:${view.exchange?.stage ?? ''}`;
  const [pick, setPick] = useState<{ key: string; cards: Card[] }>({ key: stageKey, cards: [] });
  const picked = pick.key === stageKey && myExchange ? pick.cards : [];
  const togglePick = (c: Card) =>
    setPick({ key: stageKey, cards: picked.includes(c) ? picked.filter((x) => x !== c) : picked.length < EXCHANGE_COUNT ? [...picked, c] : picked });

  const wasMyTurn = useRef(false);
  useEffect(() => {
    const now = myTurn || myExchange;
    if (now && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = now;
  }, [myTurn, myExchange]);

  /** Bid bubble while bidding; "won/bid" while playing. */
  const bubble = (seat: number): string | null => {
    const b = view.bids[seat];
    if (b === null) return null;
    if (view.phase === 'playing') return b === 0 ? `${bidLabel(0, view.blind[seat])} · ${view.seatTricks[seat]}` : `${view.seatTricks[seat]}/${b}`;
    return view.phase === 'bidding' || view.phase === 'exchange' ? bidLabel(b, view.blind[seat]) : null;
  };
  const myBid = view.bids[me];

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.scores}>
          <TeamScore label={t('us')} color={colors.us} score={view.scores[myTeam]} bags={view.bags[myTeam]} showBags={view.bagPenalty} target={view.targetScore} />
          <TeamScore label={t('them')} color={colors.them} score={view.scores[1 - myTeam]} bags={view.bags[1 - myTeam]} showBags={view.bagPenalty} target={view.targetScore} />
        </View>
        <View style={styles.contract}>
          <Text style={styles.contractText}>♠ · {view.targetScore}</Text>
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
              isTurn={view.turn === seat && (view.phase === 'bidding' || view.phase === 'exchange' || view.phase === 'playing')}
              isDealer={view.dealer === seat}
              lastBid={bubble(seat)}
              shownCards={null}
              isDeclarer={false}
            />
          );
        })}
        <View style={styles.center} pointerEvents="none">
          {view.phase === 'bidding' || view.phase === 'exchange' ? (
            <Animated.View entering={ZoomIn} style={styles.biddingBox}>
              <Text style={styles.biddingTitle}>{view.phase === 'exchange' ? t('spBlindNil') : t('bidding')}</Text>
              <Text style={styles.biddingHigh}>
                <Text style={{ color: colors.us }}>{teamBid(view.bids, myTeam)}</Text>
                <Text style={styles.biddingNeed}> · </Text>
                <Text style={{ color: colors.them }}>{teamBid(view.bids, 1 - myTeam)}</Text>
              </Text>
              <Text style={styles.trumpNote}>{view.handHidden && view.turn === me ? t('spBlindPrompt') : t('spSpadesTrump')}</Text>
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

      {myBid !== null && view.phase === 'playing' ? (
        <View style={styles.myBid}>
          <Text style={[styles.myBidText, myBid > 0 && teamTricks(view, myTeam) >= teamBid(view.bids, myTeam) && { color: colors.us }, myBid === 0 && view.seatTricks[me] > 0 && { color: colors.danger }]}>
            {myBid === 0 ? `${bidLabel(0, view.blind[me])} · ${t('tricks')} ${view.seatTricks[me]}` : `${t('spTeamBid')} ${teamBid(view.bids, myTeam)} · ${t('tricks')} ${teamTricks(view, myTeam)}`}
          </Text>
          <Text style={styles.brokenNote}>{view.spadesBroken ? `♠ ${t('spBroken')}` : t('spNotBroken')}</Text>
        </View>
      ) : null}
      <Actions view={view} myTurn={myTurn} onAction={onAction} seats={seats} picked={picked} />
      <Hand view={view} myTurn={myTurn} onAction={onAction} picked={picked} onPick={myExchange ? togglePick : null} />
      <Summary view={view} me={me} onAction={onAction} onLeave={onLeave} seats={seats} />
    </Backdrop>
  );
}

/** Tricks taken toward the team contract (a Nil bidder's tricks don't count). */
function teamTricks(view: SpadesView, tm: number): number {
  return [tm, tm + 2].reduce((a, s) => a + (view.bids[s] === 0 ? 0 : view.seatTricks[s]), 0);
}

function TeamScore({ label, color, score, bags, showBags, target }: { label: string; color: string; score: number; bags: number; showBags: boolean; target: number }) {
  return (
    <View style={[styles.teamChip, { borderColor: color }]} accessibilityLabel={`${label} ${score}`}>
      <View style={[styles.chipDot, { backgroundColor: color }]} />
      <Text style={[styles.chipLabel, { color }]}>{label}</Text>
      <Text style={[styles.chipValue, { color: score >= target - 50 ? colors.gold : colors.text }]}>{score}</Text>
      {showBags ? (
        <Text style={[styles.bagsText, bags >= 7 && { color: colors.danger }]} accessibilityLabel={`${t('spBags')} ${bags}`}>
          🎒{bags}
        </Text>
      ) : null}
    </View>
  );
}

function Actions({
  view,
  myTurn,
  onAction,
  seats,
  picked,
}: {
  view: SpadesView;
  myTurn: boolean;
  onAction: (a: SpadesAction) => void;
  seats: SeatInfo[];
  picked: Card[];
}) {
  if (view.phase === 'roundOver' || view.phase === 'gameOver') return <View style={styles.actions} />;
  if (view.phase === 'exchange') {
    const ex = view.exchange!;
    if (view.turn !== view.seat) {
      return (
        <View style={styles.actions}>
          <Text style={styles.waitText}>{tf('spExchangeWait', { name: seats[view.turn]?.name ?? '' })}</Text>
        </View>
      );
    }
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <Text style={styles.turnText}>{t(ex.stage === 'give' ? 'spGiveTitle' : 'spReturnTitle')}</Text>
        <GameButton
          label={picked.length === EXCHANGE_COUNT ? t('spExchangeBtn') : tf('spExchangePicked', { n: picked.length })}
          onPress={() => onAction({ type: 'exchange', cards: picked })}
          disabled={picked.length !== EXCHANGE_COUNT}
          size="md"
          style={{ marginTop: 6 }}
        />
      </Animated.View>
    );
  }
  if (!myTurn || view.phase === 'playing') {
    return (
      <View style={styles.actions}>
        <Text style={myTurn ? styles.turnText : styles.waitText}>{myTurn ? t('yourTurn') : `${seats[view.turn]?.name ?? ''} …`}</Text>
      </View>
    );
  }
  const tap = (a: SpadesAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onAction(a);
  };
  if (view.handHidden) {
    return (
      <Animated.View entering={FadeIn} style={styles.actions}>
        <View style={styles.blindRow}>
          {view.legal.some((a) => a.type === 'blindNil') ? <GameButton label={t('spBlindBtn')} onPress={() => tap({ type: 'blindNil' })} size="md" variant="danger" /> : null}
          <GameButton label={t('spLookBtn')} onPress={() => tap({ type: 'look' })} size="md" />
        </View>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn} style={styles.actions}>
      <Text style={styles.turnText}>{t('spYourBid')}</Text>
      <View style={styles.bidGrid}>
        {view.legal.map((a) => {
          if (a.type !== 'bid') return null;
          return (
            <Pressable
              key={a.bid}
              onPress={() => tap(a)}
              style={({ pressed }) => [styles.bidBtn, a.bid === 0 && styles.nilBtn, a.bid >= 7 && styles.bidBtnHigh, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={a.bid === 0 ? t('spNil') : `${a.bid}`}
            >
              <Text style={styles.bidNum}>{a.bid === 0 ? '0' : a.bid}</Text>
              <Text style={styles.bidPts}>{a.bid === 0 ? t('spNil') : `${a.bid * 10}`}</Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

function sortHand(hand: Card[]): Card[] {
  const order: Suit[] = ['S', 'H', 'C', 'D'];
  return hand
    .slice()
    .sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || RANKS.indexOf(rankOf(b)) - RANKS.indexOf(rankOf(a)));
}

function Hand({
  view,
  myTurn,
  onAction,
  picked,
  onPick,
}: {
  view: SpadesView;
  myTurn: boolean;
  onAction: (a: SpadesAction) => void;
  picked: Card[];
  onPick: ((c: Card) => void) | null;
}) {
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState<Card | null>(null);
  const playable = useMemo(() => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))), [view.legal]);
  const hand = useMemo(() => sortHand(view.hand), [view.hand]);
  const selected = sel && view.phase === 'playing' && view.hand.includes(sel) ? sel : null;
  const n = Math.max(hand.length, view.handHidden ? view.handCounts[view.seat] : 1, 1);
  const step = 0.5;
  const cardW = Math.min(72, (width - 20) / (n * step + (1 - step)));
  // Cards the Blind Nil exchange brought in, marked until the first trick is complete.
  const ex = view.exchange;
  const gotCards = ex && view.tricksWon[0] + view.tricksWon[1] === 0 ? (view.seat === ex.bidder ? ex.returned : ex.given) ?? [] : [];
  if (view.handHidden) {
    return (
      <View style={styles.handWrap}>
        <View style={styles.hand}>
          {Array.from({ length: view.handCounts[view.seat] }, (_, i) => (
            <PlayingCard key={i} width={cardW} dealDelay={i * 45} style={{ marginLeft: i ? -cardW * (1 - step) : 0 }} accessibilityLabel={t('spBlindNil')} />
          ))}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.handWrap}>
      {selected ? <Text style={styles.hint}>{t('tapAgain')}</Text> : null}
      {!selected && gotCards.some((c) => view.hand.includes(c)) ? <Text style={styles.hint}>{t('spExchangeGot')}</Text> : null}
      <View style={styles.hand}>
        {hand.map((c, i) => {
          const canPlay = myTurn && playable.has(c);
          return (
            <View key={c} style={{ marginLeft: i ? -cardW * (1 - step) : 0 }}>
            <PlayingCard
              card={c}
              dealDelay={i * 45}
              width={cardW}
              selected={onPick ? picked.includes(c) : selected === c}
              disabled={myTurn && view.phase === 'playing' && !canPlay}
              onPress={
                onPick
                  ? () => {
                      Haptics.selectionAsync().catch(() => {});
                      onPick(c);
                    }
                  : view.phase === 'playing'
                  ? () => {
                      if (!canPlay) return;
                      if (selected === c) {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        onAction({ type: 'play', card: c });
                        setSel(null);
                      } else {
                        Haptics.selectionAsync().catch(() => {});
                        setSel(c);
                      }
                    }
                  : undefined
              }
            />
              {gotCards.includes(c) ? (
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

function Summary({
  view,
  me,
  onAction,
  onLeave,
  seats,
}: {
  view: SpadesView;
  me: number;
  onAction: (a: SpadesAction) => void;
  onLeave: () => void;
  seats: SeatInfo[];
}) {
  const r = view.lastRound;
  if (!r) return null;
  const visible = view.phase === 'roundOver' || view.phase === 'gameOver';
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const myTeam = team(me);
  const order = [me, partner(me), (me + 1) % 4, (me + 3) % 4];
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        {view.phase === 'gameOver' && view.winnerTeam === myTeam ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>
            {view.phase === 'gameOver' && view.winnerTeam !== null
              ? `${view.winnerTeam === myTeam ? t('us') : t('them')} ${t('winner')}`
              : `${t('round')} ${r.round + 1}`}
          </Text>
          <View style={styles.sheetRow}>
            <Text style={[styles.cell, styles.nameCell, styles.label]}>{t('fhPlayer')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('spBid')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('tricks')}</Text>
          </View>
          {order.map((seat) => (
            <View key={seat} style={styles.sheetRow}>
              <Text style={[styles.cell, styles.nameCell, { color: team(seat) === myTeam ? colors.us : colors.them }]} numberOfLines={1}>
                {seats[seat]?.name ?? ''}
              </Text>
              <Text style={styles.cell}>{bidLabel(r.bids[seat], r.teams[team(seat)].nils.some((x) => x.seat === seat && x.blind))}</Text>
              <Text style={styles.cell}>{r.tricks[seat]}</Text>
            </View>
          ))}
          <View style={styles.teamsRow}>
            <TeamLines label={t('us')} color={colors.us} res={r.teams[myTeam]} seats={seats} />
            <TeamLines label={t('them')} color={colors.them} res={r.teams[1 - myTeam]} seats={seats} />
          </View>
          <Text style={styles.ruleNote}>{t('spWinRule')}</Text>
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

function TeamLines({ label, color, res, seats }: { label: string; color: string; res: TeamRoundResult; seats: SeatInfo[] }) {
  const line = (k: string, v: number, c?: string) => (
    <View style={styles.lineRow} key={k}>
      <Text style={styles.lineLabel} numberOfLines={1}>
        {k}
      </Text>
      <Text style={[styles.lineValue, c ? { color: c } : null]}>{signed(v)}</Text>
    </View>
  );
  return (
    <View style={styles.teamCol}>
      <Text style={[styles.teamHead, { color }]}>{label}</Text>
      {res.contract > 0
        ? line(`${t('spContract')} ${res.contractTricks}/${res.contract} · ${res.made ? t('spMade') : t('spSet')}`, res.contractPoints, res.made ? colors.us : colors.danger)
        : null}
      {res.nils.map((n) => line(`${seats[n.seat]?.name ?? ''}: ${t(n.blind ? (n.made ? 'spBlindNilMade' : 'spBlindNilFailed') : n.made ? 'spNilMade' : 'spNilFailed')}`, n.points, n.made ? colors.us : colors.danger))}
      {res.bags ? line(`${t('spBags')} ${res.bags}`, res.bags) : null}
      {res.bagPenalty ? line(t('spBagPenalty'), res.bagPenalty, colors.danger) : null}
      <View style={[styles.lineRow, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder, marginTop: 4, paddingTop: 6 }]}>
        <Text style={styles.lineLabel}>{t('spThisDeal')}</Text>
        <Text style={[styles.lineValue, { color: res.total >= 0 ? colors.us : colors.danger }]}>{signed(res.total)}</Text>
      </View>
      <View style={styles.lineRow}>
        <Text style={styles.lineLabel}>{t('total')}</Text>
        <Text style={[styles.lineValue, styles.big]}>{res.scoreAfter}</Text>
      </View>
    </View>
  );
}


const styles = StyleSheet.create({
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  scores: { flexDirection: 'row', gap: 6, flex: 1 },
  teamChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1, backgroundColor: colors.panel },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  chipLabel: { fontSize: 12, fontWeight: '800' },
  chipValue: { fontSize: 15, fontWeight: '900' },
  chipSep: { color: colors.textDim, fontSize: 13 },
  contract: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
  biddingBox: { alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.lg, paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: colors.panelBorder, maxWidth: 230 },
  biddingTitle: { color: colors.goldSoft, fontWeight: '700' },
  biddingHigh: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 2 },
  biddingNeed: { color: colors.textDim, fontSize: 16, fontWeight: '700' },
  trumpNote: { color: '#BFE0FF', fontSize: 12, fontWeight: '700', marginTop: 2, textAlign: 'center' },
  redeal: { color: colors.gold, fontSize: 12, fontWeight: '800', marginBottom: 6, textAlign: 'center' },
  myBid: { alignItems: 'center', marginTop: 2 },
  myBidText: { color: colors.goldSoft, fontSize: 13, fontWeight: '800' },
  actions: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  bidGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 6, maxWidth: 380, direction: 'ltr' },
  bidBtn: { width: 50, paddingVertical: 5, borderRadius: radius.md, backgroundColor: colors.gold, alignItems: 'center', ...shadow },
  bidBtnHigh: { backgroundColor: colors.goldSoft },
  bidNum: { color: colors.ink, fontSize: 18, fontWeight: '900', lineHeight: 22 },
  bidPts: { color: colors.ink, fontSize: 10, fontWeight: '700', opacity: 0.75 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  handWrap: { alignItems: 'center', paddingTop: 26, minHeight: 130 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  // Above the hand (a lifted card reaches this line), on a pill so it stays readable.
  hint: { position: 'absolute', top: -8, zIndex: 2, color: colors.goldSoft, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 1, overflow: 'hidden' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  banner: { fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  cell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 15 },
  nameCell: { flex: 2, fontWeight: '700' },
  head: { fontWeight: '800', color: colors.textDim, fontSize: 13 },
  label: { color: colors.textDim },
  big: { fontSize: 18, fontWeight: '900', color: colors.goldSoft },
  bagsText: { color: colors.textDim, fontSize: 11, fontWeight: '700' },
  nilBtn: { backgroundColor: '#90CDF4' },
  blindRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' },
  newDot: { position: 'absolute', top: -8, left: 2, backgroundColor: colors.gold, borderRadius: 9, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', ...shadow },
  newDotText: { color: colors.ink, fontSize: 11, fontWeight: '900', lineHeight: 14 },
  brokenNote: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginTop: 2, textAlign: 'center' },
  teamHead: { fontSize: 15, fontWeight: '900', textAlign: 'center', marginTop: 8 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  lineLabel: { color: colors.textDim, fontSize: 13, flex: 1 },
  lineValue: { color: colors.text, fontSize: 13, fontWeight: '800' },
  teamsRow: { flexDirection: 'row', gap: 12 },
  teamCol: { flex: 1 },
  ruleNote: { color: colors.textDim, fontSize: 12, marginTop: 10, textAlign: 'center' },
});
