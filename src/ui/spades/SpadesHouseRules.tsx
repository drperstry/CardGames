import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type SpadesHouseRules as Rules } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function SpadesHouseRules() {
  const { t } = useLang();
  const rules = useSettings().spades;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ spades: { ...s.spades, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('ruleTarget')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleTarget')} options={[200, 300, 500].map((n) => ({ id: n, label: String(n) }))} value={rules.targetScore} onChange={(n) => set({ targetScore: n })} />
        </View>
        <Toggle label={t('ruleNil')} hint={t('ruleNilHint')} value={rules.allowNil} onChange={(v) => set({ allowNil: v })} />
        <Toggle label={t('ruleBlindNil')} hint={t('ruleBlindNilHint')} value={rules.blindNil && rules.allowNil} onChange={(v) => set({ blindNil: v, ...(v ? { allowNil: true } : {}) })} />
        <Toggle label={t('ruleBags')} hint={t('ruleBagsHint')} value={rules.bagPenalty} onChange={(v) => set({ bagPenalty: v })} />
        <Text style={styles.ruleFoot}>{t('spScoreRule')}</Text>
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
