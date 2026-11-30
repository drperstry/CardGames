import { StyleSheet, View } from 'react-native';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type ShayebHouseRules as Rules } from '../../settings';
import { Switcher } from '../kit';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function ShayebHouseRules() {
  const { t } = useLang();
  const rules = useSettings().shayeb;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ shayeb: { ...s.shayeb, ...p } }));
  const penalty = rules.scoring === 'penalty';
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.intro}>👴 {t('syIntro')}</Text>
        <Text style={styles.label}>{t('ruleScoring')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleScoring')}
            options={[
              { id: 'placement' as const, label: `🥇 ${t('scoringPlacement')}` },
              { id: 'penalty' as const, label: `⚠ ${t('scoringPenalty')}` },
            ]}
            value={rules.scoring}
            onChange={(v) => set({ scoring: v })}
          />
        </View>
        <Text style={styles.label}>{penalty ? t('rulePenaltyLimit') : t('ruleRounds')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={penalty ? t('rulePenaltyLimit') : t('ruleRounds')}
            options={[3, 5, 7].map((n) => ({ id: n, label: String(n) }))}
            value={penalty ? rules.penaltyLimit : rules.rounds}
            onChange={(n) => set(penalty ? { penaltyLimit: n } : { rounds: n })}
          />
        </View>
        <Text style={styles.ruleFoot}>{penalty ? t('syPenaltyRule') : t('syPlacementRule')}</Text>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{t('ruleAutoPairs')}</Text>
            <Text style={styles.hint}>{t('ruleAutoPairsHint')}</Text>
          </View>
          <Switcher
            value={rules.autoPairs}
            onValueChange={(v) => set({ autoPairs: v })}
            trackColor={{ true: colors.gold, false: '#33463F' }}
            thumbColor={colors.cardFace}
            accessibilityLabel={t('ruleAutoPairs')}
          />
        </View>
        <Text style={styles.ruleFoot}>{t('rulesApplyHost')}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  note: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14 },
  intro: { color: colors.goldSoft, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  chips: { marginTop: 8, marginBottom: 6 },
  label: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 4 },
  hint: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, marginTop: 4 },
  ruleFoot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
