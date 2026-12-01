import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RANKS, SUIT_SYMBOL, type Card, type Suit } from '../../engine/cards';
import type { HandAction, HandView } from '../../games/hand/engine';
import { formMeld, isJoker, isWild, layoffResult, meldValue, natural, swapResult, type HCard, type Meld, type MeldSpec, type WildCtx } from '../../games/hand/melds';
import { t, tf, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { AppModal } from '../AppModal';
import { Avatar, Backdrop, Confetti, GameButton } from '../kit';
import { cardName, PlayingCard } from '../PlayingCard';
import { FeltTable, TimerBar, num, signed, useTimer } from '../table/shared';
import { Text } from '../Text';
import { colors, glow, radius, SEAT_COLORS, shadow } from '../theme';

export interface HandTableProps {
  view: HandView;
  seats: SeatInfo[];
  onAction: (a: HandAction) => void;
  onLeave: () => void;
}

interface Plan {
  key: string;
  sel: HCard[];
  staged: MeldSpec[];
  take: boolean;
}
const emptyPlan = (key: string): Plan => ({ key, sel: [], staged: [], take: false });

const base = (c: HCard) => c.slice(0, 2) as Card;
export const hcardName = (c: HCard) => (isJoker(c) ? t('hdJoker') : cardName(base(c)));
const SUIT_ORDER: Suit[] = ['S', 'H', 'C', 'D'];

function sortCards(cards: HCard[], ctx: WildCtx, mode: 'suit' | 'rank'): HCard[] {
  const key = (c: HCard) => {
    if (isWild(c, ctx)) return [9, 99];
    const n = natural(c, ctx);
    const r = RANKS.indexOf(n.rank);
    const s = SUIT_ORDER.indexOf(n.suit);
    return mode === 'suit' ? [s, r] : [r, s];
  };
  return cards.slice().sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || a.localeCompare(b);
  });
}

export function HandTable({ view, seats, onAction, onLeave }: HandTableProps) {
  useLang();
  const insets = useSafeAreaInsets();
  const me = view.seat;
  const n = view.handCounts.length;
  const ctx: WildCtx = { wildSuit: view.wildSuit };
  const myTurn = view.turn === me && view.phase === 'playing';
  const opened = view.opened[me];
  const [sortMode, setSortMode] = useState<'suit' | 'rank'>('suit');
  const [sheet, setSheet] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useTimer();

  // Selection and half-built melds belong to one step of my turn (or to the wait between turns):
  // when the step changes they no longer apply, so they are keyed and dropped instead of reset in an effect.
  const planKey = myTurn ? `${view.dealNo}:${view.step}` : `${view.dealNo}:wait`;
  const [planRaw, setPlanRaw] = useState<Plan>(() => emptyPlan(planKey));
  const plan = planRaw.key === planKey ? planRaw : emptyPlan(planKey);
  const selected = plan.sel.filter((c) => view.hand.includes(c));
  const staged = plan.staged;
  const takeMode = plan.take;
  const setPlan = (patch: (p: Plan) => Partial<Plan>) =>
    setPlanRaw((prev) => {
      const cur = prev.key === planKey ? prev : emptyPlan(planKey);
      return { ...cur, ...patch(cur) };
    });
  const setSelected = (f: (s: HCard[]) => HCard[]) => setPlan((p) => ({ sel: f(p.sel) }));
  const setStaged = (f: (s: MeldSpec[]) => MeldSpec[]) => setPlan((p) => ({ staged: f(p.staged) }));
  const setTakeMode = (v: boolean) => setPlan(() => ({ take: v }));
  useEffect(() => {
    if (myTurn) Haptics.selectionAsync().catch(() => {});
  }, [myTurn]);

  const say = (msg: string) => {
    setFlash(msg);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    flashTimer.set(() => setFlash(null), 2200);
  };

  const stagedCards = new Set(staged.flatMap((m) => m.cards));
  const takeCard = takeMode ? view.discardTop : null;
  const takeUsed = takeCard !== null && stagedCards.has(takeCard);
  const handShown = sortCards(
    view.hand.filter((c) => !stagedCards.has(c)),
    ctx,
    sortMode,
  );
  const stagedValue = staged.reduce((a, m) => a + meldValue(formMeld(m.cards, ctx, m.wildHigh)!, view.aceLowOne), 0);
  const handAfterStage = view.hand.length + (takeCard ? 1 : 0) - stagedCards.size;
  const keep = view.firstTurn ? 2 : 1;
  const goingOut = handAfterStage === 1 && !view.firstTurn;
  const stageOk = staged.length > 0 && handAfterStage >= keep && (opened || stagedValue >= view.openNeeded || goingOut) && (!takeMode || takeUsed);
  const canMeldStep = myTurn && view.step === 'meld';

  const toggle = (c: HCard) => {
    Haptics.selectionAsync().catch(() => {});
    setSelected((sel) => (sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]));
  };

  const meldSelected = () => {
    const cards = takeCard && !takeUsed ? [takeCard, ...selected] : selected;
    const shape = formMeld(cards, ctx);
    if (!shape) return say(t('hdNotMeld'));
    const spec: MeldSpec = { cards };
    if (opened && !takeMode) {
      if (view.hand.length - cards.length < keep) return say(view.firstTurn ? t('hdFirstTurn') : t('hdKeepOne'));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      onAction({ type: 'meld', melds: [spec] });
    } else setStaged((s) => [...s, spec]);
    setSelected(() => []);
  };

  const layDown = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onAction(takeMode ? { type: 'take', melds: staged } : { type: 'meld', melds: staged });
    setStaged(() => []);
    setTakeMode(false);
  };

  const cancelStage = () => {
    setStaged(() => []);
    setTakeMode(false);
    setSelected(() => []);
  };

  const onMeldPress = (m: Meld) => {
    if (!canMeldStep || !opened || takeMode || staged.length) return;
    if (selected.length === 0) return say(t('hdLayoffHint'));
    if (swapResult(m, selected, ctx)) {
      onAction({ type: 'swap', meld: m.id, cards: selected });
      setSelected(() => []);
      return;
    }
    if (selected.length !== 1) return say(t('hdNotMeld'));
    const r = layoffResult(m, selected[0], ctx);
    if (!r) return say(t('hdNotMeld'));
    if (view.hand.length - 1 < keep) return say(view.firstTurn ? t('hdFirstTurn') : t('hdKeepOne'));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onAction({ type: 'layoff', card: selected[0], meld: m.id });
    setSelected(() => []);
  };

  const discardOne = () => {
    const c = selected[0];
    if (!view.legal.some((a) => a.type === 'discard' && a.card === c)) return say(t('hdFirstTurn'));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onAction({ type: 'discard', card: c });
    setSelected(() => []);
  };

  // Melds the single selected card would fit (highlighted on the table).
  const fits = new Set<number>();
  if (canMeldStep && opened && !takeMode && selected.length >= 1 && selected.length <= 2) {
    for (const m of view.melds) if (swapResult(m, selected, ctx) || (selected.length === 1 && layoffResult(m, selected[0], ctx))) fits.add(m.id);
  }

  let status: string;
  if (view.phase !== 'playing') status = '';
  else if (!myTurn) status = `${seats[view.turn]?.name ?? ''} …`;
  else if (view.step === 'start') status = t('hdStartHint');
  else if (takeMode && takeCard) status = tf('hdTakeHint', { card: hcardName(takeCard) });
  else if (view.step === 'draw') status = t('hdDrawHint');
  else if (staged.length) status = tf('hdStaged', { v: stagedValue, n: view.openNeeded });
  else if (!opened) status = `${t('hdMeldHint')} · ${tf('hdOpenNeed', { n: view.openNeeded })}`;
  else status = t('hdMeldHint');

  return (
    <Backdrop style={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={styles.scoreBar}>
        <Pressable onPress={onLeave} style={styles.leaveBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('leave')}>
          <Text style={styles.leaveText}>✕</Text>
        </Pressable>
        <View style={styles.myScore} accessibilityLabel={`${t('you')} ${view.scores[me]}`}>
          <Text style={styles.myScoreLabel}>{t('you')}</Text>
          <Text style={styles.myScoreValue}>{num(view.scores[me])}</Text>
          {opened ? <Text style={styles.openTick}>✓</Text> : null}
        </View>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setSheet(true)} style={styles.roundPill} accessibilityRole="button" accessibilityLabel={t('hrSheet')}>
          <Text style={styles.roundText}>📋 {tf('hdRoundOf', { r: Math.min(view.roundsPlayed + 1, Math.max(view.rounds, view.roundsPlayed + 1)), n: view.rounds })}</Text>
        </Pressable>
      </View>

      <View style={styles.opponents}>
        {Array.from({ length: n - 1 }, (_x, i) => n - 1 - i).map((off) => {
          const seat = (me + off) % n;
          return <Opponent key={seat} seat={seat} info={seats[seat]} view={view} />;
        })}
      </View>

      <FeltTable>
        <EventTicker view={view} seats={seats} />
        <ScrollView style={styles.meldScroll} contentContainerStyle={styles.melds}>
          {view.melds.length === 0 ? <Text style={styles.emptyTable}>{t('hdEmptyTable')}</Text> : null}
          {view.melds.map((m) => (
            <MeldView key={m.id} meld={m} ctx={ctx} highlight={fits.has(m.id)} onPress={() => onMeldPress(m)} />
          ))}
        </ScrollView>
      </FeltTable>

      <View style={styles.pileRow}>
        <View style={styles.piles}>
          <Pressable
            onPress={() => myTurn && view.step === 'draw' && !takeMode && onAction({ type: 'draw' })}
            disabled={!(myTurn && view.step === 'draw')}
            accessibilityRole="button"
            accessibilityLabel={`${t('hdStock')} ${view.stockCount}`}
            style={[styles.pile, myTurn && view.step === 'draw' && !takeMode && styles.pileActive]}
          >
            <PlayingCard width={40} />
            <Text style={styles.pileCount}>{view.stockCount}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (!(myTurn && view.step === 'draw' && view.discardTop)) return;
              setPlan((p) => ({ take: !p.take, staged: [], sel: [] }));
            }}
            disabled={!(myTurn && view.step === 'draw' && view.discardTop)}
            accessibilityRole="button"
            accessibilityLabel={`${t('hdDiscardPile')} (${view.discardCount})${view.discardTop ? `: ${hcardName(view.discardTop)}` : ''}`}
            style={[styles.pile, takeMode && styles.pileTake, myTurn && view.step === 'draw' && view.discardTop && !takeMode && styles.pileActive]}
          >
            {view.discardTop ? <HCardView card={view.discardTop} ctx={ctx} width={40} /> : <View style={styles.emptyPile} />}
            <Text style={styles.pileCount}>{view.discardCount}</Text>
          </Pressable>
        </View>
        <View style={styles.wildBox}>
          {view.indicator ? <HCardView card={view.indicator} ctx={{ wildSuit: null }} width={30} /> : null}
          <Text style={styles.wildText} numberOfLines={2}>
            {view.wildSuit ? tf('hdWildAces', { card: `A${SUIT_SYMBOL[view.wildSuit]}` }) : t('hdWildJokers')}
          </Text>
        </View>
      </View>

      <View style={styles.statusRow}>
        {flash ? (
          <Animated.Text entering={FadeIn} exiting={FadeOut} style={styles.flash}>
            {flash}
          </Animated.Text>
        ) : (
          <Text style={myTurn ? styles.turnText : styles.waitText} numberOfLines={2}>
            {status}
          </Text>
        )}
      </View>

      {staged.length || takeMode ? (
        <Animated.View entering={FadeInDown} style={styles.stage}>
          <ScrollView horizontal contentContainerStyle={styles.stageRow}>
            {takeCard && !takeUsed ? (
              <View style={[styles.stagedMeld, styles.mustUse]}>
                <HCardView card={takeCard} ctx={ctx} width={30} />
              </View>
            ) : null}
            {staged.map((m, i) => {
              const shape = formMeld(m.cards, ctx, m.wildHigh)!;
              return (
                <View key={i} style={styles.stagedMeld}>
                  {shape.cards.map((c, k) => (
                    <HCardView key={c} card={c} ctx={ctx} width={30} style={{ marginLeft: k ? -16 : 0 }} />
                  ))}
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.stageButtons}>
            <GameButton label={t('cancel')} variant="ghost" size="sm" onPress={cancelStage} style={{ flex: 1 }} />
            <GameButton label={takeMode ? t('hdTakeLay') : t('hdLayDown')} size="sm" disabled={!stageOk} onPress={layDown} style={{ flex: 2 }} />
          </View>
        </Animated.View>
      ) : null}

      <View style={styles.actionRow}>
        <GameButton label={t('hdSort')} icon={sortMode === 'suit' ? '♠♥' : '7·7'} variant="ghost" size="sm" onPress={() => setSortMode((m) => (m === 'suit' ? 'rank' : 'suit'))} style={{ flex: 1 }} />
        {(canMeldStep || (myTurn && takeMode)) && selected.length + (takeCard && !takeUsed ? 1 : 0) >= 3 ? (
          <GameButton label={t('hdMeld')} size="sm" onPress={meldSelected} style={{ flex: 1 }} />
        ) : null}
        {myTurn && (view.step === 'meld' || view.step === 'start') && selected.length === 1 && !staged.length && !takeMode ? (
          <GameButton label={t('hdDiscard')} variant="danger" size="sm" onPress={discardOne} style={{ flex: 1 }} />
        ) : null}
      </View>

      <HandFan cards={handShown} ctx={ctx} selected={selected} onToggle={toggle} />
      <Summary view={view} seats={seats} forced={sheet} onClose={() => setSheet(false)} onAction={onAction} onLeave={onLeave} />
    </Backdrop>
  );
}

// ───────────────────────── Pieces ─────────────────────────

/** A Hand card: jokers get their own face; wild cards wear a gold star. */
export function HCardView({
  card,
  ctx,
  width,
  selected,
  onPress,
  style,
  dealDelay,
}: {
  card: HCard;
  ctx: WildCtx;
  width: number;
  selected?: boolean;
  onPress?: () => void;
  style?: object;
  dealDelay?: number;
}) {
  const wild = isWild(card, ctx);
  const label = `${hcardName(card)}${wild ? ` · ${t('ruleWilds')}` : ''}`;
  const face = isJoker(card) ? (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} accessibilityState={{ selected }}>
      <View
        style={[
          styles.joker,
          { width, height: width * 1.42, borderRadius: width * 0.11, transform: [{ translateY: selected ? -width * 0.32 : 0 }] },
          selected && glow(colors.gold),
          selected && styles.jokerSelected,
        ]}
      >
        <Text style={{ fontSize: width * 0.44, lineHeight: width * 0.54 }}>🃏</Text>
        {width >= 36 ? <Text style={[styles.jokerText, { fontSize: width * 0.15 }]}>JOKER</Text> : null}
      </View>
    </Pressable>
  ) : (
    <PlayingCard card={base(card)} width={width} selected={selected} onPress={onPress} accessibilityLabel={label} dealDelay={dealDelay} />
  );
  return (
    <View style={style}>
      {face}
      {wild ? (
        <View style={[styles.wildBadge, { top: selected ? -width * 0.32 - 4 : -4 }]} pointerEvents="none">
          <Text style={styles.wildBadgeText}>★</Text>
        </View>
      ) : null}
    </View>
  );
}

function Opponent({ seat, info, view }: { seat: number; info?: SeatInfo; view: HandView }) {
  const turn = view.turn === seat && view.phase === 'playing';
  return (
    <View style={[styles.opp, turn && styles.oppTurn]}>
      <View>
        <Avatar seat={seat} name={info?.name ?? '?'} bot={info?.kind === 'bot'} active={turn} size={32} />
        {view.opened[seat] ? (
          <View style={styles.openBadge} accessibilityLabel={t('hdOpenedTag')}>
            <Text style={styles.openBadgeText}>✓</Text>
          </View>
        ) : null}
        {view.dealer === seat ? (
          <View style={styles.dealerChip}>
            <Text style={styles.dealerText}>{t('dealerShort')}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.oppInfo}>
        <Text style={styles.oppName} numberOfLines={1}>
          {info?.name ?? '…'}
          {info && !info.connected ? ` · ${t('disconnected')}` : ''}
        </Text>
        <View style={styles.oppStats}>
          <Text style={styles.oppLine} numberOfLines={1}>
            🂠{view.handCounts[seat]}
          </Text>
          <Text style={styles.oppScore} numberOfLines={1}>
            {num(view.scores[seat])}
          </Text>
        </View>
        <TimerBar seat={seat} width={60} />
      </View>
    </View>
  );
}

function EventTicker({ view, seats }: { view: HandView; seats: SeatInfo[] }) {
  const e = view.lastEvent;
  if (!e || e.type === 'draw') return <View style={styles.ticker} />;
  const name = e.type === 'noScore' ? '' : (seats[e.seat]?.name ?? '');
  let text = '';
  switch (e.type) {
    case 'take':
      text = tf('hdEvTake', { name, card: hcardName(e.card) });
      break;
    case 'meld':
      text = e.opened ? tf('hdEvOpen', { name, v: e.value }) : tf('hdEvMeld', { name });
      break;
    case 'layoff':
      text = tf('hdEvLayoff', { name, card: hcardName(e.card) });
      break;
    case 'swap':
      text = tf('hdEvSwap', { name });
      break;
    case 'discard':
      text = tf('hdEvDiscard', { name, card: hcardName(e.card) });
      break;
    case 'noScore':
      text = t('hdNoScore');
      break;
  }
  return (
    <View style={styles.ticker}>
      <Animated.Text key={view.eventNo} entering={FadeIn.duration(250)} style={styles.tickerText} numberOfLines={1}>
        {text}
      </Animated.Text>
    </View>
  );
}

function MeldView({ meld, ctx, highlight, onPress }: { meld: Meld; ctx: WildCtx; highlight: boolean; onPress: () => void }) {
  const w = 36;
  return (
    <Animated.View entering={ZoomIn.springify().damping(14)}>
      <Pressable
        onPress={onPress}
        style={[styles.meld, { borderColor: highlight ? colors.gold : SEAT_COLORS[meld.owner % SEAT_COLORS.length][0] }, highlight && styles.meldHot]}
        accessibilityRole="button"
        accessibilityLabel={meld.cards.map(hcardName).join(', ')}
      >
        {meld.cards.map((c, i) => (
          <HCardView key={c} card={c} ctx={ctx} width={w} style={{ marginLeft: i ? -w * 0.5 : 0 }} />
        ))}
      </Pressable>
    </Animated.View>
  );
}

function HandFan({ cards, ctx, selected, onToggle }: { cards: HCard[]; ctx: WildCtx; selected: HCard[]; onToggle: (c: HCard) => void }) {
  const { width } = useWindowDimensions();
  const rows = cards.length > 8 ? 2 : 1;
  const perRow = Math.ceil(cards.length / rows) || 1;
  const cardW = Math.min(60, Math.floor((width - 24) / perRow) - 4);
  const lines = rows === 2 ? [cards.slice(0, perRow), cards.slice(perRow)] : [cards];
  return (
    <View style={styles.handWrap}>
      {lines.map((line, r) => (
        <View key={r} style={[styles.handRow, r > 0 && { marginTop: 6 }]}>
          {line.map((c, i) => (
            <HCardView key={c} card={c} ctx={ctx} width={cardW} selected={selected.includes(c)} onPress={() => onToggle(c)} style={{ marginLeft: i ? 4 : 0 }} dealDelay={(r * perRow + i) * 30} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Summary({
  view,
  seats,
  forced,
  onClose,
  onAction,
  onLeave,
}: {
  view: HandView;
  seats: SeatInfo[];
  forced: boolean;
  onClose: () => void;
  onAction: (a: HandAction) => void;
  onLeave: () => void;
}) {
  const r = view.lastRound;
  const ended = view.phase === 'roundOver' || view.phase === 'gameOver';
  const visible = forced || ended;
  const canDeal = view.legal.some((a) => a.type === 'nextRound');
  const me = view.seat;
  const ctx: WildCtx = { wildSuit: view.wildSuit };
  const n = view.handCounts.length;
  const order = Array.from({ length: n }, (_x, k) => (me + k) % n);
  const title =
    view.phase === 'gameOver' && view.winner !== null
      ? `${seats[view.winner]?.name ?? ''} ${t('winner')}`
      : ended && r
        ? r.winner === null
          ? t('hdNoScore')
          : tf('hdWentOut', { name: seats[r.winner]?.name ?? '' })
        : t('hrSheet');
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {view.phase === 'gameOver' && view.winner === me ? <Confetti /> : null}
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          {ended && r?.fullHand ? (
            <LinearGradient colors={[colors.gold, '#E0702B']} style={styles.fullHand}>
              <Text style={styles.fullHandText}>{t('hdFullHand')}</Text>
            </LinearGradient>
          ) : null}
          {ended && r && r.winner !== null ? (
            <View>
              {order.map((p) => (
                <View key={p} style={styles.resultRow}>
                  <Text style={[styles.resultName, p === me && { color: colors.goldSoft }]} numberOfLines={1}>
                    {seats[p]?.name ?? ''}
                  </Text>
                  <View style={styles.leftover}>
                    {p === r.winner ? (
                      <Text style={styles.outTag}>✓</Text>
                    ) : !r.opened[p] ? (
                      <Text style={styles.notOpened}>{t('hdNotOpened')}</Text>
                    ) : (
                      sortCards(r.leftover[p], ctx, 'suit')
                        .slice(0, 9)
                        .map((c, i) => <HCardView key={c} card={c} ctx={ctx} width={20} style={{ marginLeft: i ? -8 : 0 }} />)
                    )}
                  </View>
                  <Text style={[styles.resultPts, r.points[p] < 0 && { color: colors.us }]}>{signed(r.points[p])}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <ScoreSheet view={view} seats={seats} order={order} />
          <Text style={styles.ruleNote}>{tf('hdLowWins', { n: view.rounds })}</Text>
          {!ended ? (
            <GameButton label={t('hdClose')} variant="ghost" onPress={onClose} style={{ marginTop: 12 }} />
          ) : view.phase === 'gameOver' ? (
            <GameButton label={t('backHome')} onPress={onLeave} size="lg" style={{ marginTop: 12 }} />
          ) : canDeal ? (
            <GameButton label={t('nextRound')} onPress={() => onAction({ type: 'nextRound' })} size="lg" style={{ marginTop: 12 }} />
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

function ScoreSheet({ view, seats, order }: { view: HandView; seats: SeatInfo[]; order: number[] }) {
  return (
    <View style={styles.sheet}>
      <View style={[styles.sheetRow, styles.sheetHead]}>
        <Text style={[styles.sheetCell, styles.sheetRound]}>#</Text>
        {order.map((p) => (
          <Text key={p} style={[styles.sheetCell, styles.sheetName]} numberOfLines={1}>
            {seats[p]?.name ?? ''}
          </Text>
        ))}
      </View>
      <ScrollView style={{ maxHeight: 170, flexShrink: 1 }}>
        {view.history.map((h, i) => (
          <View key={i} style={styles.sheetRow}>
            <Text style={[styles.sheetCell, styles.sheetRound]}>
              {i + 1}
              {h.fullHand ? '★' : ''}
            </Text>
            {order.map((p) => (
              <Text key={p} style={[styles.sheetCell, h.winner === p && { color: colors.us, fontWeight: '900' }]}>
                {num(h.points[p])}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>
      <View style={[styles.sheetRow, styles.sheetTotal]}>
        <Text style={[styles.sheetCell, styles.sheetRound]}>Σ</Text>
        {order.map((p) => (
          <Text key={p} style={[styles.sheetCell, styles.sheetTotalText]}>
            {num(view.scores[p])}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scoreBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  leaveBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  leaveText: { color: colors.textDim, fontSize: 16 },
  myScore: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.us, backgroundColor: colors.panel },
  myScoreLabel: { color: colors.us, fontWeight: '800', fontSize: 12 },
  myScoreValue: { color: colors.text, fontWeight: '900', fontSize: 16 },
  openTick: { color: colors.us, fontWeight: '900' },
  roundPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  roundText: { color: colors.gold, fontWeight: '800', fontSize: 13 },
  // Physical seating: left player, across, right player — also in Arabic.
  opponents: { flexDirection: 'row', direction: 'ltr', gap: 5, paddingHorizontal: 56, marginTop: 8 },
  opp: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4, paddingHorizontal: 3, borderRadius: radius.md, backgroundColor: colors.panel, borderWidth: 1, borderColor: 'transparent' },
  oppTurn: { borderColor: colors.turnGlow },
  oppInfo: { alignSelf: 'stretch', alignItems: 'center', minWidth: 0 },
  oppName: { color: colors.text, fontSize: 11, fontWeight: '800' },
  openBadge: { position: 'absolute', left: -5, top: -5, width: 15, height: 15, borderRadius: 8, backgroundColor: colors.us, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#fff' },
  openBadgeText: { color: '#fff', fontSize: 9, lineHeight: 12, fontWeight: '900' },
  oppStats: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  oppScore: { color: colors.text, fontSize: 12, fontWeight: '900' },
  oppLine: { color: colors.goldSoft, fontSize: 11, fontWeight: '700', flexShrink: 0 },
  dealerChip: { position: 'absolute', right: -6, bottom: -4, backgroundColor: colors.gold, borderRadius: 8, minWidth: 16, height: 16, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  dealerText: { color: colors.ink, fontWeight: '900', fontSize: 9, lineHeight: 12 },
  ticker: { height: 26, marginTop: 14, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  tickerText: { color: colors.goldSoft, fontSize: 13, fontWeight: '700' },
  meldScroll: { alignSelf: 'stretch', flex: 1 },
  // Melds keep their low → high order in Arabic too.
  melds: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 26, paddingBottom: 24, direction: 'ltr' },
  emptyTable: { color: colors.textDim, fontSize: 13, fontWeight: '700', marginTop: 40 },
  meld: { flexDirection: 'row', padding: 4, borderRadius: 8, borderWidth: 2, backgroundColor: 'rgba(0,0,0,0.18)' },
  meldHot: { backgroundColor: 'rgba(242,193,78,0.25)', ...shadow },
  pileRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, marginTop: 2 },
  piles: { flexDirection: 'row', gap: 10, direction: 'ltr' },
  pile: { alignItems: 'center', padding: 3, borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  pileActive: { borderColor: colors.turnGlow },
  pileTake: { borderColor: colors.gold, backgroundColor: 'rgba(242,193,78,0.2)' },
  pileCount: { color: colors.textDim, fontSize: 11, fontWeight: '800' },
  emptyPile: { width: 40, height: 57, borderRadius: 5, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.panelBorder },
  wildBox: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 150 },
  wildText: { color: colors.goldSoft, fontSize: 12, fontWeight: '800', flexShrink: 1 },
  statusRow: { minHeight: 36, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  turnText: { color: colors.turnGlow, fontWeight: '800', fontSize: 14, textAlign: 'center' },
  waitText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: 4 },
  flash: { color: colors.danger, fontWeight: '800', fontSize: 14, textAlign: 'center' },
  stage: { marginHorizontal: 12, padding: 6, borderRadius: radius.md, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.gold, gap: 6 },
  stageRow: { gap: 8, alignItems: 'center', direction: 'ltr', paddingTop: 4 },
  stagedMeld: { flexDirection: 'row', padding: 3, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.2)' },
  mustUse: { borderWidth: 2, borderColor: colors.gold, borderStyle: 'dashed' },
  stageButtons: { flexDirection: 'row', gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, marginTop: 6, minHeight: 40 },
  handWrap: { alignItems: 'center', paddingTop: 22, paddingBottom: 4 },
  handRow: { flexDirection: 'row', justifyContent: 'center', direction: 'ltr' },
  joker: { backgroundColor: colors.cardFace, borderWidth: 1, borderColor: colors.cardEdge, alignItems: 'center', justifyContent: 'center', ...shadow },
  jokerSelected: { borderColor: colors.gold, borderWidth: 2 },
  jokerText: { color: '#9F3AA8', fontWeight: '900', letterSpacing: 1 },
  wildBadge: { position: 'absolute', right: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#fff' },
  wildBadgeText: { color: colors.ink, fontSize: 10, lineHeight: 13, fontWeight: '900' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 440, maxHeight: '100%', backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 19, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  fullHand: { borderRadius: radius.pill, paddingVertical: 4, marginBottom: 8, alignItems: 'center' },
  fullHandText: { color: colors.ink, fontWeight: '900', fontSize: 15 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  resultName: { color: colors.text, fontWeight: '800', fontSize: 14, width: 84 },
  leftover: { flex: 1, flexDirection: 'row', direction: 'ltr', alignItems: 'center' },
  outTag: { color: colors.us, fontWeight: '900', fontSize: 16 },
  notOpened: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  resultPts: { color: colors.text, fontWeight: '900', fontSize: 16, minWidth: 48, textAlign: 'right' },
  sheet: { marginTop: 10, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.18)', padding: 6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  sheetHead: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  sheetCell: { flex: 1, color: colors.text, fontSize: 13, textAlign: 'center' },
  sheetRound: { flex: 0.5, color: colors.textDim },
  sheetName: { color: colors.goldSoft, fontWeight: '800', fontSize: 12 },
  sheetTotal: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  sheetTotalText: { color: colors.gold, fontWeight: '900', fontSize: 15 },
  ruleNote: { color: colors.textDim, fontSize: 12, marginTop: 8, textAlign: 'center' },
});
