import { Pressable, StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { Text } from '../Text';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type TarneebHouseRules as Rules } from '../../settings';
import { colors, radius } from '../theme';

const TARGETS = [31, 41, 51, 61];

export function TarneebHouseRules() {
  const { t } = useLang();
  const rules = useSettings().tarneeb;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ tarneeb: { ...s.tarneeb, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('ruleTarget')}</Text>
        <View style={styles.targets}>
          {TARGETS.map((n) => (
            <Pressable
              key={n}
              onPress={() => set({ targetScore: n })}
              style={[styles.target, rules.targetScore === n && styles.targetOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: rules.targetScore === n }}
            >
              <Text style={[styles.targetText, rules.targetScore === n && styles.targetTextOn]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <Toggle label={t('ruleDealerMustBid')} hint={t('ruleDealerMustBidHint')} value={rules.dealerMustBid} onChange={(v) => set({ dealerMustBid: v })} />
        <Toggle label={t('ruleDoubleThirteen')} hint={t('ruleDoubleThirteenHint')} value={rules.doubleOnFailedThirteen} onChange={(v) => set({ doubleOnFailedThirteen: v })} />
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
  targets: { flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 6 },
  target: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center' },
  targetOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  targetText: { color: colors.text, fontWeight: '800' },
  targetTextOn: { color: colors.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  toggleLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  toggleHint: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  ruleFoot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
