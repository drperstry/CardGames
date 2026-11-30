import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { Text } from '../Text';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type TrixHouseRules as Rules } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { colors, radius } from '../theme';

export function TrixHouseRules() {
  const { t } = useLang();
  const rules = useSettings().trix;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ trix: { ...s.trix, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('ruleKingdoms')}</Text>
        <View style={{ marginTop: 8, marginBottom: 6 }}>
          <ChipRow
            label={t('ruleKingdoms')}
            options={[1, 2, 3, 4].map((n) => ({ id: n, label: `${n} · ${n * (rules.complex ? 2 : 5)} ${t('deals')}` }))}
            value={rules.kingdoms}
            onChange={(n) => set({ kingdoms: n })}
          />
        </View>
        <Toggle label={t('ruleTrixComplex')} hint={t('ruleTrixComplexHint')} value={rules.complex} onChange={(v) => set({ complex: v })} />
        <Toggle label={t('rulePartners')} hint={t('rulePartnersHint')} value={rules.partners} onChange={(v) => set({ partners: v })} />
        <Toggle label={t('ruleTrixDouble')} hint={t('ruleTrixDoubleHint')} value={rules.allowDoubling} onChange={(v) => set({ allowDoubling: v })} />
        <Toggle label={t('ruleHeartLead')} hint={t('ruleHeartLeadHint')} value={rules.restrictHeartLead} onChange={(v) => set({ restrictHeartLead: v })} />
        <Toggle label={t('ruleThrowIn')} hint={t('ruleThrowInHint')} value={rules.fourTwosThrowIn} onChange={(v) => set({ fourTwosThrowIn: v })} />
        <Toggle label={t('ruleForcedDiscard')} hint={t('ruleForcedDiscardHint')} value={rules.forcedDiscard} onChange={(v) => set({ forcedDiscard: v })} />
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
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  toggleLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  toggleHint: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  ruleFoot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
