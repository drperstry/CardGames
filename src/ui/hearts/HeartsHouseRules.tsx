import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type HeartsHouseRules as Rules } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function HeartsHouseRules() {
  const { t } = useLang();
  const rules = useSettings().hearts;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ hearts: { ...s.hearts, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('ruleTarget')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleTarget')} options={[50, 100].map((n) => ({ id: n, label: String(n) }))} value={rules.targetScore} onChange={(n) => set({ targetScore: n })} />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleMoon')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleMoon')}
            options={[
              { id: 'addOthers' as const, label: t('ruleMoonOthers') },
              { id: 'subtractSelf' as const, label: t('ruleMoonSelf') },
              { id: 'choice' as const, label: t('ruleMoonChoice') },
            ]}
            value={rules.moon}
            onChange={(v) => set({ moon: v })}
          />
        </View>
        <Toggle label={t('rulePointsFirst')} hint={t('rulePointsFirstHint')} value={rules.noPointsFirstTrick} onChange={(v) => set({ noPointsFirstTrick: v })} />
        <Toggle label={t('ruleQueenBreaks')} hint={t('ruleQueenBreaksHint')} value={rules.queenBreaksHearts} onChange={(v) => set({ queenBreaksHearts: v })} />
        <Text style={styles.ruleFoot}>{t('hrPointsRule')}</Text>
        <Text style={styles.ruleFoot}>{t('hrWinRule')}</Text>
        <Text style={styles.ruleFoot}>{t('rulesApplyHost')}</Text>
      </View>
    </>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleHint}>{hint}</Text>
      </View>
      <Switcher value={value} onValueChange={onChange} trackColor={{ true: colors.gold, false: '#33463F' }} thumbColor={colors.cardFace} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  note: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14 },
  chips: { marginTop: 8, marginBottom: 10 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  toggleLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  toggleHint: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  ruleFoot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
