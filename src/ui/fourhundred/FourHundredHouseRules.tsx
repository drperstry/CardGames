import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type FourHundredHouseRules as Rules } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function FourHundredHouseRules() {
  const { t } = useLang();
  const rules = useSettings().fourhundred;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ fourhundred: { ...s.fourhundred, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('ruleTarget')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleTarget')} options={[41, 44].map((n) => ({ id: n, label: String(n) }))} value={rules.targetScore} onChange={(n) => set({ targetScore: n })} />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleHighBids')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleHighBids')}
            options={[
              { id: 'jawaker' as const, label: t('ruleHighJawaker') },
              { id: 'pagat' as const, label: t('ruleHighPagat') },
            ]}
            value={rules.highBids}
            onChange={(v) => set({ highBids: v })}
          />
        </View>
        <Toggle label={t('ruleReduceFiveSix')} hint={t('ruleReduceFiveSixHint')} value={rules.reduceFiveSix} onChange={(v) => set({ reduceFiveSix: v })} />
        <Toggle label={t('ruleRisingMinBid')} hint={t('ruleRisingMinBidHint')} value={rules.risingMinBid} onChange={(v) => set({ risingMinBid: v })} />
        <Toggle label={t('ruleRisingTotal')} hint={t('ruleRisingTotalHint')} value={rules.risingTotal} onChange={(v) => set({ risingTotal: v })} />
        <Text style={styles.ruleFoot}>{t('fhWinRule')}</Text>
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
