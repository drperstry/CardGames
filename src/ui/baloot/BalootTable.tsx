import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../Text';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUIT_SYMBOL, suitOf, isRed, type Card, type Suit } from '../../engine/cards';
import type { BalootAction, BalootView, BidRecord } from '../../games/baloot/engine';
import { team } from '../../games/baloot/rules';
import { t, tf, useLang, type StringKey } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { Backdrop, Confetti, GameButton } from '../kit';
import { PlayingCard } from '../PlayingCard';
import { BalootScoreSheet } from './BalootScoreSheet';
import { POS, ScoreChip, SeatBadge, TrickArea, useLingeringTrick, useTimer, FeltTable } from '../table/shared';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';


export interface BalootTableProps {
  view: BalootView;
  seats: SeatInfo[];
  onAction: (a: BalootAction) => void;
  onLeave: () => void;
}

export function BalootTable({ view, seats, onAction, onLeave }: BalootTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = view.seat;
  const rel = (seat: number) => POS[(seat - me + 4) % 4];
  const myTurn = view.turn === me && view.legal.length > 0;
  const myTeam = team(me);

  // Haptic nudge when it becomes my turn.
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) Haptics.selectionAsync().catch(() => {});
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const displayedTrick = useLingeringTrick(view);
  const toast = useToasts(view, seats);
  const [sheetOpen, setSheetOpen] = useState(false);
  const summaryShown = (view.phase === 'roundOver' || view.phase === 'gameOver') && !!view.lastRound;

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <ScoreBar view={view} myTeam={myTeam} onLeave={onLeave} onSheet={() => setSheetOpen(true)} />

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
              lastBid={lastBidOf(view.bids, seat, view.phase)}
              shownCards={view.declarations.find((d) => d.seat === seat)?.cards ?? null}
              isDeclarer={view.contract?.declarer === seat}
            />
          );
        })}

        <View style={styles.center} pointerEvents="none">
          {view.phase === 'bidding' && view.buyerCard ? (
            <Animated.View entering={ZoomIn.springify()} style={styles.buyer}>
              <PlayingCard card={view.buyerCard} width={Math.min(84, width * 0.2)} />
              <Text style={styles.caption}>
                {t('buyerCard')} · {view.biddingRound === 2 ? t('secondRound') : t('firstRound')}
              </Text>
              {view.lastRedeal ? (
                <View style={styles.redealBox}>
                  <Text style={styles.redeal}>
                    {view.lastRedeal.kind === 'kawesh'
                      ? tf('kaweshBy', { name: seats[view.lastRedeal.seat]?.name ?? '' })
                      : t('allPassedRedeal')}
                  </Text>
                  {view.lastRedeal.kind === 'kawesh' ? (
                    <View style={styles.redealCards}>
                      {view.lastRedeal.cards.map((c) => (
                        <PlayingCard key={c} card={c} width={24} />
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </Animated.View>
          ) : (
            <TrickArea plays={displayedTrick} rel={rel} cardWidth={Math.min(68, width * 0.16)} winner={view.phase === 'playing' && view.trick.length === 0 ? (view.lastTrick?.winner ?? null) : null} />
          )}
        </View>

        <CatchButton view={view} seats={seats} onAction={onAction} />

        {toast ? (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toast}</Text>
          </Animated.View>
        ) : null}
      </FeltTable>

      <ActionPanel view={view} myTurn={myTurn} onAction={onAction} seats={seats} />
      <MyHand view={view} myTurn={myTurn} onAction={onAction} />
      <RoundSummary view={view} myTeam={myTeam} onAction={onAction} onLeave={onLeave} seats={seats} sheetOpen={sheetOpen} setSheetOpen={setSheetOpen} />
      {/* While the summary is up the sheet opens inside its modal (iOS can't stack two sibling modals). */}
      {summaryShown ? null : (
        <BalootScoreSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} history={view.history} seats={seats} myTeam={myTeam} targetScore={view.targetScore} />
      )}
    </Backdrop>
  );
}

// ───────────────────────── Score bar ─────────────────────────

function ScoreBar({ view, myTeam, onLeave, onSheet }: { view: BalootView; myTeam: number; onLeave: () => void; onSheet: () => void }) {
  const c = view.contract;
  return (
    <View style={styles.scoreBar}>
      <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
        <Text style={styles.leaveText}>✕</Text>
      </Pressable>
      <Pressable style={styles.scores} onPress={onSheet} accessibilityRole="button" accessibilityLabel={t('scoreSheet')}>
        <ScoreChip label={t('us')} value={view.scores[myTeam]} color={colors.us} tricks={view.phase === 'playing' ? view.tricksWon[myTeam] : null} />
        <ScoreChip label={t('them')} value={view.scores[1 - myTeam]} color={colors.them} tricks={view.phase === 'playing' ? view.tricksWon[1 - myTeam] : null} />
      </Pressable>
      <View style={styles.contract}>
        {c ? (
          <Text style={styles.contractText}>
            {c.mode === 'sun' ? t('sun') : `${t('hokum')} `}
            {c.trump ? <Text style={{ color: isRed(c.trump) ? '#FF8A8A' : colors.text }}>{SUIT_SYMBOL[c.trump]}</Text> : null}
            {c.gahwa ? ` · ${t('gahwa')}` : c.multiplier > 1 ? ` ×${c.multiplier}` : ''}
            {c.locked ? ' 🔒' : ''}
          </Text>
        ) : (
          <Text style={styles.contractDim}>
            {t('round')} {view.round + 1}
          </Text>
        )}
      </View>
    </View>
  );
}

// ───────────────────────── Seats ─────────────────────────

function lastBidOf(bids: BidRecord[], seat: number, phase: BalootView['phase']): string | null {
  if (phase !== 'bidding') return null;
  const b = [...bids].reverse().find((x) => x.seat === seat);
  if (!b) return null;
  return b.call === 'hokum' && b.round === 2 ? `${t('hokum')} ${SUIT_SYMBOL[b.suit!]}` : t(b.call as StringKey);
}

// ───────────────────────── Trick ─────────────────────────

// ───────────────────────── Actions ─────────────────────────

function actionLabel(a: BalootAction, myProjects: BalootView['myProjects']): string {
  switch (a.type) {
    case 'bid':
      if (a.call === 'hokum') return `${t('hokum')} ${SUIT_SYMBOL[a.suit as Suit]}`;
      return t(a.call as StringKey);
    case 'double':
      if (a.call === 'double') return a.locked ? t('doubleLocked') : t('double');
      if (a.call === 'four') return a.locked ? t('fourLocked') : t('four');
      return t(a.call as StringKey);
    case 'declare':
      return `${t('declare')}: ${myProjects.map((p) => t(p.kind as StringKey)).join(' + ')}`;
    default:
      return '';
  }
}

function ActionPanel({ view, myTurn, onAction, seats }: { view: BalootView; myTurn: boolean; onAction: (a: BalootAction) => void; seats: SeatInfo[] }) {
  const buttons = view.legal.filter((a) => a.type === 'bid' || a.type === 'double' || a.type === 'declare');
  if (view.phase === 'roundOver' || view.phase === 'gameOver') return <View style={styles.actionPanel} />;
  if (!myTurn || buttons.length === 0) {
    const who = seats[view.turn]?.name;
    const canSawa = myTurn && view.legal.some((a) => a.type === 'sawa');
    const myBid = lastBidOf(view.bids, view.seat, view.phase);
    return (
      <View style={styles.actionPanel}>
        {myTurn ? (
          <View style={styles.actionRow}>
            <Text style={styles.turnText}>{t('yourTurn')}</Text>
            {canSawa ? <SawaButton view={view} onAction={onAction} /> : null}
          </View>
        ) : who ? (
          <View style={styles.actionRow}>
            {myBid ? (
              <View style={styles.myBid}>
                <Text style={styles.myBidText}>
                  {t('myBid')}: {myBid}
                </Text>
              </View>
            ) : null}
            <Text style={styles.waitText}>{who} …</Text>
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <Animated.View entering={FadeIn} style={styles.actionPanel}>
      <View style={styles.actionRow}>
        {buttons.map((a, i) => {
          const isPass = (a.type === 'bid' || a.type === 'double') && a.call === 'pass';
          return (
            <GameButton
              key={i}
              label={actionLabel(a, view.myProjects)}
              variant={isPass ? 'ghost' : a.type === 'double' ? 'danger' : 'gold'}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onAction(a);
              }}
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

/** Sawa: show your hand and claim every remaining trick (confirm first — a wrong claim loses the round). */
function SawaButton({ view, onAction }: { view: BalootView; onAction: (a: BalootAction) => void }) {
  const [open, setOpen] = useState(false);
  const hand = sortHand(view.hand, view.contract?.trump ?? null);
  return (
    <>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setOpen(true);
        }}
        style={({ pressed }) => [styles.sawaBtn, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel={t('sawaTitle')}
      >
        <Text style={styles.sawaText}>✋ {t('sawa')}</Text>
      </Pressable>
      <AppModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('sawaTitle')}</Text>
            <View style={[styles.shownHand, { marginVertical: 10 }]}>
              {hand.map((c) => (
                <PlayingCard key={c} card={c} width={40} />
              ))}
            </View>
            <Text style={styles.waitText}>{t('sawaExplain')}</Text>
            <GameButton
              label={t('sawaConfirm')}
              variant="gold"
              size="lg"
              style={{ marginTop: 16 }}
              onPress={() => {
                setOpen(false);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                onAction({ type: 'sawa' });
              }}
            />
            <Pressable style={styles.cancelBtn} onPress={() => setOpen(false)} accessibilityRole="button">
              <Text style={styles.cancelText}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </AppModal>
    </>
  );
}

function SawaBanner({ sawa, seats, myTeam }: { sawa: NonNullable<NonNullable<BalootView['lastRound']>['sawa']>; seats: SeatInfo[]; myTeam: number }) {
  const name = seats[sawa.seat]?.name || `#${sawa.seat + 1}`;
  const winnerTeam = sawa.valid ? team(sawa.seat) : 1 - team(sawa.seat);
  return (
    <View style={{ alignItems: 'center', marginBottom: 8 }}>
      <Text style={[styles.banner, { color: sawa.valid ? colors.gold : colors.danger }]}>
        {sawa.valid ? '✋' : '✗'} {name}: {sawa.valid ? t('sawaGood') : t('sawaWrong')}
      </Text>
      <View style={styles.shownHand} accessibilityLabel={t('sawaShownHand')}>
        {sortHand(sawa.hand, null).map((c) => (
          <PlayingCard key={c} card={c} width={30} />
        ))}
      </View>
      {!sawa.valid ? (
        <Text style={styles.waitText}>
          {t('roundGoesTo')} {winnerTeam === myTeam ? t('us') : t('them')}
        </Text>
      ) : null}
    </View>
  );
}

function MyHand({ view, myTurn, onAction }: { view: BalootView; myTurn: boolean; onAction: (a: BalootAction) => void }) {
  const { width } = useWindowDimensions();
  const [picked, setSelected] = useState<Card | null>(null);
  const playable = useMemo(
    () => new Set(view.legal.flatMap((a) => (a.type === 'play' ? [a.card] : []))),
    [view.legal],
  );
  // A selection only stays valid while the card is still in hand during play.
  const selected = picked && view.phase === 'playing' && view.hand.includes(picked) ? picked : null;

  const hand = useMemo(() => sortHand(view.hand, view.contract?.trump ?? null), [view.hand, view.contract?.trump]);
  const n = Math.max(hand.length, 1);
  const cardW = Math.min(78, (width - 24) / (n * 0.62 + 0.38));
  const overlap = -cardW * 0.38;

  return (
    <View style={styles.handWrap}>
      {selected ? (
        <Text style={[styles.hint, !view.rulePlays.includes(selected) && styles.hintWarn]}>
          {view.rulePlays.includes(selected) ? t('tapAgain') : t('breaksRules')}
        </Text>
      ) : null}
      <View style={styles.hand}>
        {hand.map((c, i) => {
          const canPlay = myTurn && playable.has(c);
          const breaksRules = canPlay && view.cheatingAllowed && !view.rulePlays.includes(c);
          return (
            <PlayingCard
              key={c}
              card={c}
              dealDelay={i * 45}
              width={cardW}
              selected={selected === c}
              disabled={myTurn && view.phase === 'playing' && !canPlay}
              warn={breaksRules}
              style={{ marginLeft: i ? overlap : 0 }}
              onPress={
                view.phase === 'playing'
                  ? () => {
                      if (!canPlay) return;
                      if (selected === c) {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        onAction({ type: 'play', card: c });
                        setSelected(null);
                      } else {
                        Haptics.selectionAsync().catch(() => {});
                        setSelected(c);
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

/** Group by suit (alternating colours), trumps first, strongest first within a suit. */
function sortHand(hand: Card[], trump: Suit | null): Card[] {
  const suitOrder: Suit[] = ['S', 'H', 'C', 'D'];
  const order = trump ? [trump, ...suitOrder.filter((s) => s !== trump)] : suitOrder;
  const rankOrder = (c: Card) => {
    const r = c[0];
    const ord = suitOf(c) === trump ? 'J9ATKQ87' : 'ATKQJ987';
    return ord.indexOf(r);
  };
  return hand.slice().sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || rankOrder(a) - rankOrder(b));
}

// ───────────────────────── Toasts ─────────────────────────

function useToasts(view: BalootView, seats: SeatInfo[]) {
  const [msg, setMsg] = useState<string | null>(null);
  const prevBaloot = useRef<number | null>(null);
  const prevProjectTeam = useRef<number | null>(null);
  const prevEkka = useRef<number | null>(null);
  const timer = useTimer();
  useEffect(() => {
    let m: string | null = null;
    if (view.ekka !== null && prevEkka.current === null) m = `${seats[view.ekka]?.name ?? ''}: ${t('ekka')}!`;
    prevEkka.current = view.ekka;
    if (view.balootAnnounced !== null && prevBaloot.current === null) m = `${seats[view.balootAnnounced]?.name ?? ''}: ${t('baloot')}!`;
    if (view.projectTeam !== null && prevProjectTeam.current === null) {
      const decl = view.declarations.filter((d) => team(d.seat) === view.projectTeam);
      const kinds = decl.flatMap((d) => d.kinds.map((k) => t(k as StringKey)));
      if (kinds.length) m = `${team(view.seat) === view.projectTeam ? t('us') : t('them')}: ${kinds.join(' + ')}`;
    }
    prevBaloot.current = view.balootAnnounced;
    prevProjectTeam.current = view.projectTeam;
    if (m) {
      setMsg(m);
      timer.set(() => setMsg(null), 1800);
    }
  }, [view.balootAnnounced, view.projectTeam, view.declarations, view.seat, view.ekka, seats, timer]);
  return msg;
}

// ───────────────────────── Round summary ─────────────────────────

function RoundSummary({
  view,
  myTeam,
  onAction,
  onLeave,
  seats,
  sheetOpen,
  setSheetOpen,
}: {
  view: BalootView;
  myTeam: number;
  onAction: (a: BalootAction) => void;
  onLeave: () => void;
  seats: SeatInfo[];
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
}) {
  const r = view.lastRound;
  const visible = (view.phase === 'roundOver' || view.phase === 'gameOver') && !!r;
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  if (!r) return null;
  const rows: [string, number, number][] = [
    [t('cards'), r.cardGame[myTeam], r.cardGame[1 - myTeam]],
    [t('projects'), r.projects[myTeam], r.projects[1 - myTeam]],
    [t('baloot'), r.baloot[myTeam], r.baloot[1 - myTeam]],
    [t('total'), r.awarded[myTeam], r.awarded[1 - myTeam]],
  ];
  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.modalBackdrop}>
          {view.phase === 'gameOver' && view.winnerTeam === myTeam ? <Confetti /> : null}
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>
            {view.phase === 'gameOver' && view.winnerTeam !== null
              ? `${view.winnerTeam === myTeam ? t('us') : t('them')} ${t('winner')}`
              : `${t('roundSummary')} · ${r.contract.mode === 'sun' ? t('sun') : `${t('hokum')} ${SUIT_SYMBOL[r.contract.trump!]}`}`}
          </Text>
          {r.cheat ? (
            <CheatBanner cheat={r.cheat} seats={seats} myTeam={myTeam} />
          ) : r.sawa ? (
            <SawaBanner sawa={r.sawa} seats={seats} myTeam={myTeam} />
          ) : null}
          {r.cheat || (r.sawa && !r.sawa.valid) ? null : r.kaboot ? (
            <Text style={styles.banner}>{t('kaboot')}</Text>
          ) : r.declarerFailed ? (
            <Text style={[styles.banner, { color: colors.danger }]}>{t('khasara')}</Text>
          ) : null}
          <ScrollView style={{ maxHeight: 320, flexShrink: 1 }}>
            <View style={styles.sheetRow}>
              <Text style={[styles.sheetCell, styles.sheetHead]} />
              <Text style={[styles.sheetCell, styles.sheetHead, { color: colors.us }]}>{t('us')}</Text>
              <Text style={[styles.sheetCell, styles.sheetHead, { color: colors.them }]}>{t('them')}</Text>
            </View>
            {rows.map(([label, a, b]) => (
              <View key={label} style={styles.sheetRow}>
                <Text style={[styles.sheetCell, styles.sheetLabel]}>{label}</Text>
                <Text style={styles.sheetCell}>{a}</Text>
                <Text style={styles.sheetCell}>{b}</Text>
              </View>
            ))}
            <View style={[styles.sheetRow, styles.sheetTotal]}>
              <Text style={[styles.sheetCell, styles.sheetLabel]}>{t('scoreSheet')}</Text>
              <Text style={[styles.sheetCell, styles.sheetBig]}>{view.scores[myTeam]}</Text>
              <Text style={[styles.sheetCell, styles.sheetBig]}>{view.scores[1 - myTeam]}</Text>
            </View>
          </ScrollView>
          <Pressable onPress={() => setSheetOpen(true)} style={styles.sheetLink} accessibilityRole="button">
            <Text style={styles.sheetLinkText}>📋 {t('scoreSheet')}</Text>
          </Pressable>
          {view.phase === 'roundOver' ? <CatchButton view={view} seats={seats} onAction={onAction} inline /> : null}
          {view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 16 }} />
          ) : canDeal ? (
            <GameButton label={view.matchWillEnd ? t('showResult') : t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 16 }} />
          ) : (
            <Text style={styles.waitText}>
              {t('dealer')}: {seats[view.turn]?.name ?? ''} …
            </Text>
          )}
        </View>
      </View>
      <BalootScoreSheet visible={visible && sheetOpen} onClose={() => setSheetOpen(false)} history={view.history} seats={seats} myTeam={myTeam} targetScore={view.targetScore} />
    </AppModal>
  );
}

// ───────────────────────── Catching cheats ─────────────────────────

type Accuse = Extract<BalootAction, { type: 'accuse' }>;
const CHEAT_LABEL: Record<Accuse['kind'], StringKey> = {
  revoke: 'cheatRevoke',
  noTrump: 'cheatNoTrump',
  noOvertrump: 'cheatNoOvertrump',
  lockedLead: 'cheatLockedLead',
};

/**
 * Three-step accusation, like pointing at the table in real life:
 * who cheated → which of their cards → what rule they broke.
 */
function CatchButton({ view, seats, onAction, inline }: { view: BalootView; seats: SeatInfo[]; onAction: (a: BalootAction) => void; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [play, setPlay] = useState<{ trick: number; card: Card } | null>(null);
  const options = view.legal.filter((a): a is Accuse => a.type === 'accuse');
  if (!options.length) return null;

  const close = () => {
    setOpen(false);
    setTarget(null);
    setPlay(null);
  };
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  const targets = [...new Set(options.map((o) => o.target))];
  const plays = target === null ? [] : uniqBy(options.filter((o) => o.target === target), (o) => `${o.trick}:${o.card}`);
  const kinds = play === null ? [] : options.filter((o) => o.target === target && o.trick === play.trick && o.card === play.card);

  let title = t('whoCheated');
  let body: React.ReactNode;
  if (target === null) {
    body = targets.map((s) => (
      <Pressable key={s} style={({ pressed }) => [styles.accuseBtn, pressed && { opacity: 0.8 }]} onPress={() => setTarget(s)} accessibilityRole="button">
        <Text style={styles.accuseText}>{name(s)}</Text>
      </Pressable>
    ));
  } else if (play === null) {
    title = `${name(target)} · ${t('whichCard')}`;
    body = (
      <View style={styles.playGrid}>
        {plays.map((o) => (
          <Pressable key={`${o.trick}:${o.card}`} onPress={() => setPlay({ trick: o.trick, card: o.card })} style={styles.playOption} accessibilityRole="button" accessibilityLabel={`${t('trick')} ${o.trick + 1}`}>
            <PlayingCard card={o.card} width={46} />
            <Text style={styles.playOptionText}>
              {t('trick')} {o.trick + 1}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  } else {
    title = t('whatCheat');
    body = (
      <>
        <View style={{ alignItems: 'center', marginVertical: 6 }}>
          <PlayingCard card={play.card} width={50} />
          <Text style={styles.playOptionText}>
            {name(target)} · {t('trick')} {play.trick + 1}
          </Text>
        </View>
        {kinds.map((o) => (
          <Pressable
            key={o.kind}
            style={({ pressed }) => [styles.accuseBtn, pressed && { opacity: 0.8 }]}
            onPress={() => {
              close();
              onAction(o);
            }}
            accessibilityRole="button"
          >
            <Text style={styles.accuseText}>{t(CHEAT_LABEL[o.kind])}</Text>
          </Pressable>
        ))}
      </>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setOpen(true);
        }}
        style={({ pressed }) => [inline ? styles.catchInline : styles.catchFloating, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel={t('catchCheat')}
      >
        <Text style={styles.catchText}>🚨 {t('catchCheat')}</Text>
      </Pressable>
      <AppModal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Text style={styles.waitText}>{t('catchWarning')}</Text>
            {body}
            <View style={styles.wizardNav}>
              {target !== null ? (
                <Pressable
                  style={styles.cancelBtn}
                  onPress={() => (play ? setPlay(null) : setTarget(null))}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancelText}>‹ {t('back')}</Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.cancelBtn} onPress={close} accessibilityRole="button">
                <Text style={styles.cancelText}>{t('cancel')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </AppModal>
    </>
  );
}

function uniqBy<T>(xs: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function CheatBanner({ cheat, seats, myTeam }: { cheat: NonNullable<NonNullable<BalootView['lastRound']>['cheat']>; seats: SeatInfo[]; myTeam: number }) {
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  const winnerTeam = cheat.caught ? team(cheat.accuser) : team(cheat.accused);
  return (
    <View style={{ alignItems: 'center', marginBottom: 8 }}>
      <Text style={[styles.banner, { color: cheat.caught ? colors.gold : colors.danger }]}>
        {cheat.caught
          ? `🚨 ${name(cheat.accused)} ${t('caughtBy')} ${name(cheat.accuser)}`
          : `${t('falseAccusation')} ${name(cheat.accuser)}`}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <PlayingCard card={cheat.claim.card} width={30} />
        <Text style={styles.waitText}>
          {t(CHEAT_LABEL[cheat.claim.kind])} · {t('trick')} {cheat.claim.trick + 1}
        </Text>
      </View>
      <Text style={styles.waitText}>
        {t('roundGoesTo')} {winnerTeam === myTeam ? t('us') : t('them')}
      </Text>
    </View>
  );
}

// ───────────────────────── Styles ─────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  scores: { flexDirection: 'row', gap: 8, flex: 1 },
  chip: { flexDirection: 'row', alignItems: 'baseline', gap: 6, borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.panel },
  chipLabel: { fontWeight: '700', fontSize: 13 },
  chipValue: { color: colors.text, fontWeight: '800', fontSize: 18 },
  chipTricks: { color: colors.textDim, fontSize: 12 },
  contract: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  contractText: { color: colors.gold, fontWeight: '800', fontSize: 15 },
  contractDim: { color: colors.textDim, fontSize: 13 },
  table: { flex: 1, margin: 10, borderRadius: 140, backgroundColor: colors.feltLight, borderWidth: 6, borderColor: '#3B2A17', alignItems: 'center', justifyContent: 'center', ...shadow },
  center: { alignItems: 'center', justifyContent: 'center' },
  buyer: { alignItems: 'center', gap: 8 },
  caption: { color: colors.goldSoft, fontSize: 13, fontWeight: '600' },
  redealBox: { alignItems: 'center', marginTop: 6, maxWidth: 190, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, gap: 6 },
  redeal: { color: colors.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  redealCards: { flexDirection: 'row', gap: 2, direction: 'ltr' },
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
  toast: { position: 'absolute', bottom: 16, backgroundColor: colors.gold, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, ...shadow },
  toastText: { color: colors.ink, fontWeight: '800' },
  actionPanel: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  actionBtn: { backgroundColor: colors.gold, paddingHorizontal: 18, paddingVertical: 11, borderRadius: radius.pill, minWidth: 76, alignItems: 'center', ...shadow },
  actionText: { color: colors.ink, fontWeight: '800', fontSize: 15 },
  passBtn: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  passText: { color: colors.text },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 15 },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 8 },
  handWrap: { alignItems: 'center', paddingTop: 30, minHeight: 142 },
  // Cards always fan left-to-right (corner indices on the left), even in Arabic.
  hand: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  // Above the hand (a lifted card reaches this line), on a pill so it stays readable.
  hint: { position: 'absolute', top: -8, zIndex: 2, color: colors.goldSoft, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 1, overflow: 'hidden', textAlign: 'center' },
  hintWarn: { color: '#fff', fontWeight: '800', top: -22, backgroundColor: 'rgba(239, 90, 76, 0.92)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 2, overflow: 'hidden' },
  catchFloating: { position: 'absolute', top: 10, right: 18, backgroundColor: 'rgba(224, 90, 79, 0.92)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, ...shadow },
  catchInline: { marginTop: 12, alignSelf: 'center', backgroundColor: 'rgba(224, 90, 79, 0.92)', paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill },
  catchText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  sawaBtn: { backgroundColor: colors.gold, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, ...shadow },
  sawaText: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  shownHand: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, direction: 'ltr' },
  accuseBtn: { marginTop: 10, backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center' },
  accuseText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  cancelBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center' },
  cancelText: { color: colors.textDim, fontSize: 15 },
  wizardNav: { flexDirection: 'row', justifyContent: 'space-around' },
  playGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12 },
  playOption: { alignItems: 'center', gap: 4 },
  playOptionText: { color: colors.textDim, fontSize: 12, marginTop: 4 },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  modalTitle: { color: colors.gold, fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  banner: { color: colors.goldSoft, fontSize: 16, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sheetLink: { alignSelf: 'center', marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder },
  sheetLinkText: { color: colors.goldSoft, fontSize: 14, fontWeight: '700' },
  myBid: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: 'rgba(242,193,78,0.18)', borderWidth: 1, borderColor: colors.gold },
  myBidText: { color: colors.goldSoft, fontSize: 13, fontWeight: '700' },
  sheetRow: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  sheetCell: { flex: 1, color: colors.text, textAlign: 'center', fontSize: 16 },
  sheetHead: { fontWeight: '800' },
  sheetLabel: { color: colors.textDim },
  sheetTotal: { borderBottomWidth: 0, marginTop: 6 },
  sheetBig: { fontSize: 22, fontWeight: '900', color: colors.goldSoft },
  primaryBtn: { marginTop: 16, backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
});
