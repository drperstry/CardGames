import { Fragment } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { rankOf, SUIT_SYMBOL, suitOf, type Card } from '../../engine/cards';
import { kingdomsOf, teamScores, type Contract, type DealSummary } from '../../games/trix/engine';
import { t, useLang, type StringKey } from '../../i18n';
import { AppModal } from '../AppModal';
import { GameButton } from '../kit';
import { num, signed } from '../table/shared';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';

export const CONTRACT_KEY: Record<Contract, StringKey> = {
  king: 'trixKing',
  queens: 'trixQueens',
  diamonds: 'trixDiamonds',
  ltoosh: 'trixLtoosh',
  trix: 'trixTrix',
  complex: 'trixComplex',
};
export const CONTRACT_ICON: Record<Contract, string> = {
  king: 'K♥',
  queens: 'Q',
  diamonds: '♦',
  ltoosh: '✋',
  trix: 'J',
  complex: 'K♥Q♦',
};

const cardShort = (c: Card) => `${rankOf(c) === 'T' ? '10' : rankOf(c)}${SUIT_SYMBOL[suitOf(c)]}`;

/**
 * The Trix score sheet as players keep it on paper: one block per kingdom (whose kingdom it
 * was), one line per contract with each player's points, and the running totals after it.
 */
export function TrixSheetGrid({
  history,
  seat,
  partners,
  name,
  maxHeight = 360,
}: {
  history: readonly DealSummary[];
  seat: number;
  partners: boolean;
  name: (s: number) => string;
  maxHeight?: number;
}) {
  useLang();
  const seats = [0, 1, 2, 3];
  const nameColor = (s: number) => (s === seat ? colors.goldSoft : partners ? (s % 2 === seat % 2 ? colors.us : colors.them) : colors.textDim);
  const last = history[history.length - 1];
  return (
    <View>
      <View style={[styles.row, styles.headRow]}>
        <Text style={[styles.first, styles.head]}>{t('trixSheetContract')}</Text>
        {seats.map((s) => (
          <Text key={s} style={[styles.cell, styles.head, { color: nameColor(s) }]} numberOfLines={2}>
            {s === seat ? t('you') : name(s)}
          </Text>
        ))}
      </View>
      <ScrollView style={{ maxHeight }}>
        {history.length === 0 ? <Text style={styles.empty}>—</Text> : null}
        {kingdomsOf(history).map((k, i) => {
          const after = k[k.length - 1].scoresAfter;
          return (
            <Fragment key={i}>
              <Text style={styles.kingdom} numberOfLines={1}>
                👑 {t('kingdom')}: {k[0].owner === seat ? t('you') : name(k[0].owner)}
              </Text>
              {k.map((d) => (
                <View key={d.deal} style={styles.row}>
                  <View style={styles.first}>
                    <Text style={styles.contract} numberOfLines={1}>
                      <Text style={styles.icon}>{CONTRACT_ICON[d.contract]}</Text> {t(CONTRACT_KEY[d.contract])}
                    </Text>
                    {d.doubled.length ? <Text style={styles.doubled}>×2 {d.doubled.map(cardShort).join(' ')}</Text> : null}
                  </View>
                  {d.points.map((p, s) => (
                    <Text
                      key={s}
                      style={[
                        styles.cell,
                        {
                          color: p < 0 ? colors.them : p > 0 ? colors.us : colors.textDim,
                        },
                      ]}
                    >
                      {p === 0 ? '·' : signed(p)}
                    </Text>
                  ))}
                </View>
              ))}
              <View style={[styles.row, styles.totalRow]}>
                <Text style={[styles.first, styles.totalLabel]}>{t('total')}</Text>
                {after.map((v, s) => (
                  <Text key={s} style={[styles.cell, styles.total, s === seat && { color: colors.goldSoft }]}>
                    {num(v)}
                  </Text>
                ))}
              </View>
            </Fragment>
          );
        })}
      </ScrollView>
      {partners && last ? (
        <Text style={styles.teams}>
          {t('us')} {num(teamScores(last.scoresAfter)[seat % 2])} · {t('them')} {num(teamScores(last.scoresAfter)[1 - (seat % 2)])}
        </Text>
      ) : null}
    </View>
  );
}

export function TrixScoreSheet({
  visible,
  onClose,
  ...grid
}: {
  visible: boolean;
  onClose: () => void;
  history: readonly DealSummary[];
  seat: number;
  partners: boolean;
  name: (s: number) => string;
}) {
  useLang();
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('scoreSheet')}</Text>
          <TrixSheetGrid {...grid} maxHeight={420} />
          <GameButton label={t('done')} onPress={onClose} size="md" style={{ marginTop: 14 }} />
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.feltDark,
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    ...shadow,
  },
  title: {
    color: colors.gold,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.panelBorder,
  },
  headRow: { borderBottomWidth: 1 },
  head: { fontSize: 11, fontWeight: '800', paddingHorizontal: 1 },
  first: { flex: 1.7, color: colors.textDim },
  cell: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 14 },
  kingdom: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 2,
  },
  contract: { color: colors.text, fontSize: 12, fontWeight: '600' },
  icon: { color: colors.goldSoft, fontWeight: '900' },
  doubled: { color: colors.them, fontSize: 10, fontWeight: '700' },
  totalRow: { backgroundColor: 'rgba(255,255,255,0.04)' },
  totalLabel: { fontSize: 12, fontWeight: '800' },
  total: { fontWeight: '900', color: colors.text },
  teams: {
    color: colors.goldSoft,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 10,
  },
  empty: { color: colors.textDim, textAlign: 'center', paddingVertical: 12 },
});
