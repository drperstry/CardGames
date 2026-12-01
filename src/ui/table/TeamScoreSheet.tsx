import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { t, useLang } from '../../i18n';
import { AppModal } from '../AppModal';
import { GameButton } from '../kit';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';
import { num, signed } from './shared';

/** One deal on a partnership score sheet. Points/running are [us, them]. */
export interface TeamSheetRow {
  title: string;
  subtitle?: ReactNode;
  points: [number, number];
  running: [number, number];
  /** Shown under the row when it is tapped (e.g. the bidding). */
  detail?: ReactNode;
}

/**
 * A paper-style score sheet for two partnerships: one line per deal with what each side
 * scored and the running totals underneath; tap a line to open its detail.
 */
export function TeamScoreSheet({
  visible,
  onClose,
  subtitle,
  firstHead,
  rows,
  totals,
  sides,
}: {
  visible: boolean;
  onClose: () => void;
  subtitle: string;
  /** Header of the description column (e.g. "Contract"). */
  firstHead: string;
  rows: TeamSheetRow[];
  totals: [number, number];
  /** Column headers; default "Us" / "Them". */
  sides?: [string, string];
}) {
  useLang();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('scoreSheet')}</Text>
          <Text style={styles.sub}>{subtitle}</Text>
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.num, styles.head]}>#</Text>
            <Text style={[styles.desc, styles.head]}>{firstHead}</Text>
            <Text style={[styles.score, styles.head, { color: colors.us }]}>{sides?.[0] ?? t('us')}</Text>
            <Text style={[styles.score, styles.head, { color: colors.them }]}>{sides?.[1] ?? t('them')}</Text>
          </View>
          <ScrollView style={{ maxHeight: 380 }}>
            {rows.map((r, i) => {
              const expanded = open === i;
              const [a, b] = r.points;
              return (
                <Pressable
                  key={i}
                  onPress={() => r.detail && setOpen(expanded ? null : i)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  style={({ pressed }) => [pressed && { opacity: 0.8 }]}
                >
                  <View style={styles.row}>
                    <Text style={styles.num}>{i + 1}</Text>
                    <View style={styles.desc}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {r.title}
                      </Text>
                      {r.subtitle ? (
                        <Text style={styles.rowSub} numberOfLines={1}>
                          {r.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.score}>
                      <Text style={[styles.pts, a > b && styles.ptsWin]}>{signed(a)}</Text>
                      <Text style={styles.running}>{r.running[0]}</Text>
                    </View>
                    <View style={styles.score}>
                      <Text style={[styles.pts, b > a && styles.ptsWin]}>{signed(b)}</Text>
                      <Text style={styles.running}>{r.running[1]}</Text>
                    </View>
                  </View>
                  {expanded ? <View style={styles.detail}>{r.detail}</View> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[styles.row, styles.totalRow]}>
            <Text style={[styles.num, styles.head]} />
            <Text style={[styles.desc, styles.head]}>{t('total')}</Text>
            <Text style={[styles.score, styles.big, { color: colors.us }]}>{num(totals[0])}</Text>
            <Text style={[styles.score, styles.big, { color: colors.them }]}>{num(totals[1])}</Text>
          </View>
          <GameButton label={t('done')} onPress={onClose} size="md" style={{ marginTop: 14 }} />
        </View>
      </View>
    </AppModal>
  );
}

/** Chips for a bidding timeline ("Name: 8♠"); `strong` marks real bids vs. passes. */
export function BidChips({ head, items }: { head?: string; items: { label: string; strong: boolean }[] }) {
  return (
    <View>
      {head ? <Text style={styles.detailHead}>{head}</Text> : null}
      <View style={styles.chips}>
        {items.map((b, i) => (
          <View key={i} style={[styles.chip, b.strong && styles.chipBid]}>
            <Text style={[styles.chipText, b.strong && styles.chipTextBid]} numberOfLines={1}>
              {b.label}
            </Text>
          </View>
        ))}
      </View>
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
  desc: { flex: 1, paddingHorizontal: 4 },
  score: { width: 64, alignItems: 'center', textAlign: 'center' },
  head: { color: colors.text, fontWeight: '800', fontSize: 14 },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  rowSub: { color: colors.textDim, fontSize: 12 },
  pts: { color: colors.text, fontSize: 16, fontWeight: '700' },
  ptsWin: { color: colors.gold },
  running: { color: colors.textDim, fontSize: 11 },
  big: { fontSize: 22, fontWeight: '800' },
  detail: { backgroundColor: colors.glass, borderRadius: radius.sm, padding: 8, marginVertical: 4 },
  detailHead: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: 'rgba(255,255,255,0.08)' },
  chipBid: { backgroundColor: 'rgba(242,193,78,0.22)', borderWidth: 1, borderColor: colors.gold },
  chipText: { color: colors.textDim, fontSize: 12 },
  chipTextBid: { color: colors.goldSoft, fontWeight: '700' },
});
