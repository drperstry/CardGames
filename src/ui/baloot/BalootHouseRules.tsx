import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { Text } from '../Text';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type BalootHouseRules as Rules } from '../../settings';
import { colors, radius } from '../theme';

export function BalootHouseRules() {
  const { t } = useLang();
  const rules = useSettings().baloot;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ baloot: { ...s.baloot, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Toggle label={t('ruleCheating')} hint={t('ruleCheatingHint')} value={rules.allowCheating} onChange={(v) => set({ allowCheating: v })} />
        <Toggle label={t('ruleDoubling')} hint={t('ruleDoublingHint')} value={rules.allowDoubling} onChange={(v) => set({ allowDoubling: v })} />
        <Toggle
          label={t('ruleBuyerLeads')}
          hint={t('ruleBuyerLeadsHint')}
          value={rules.firstLead === 'declarer'}
          onChange={(v) => set({ firstLead: v ? 'declarer' : 'dealerRight' })}
        />
        <Toggle label={t('ruleKawesh')} hint={t('ruleKaweshHint')} value={rules.kawesh} onChange={(v) => set({ kawesh: v })} />
        <Toggle label={t('ruleAshkal2')} hint={t('ruleAshkal2Hint')} value={rules.ashkalRound2} onChange={(v) => set({ ashkalRound2: v })} />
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
      <Switcher
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.gold, false: '#33463F' }}
        thumbColor={colors.cardFace}
        accessibilityLabel={label}
      />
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
