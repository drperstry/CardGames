import { StyleSheet, View } from 'react-native';
import { Switcher } from '../kit';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type BasraHouseRules as Rules } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function BasraHouseRules() {
  const { t } = useLang();
  const rules = useSettings().basra;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ basra: { ...s.basra, ...p } }));
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('rulePlayers')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('rulePlayers')}
            options={[
              { id: 4 as const, label: `👥 ${t('players4')}` },
              { id: 2 as const, label: `🧑‍🤝‍🧑 ${t('players2')}` },
            ]}
            value={rules.players}
            onChange={(n) => set({ players: n })}
          />
        </View>
        <Text style={[styles.toggleLabel, { marginTop: 6 }]}>{t('ruleTarget')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleTarget')} options={[101, 121].map((n) => ({ id: n, label: String(n) }))} value={rules.targetScore} onChange={(n) => set({ targetScore: n })} />
        </View>
        <Toggle label={t('ruleKomi')} hint={t('ruleKomiHint')} value={rules.sevenDiamonds} onChange={(v) => set({ sevenDiamonds: v })} />
        <Toggle label={t('ruleJackDouble')} hint={t('ruleJackDoubleHint')} value={rules.jackDoubleBasra} onChange={(v) => set({ jackDoubleBasra: v })} />
        <Text style={styles.ruleFoot}>{t('bsPointsRule')}</Text>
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
