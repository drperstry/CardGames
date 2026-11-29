import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SUIT_SYMBOL, isRed, type Suit } from '../../engine/cards';
import type { BidRecord, RoundSummary } from '../../games/baloot/engine';
import { t, useLang, type StringKey } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { GameButton } from '../kit';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';
import { AppModal } from '../AppModal';

/**
 * The match score sheet ("النشرة") as Baloot players keep it on paper: one line per
 * round with the buyer and contract, what each side scored, and the running totals.
 * Tap a round to see its bidding timeline.
 */
export function BalootScoreSheet({
  visible,
  onClose,
  history,
  seats,
  myTeam,
  targetScore,
}: {
  visible: boolean;
  onClose: () => void;
  history: RoundSummary[];
  seats: SeatInfo[];
  myTeam: number;
  targetScore: number;
}) {
  useLang();
  const [open, setOpen] = useState<number | null>(null);
  const totals = history.length ? history[history.length - 1].scoresAfter : ([0, 0] as [number, number]);
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('scoreSheet')}</Text>
          <Text style={styles.sub}>
            {t('target')}: {targetScore} · {history.length ? t('sheetRoundHint') : t('sheetEmpty')}
          </Text>
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.num, styles.head]}>#</Text>
            <Text style={[styles.contract, styles.head]}>{t('sheetBuyer')}</Text>
            <Text style={[styles.score, styles.head, { color: colors.us }]}>{t('us')}</Text>
            <Text style={[styles.score, styles.head, { color: colors.them }]}>{t('them')}</Text>
          </View>
          <ScrollView style={{ maxHeight: 380 }}>
            {history.map((r, i) => (
              <SheetRow key={i} index={i} r={r} seats={seats} myTeam={myTeam} expanded={open === i} onPress={() => setOpen(open === i ? null : i)} />
            ))}
          </ScrollView>
          <View style={[styles.row, styles.totalRow]}>
            <Text style={[styles.num, styles.head]} />
            <Text style={[styles.contract, styles.head]}>{t('total')}</Text>
            <Text style={[styles.score, styles.big, { color: colors.us }]}>{totals[myTeam]}</Text>
            <Text style={[styles.score, styles.big, { color: colors.them }]}>{totals[1 - myTeam]}</Text>
          </View>
          <GameButton label={t('done')} onPress={onClose} size="md" style={{ marginTop: 14 }} />
        </View>
      </View>
    </AppModal>
  );
}

function SheetRow({
  index,
  r,
  seats,
  myTeam,
  expanded,
  onPress,
}: {
  index: number;
  r: RoundSummary;
  seats: SeatInfo[];
  myTeam: number;
  expanded: boolean;
  onPress: () => void;
}) {
  const c = r.contract;
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  const flags: string[] = [];
  if (r.cheat) flags.push(`🚨 ${t('sheetCheat')}`);
  else if (r.sawa) flags.push(r.sawa.valid ? `✋ ${t('sawaGood')}` : `✋ ${t('sawaWrong')}`);
  if (!r.cheat && r.kaboot) flags.push('💥');
  if (!r.cheat && !(r.sawa && !r.sawa.valid) && r.declarerFailed) flags.push('✖');
  const mult = c.gahwa ? ` · ${t('gahwa')}` : c.multiplier > 1 ? ` ×${c.multiplier}` : '';
  const a = r.awarded[myTeam];
  const b = r.awarded[1 - myTeam];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded }} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
      <View style={styles.row}>
        <Text style={styles.num}>{index + 1}</Text>
        <View style={styles.contract}>
          <Text style={styles.buyer} numberOfLines={1}>
            {name(c.bidder)}
          </Text>
          <Text style={styles.mode} numberOfLines={1}>
            {c.mode === 'sun' ? `☀ ${t('sun')}` : `${t('hokum')} `}
            {c.trump ? <Text style={{ color: isRed(c.trump) ? '#FF8A8A' : colors.text }}>{SUIT_SYMBOL[c.trump]}</Text> : null}
            {mult}
            {flags.length ? `  ${flags.join(' ')}` : ''}
          </Text>
        </View>
        <View style={styles.score}>
          <Text style={[styles.pts, a > b && styles.ptsWin]}>{a}</Text>
          <Text style={styles.running}>{r.scoresAfter[myTeam]}</Text>
        </View>
        <View style={styles.score}>
          <Text style={[styles.pts, b > a && styles.ptsWin]}>{b}</Text>
          <Text style={styles.running}>{r.scoresAfter[1 - myTeam]}</Text>
        </View>
      </View>
      {expanded ? <BidTimeline bids={r.bids} dealer={r.dealer} name={name} /> : null}
    </Pressable>
  );
}

function bidLabel(b: BidRecord): string {
  if (b.call === 'hokum') return b.suit ? `${t('hokum')} ${SUIT_SYMBOL[b.suit as Suit]}` : t('hokum');
  return t(b.call as StringKey);
}

function BidTimeline({ bids, dealer, name }: { bids: BidRecord[]; dealer: number; name: (s: number) => string }) {
  const rounds = [1, 2].filter((n) => bids.some((b) => b.round === n)) as (1 | 2)[];
  return (
    <View style={styles.timeline}>
      <Text style={styles.timelineHead}>
        {name(dealer)} {t('sheetDealt')}
      </Text>
      {rounds.map((n) => (
        <View key={n} style={{ marginTop: 4 }}>
          <Text style={styles.timelineHead}>{n === 1 ? t('firstRound') : t('secondRound')}</Text>
          <View style={styles.chips}>
            {bids
              .filter((b) => b.round === n)
              .map((b, i) => (
                <View key={i} style={[styles.chip, b.call !== 'pass' && styles.chipBid]}>
                  <Text style={[styles.chipText, b.call !== 'pass' && styles.chipTextBid]} numberOfLines={1}>
                    {name(b.seat)}: {bidLabel(b)}
                  </Text>
                </View>
              ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 440, backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  sub: { color: colors.textDim, fontSize: 12, textAlign: 'center', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  headRow: { borderBottomWidth: 1 },
  totalRow: { borderBottomWidth: 0, borderTopWidth: 1, marginTop: 2 },
  num: { width: 26, color: colors.textDim, textAlign: 'center', fontSize: 13 },
  contract: { flex: 1, paddingHorizontal: 4 },
  score: { width: 64, alignItems: 'center', textAlign: 'center' },
  head: { color: colors.text, fontWeight: '800', fontSize: 14 },
  buyer: { color: colors.text, fontSize: 14, fontWeight: '700' },
  mode: { color: colors.textDim, fontSize: 12 },
  pts: { color: colors.text, fontSize: 16, fontWeight: '700' },
  ptsWin: { color: colors.gold },
  running: { color: colors.textDim, fontSize: 11 },
  big: { fontSize: 22, fontWeight: '800' },
  timeline: { backgroundColor: colors.glass, borderRadius: radius.sm, padding: 8, marginVertical: 4 },
  timelineHead: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: 'rgba(255,255,255,0.08)' },
  chipBid: { backgroundColor: 'rgba(242,193,78,0.22)', borderWidth: 1, borderColor: colors.gold },
  chipText: { color: colors.textDim, fontSize: 12 },
  chipTextBid: { color: colors.goldSoft, fontWeight: '700' },
});
