import { StyleSheet, View } from 'react-native';
import { useLang } from '../../i18n';
import { updateSettings, useSettings, type HandHouseRules as Rules } from '../../settings';
import { Switcher } from '../kit';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

/** pagat's main rules (Jordan / Lebanon / Palestine) and the Saudi Hand differences documented by Jawaker. */
type RulePreset = Omit<Rules, 'players'>;
const PRESETS: Record<'levant' | 'saudi', RulePreset> = {
  levant: { rounds: 7, openMin: 51, wilds: 'indicator', escalate: false, aceLowOne: false, dealerRule: 'loser' },
  saudi: { rounds: 5, openMin: 51, wilds: 'jokers', escalate: true, aceLowOne: true, dealerRule: 'loser' },
};

const sameRules = (a: Rules, preset: RulePreset) => (Object.keys(preset) as (keyof RulePreset)[]).every((k) => a[k] === preset[k]);

export function HandHouseRules() {
  const { t } = useLang();
  const rules = useSettings().hand;
  const set = (p: Partial<Rules>) => updateSettings((s) => ({ hand: { ...s.hand, ...p } }));
  const preset = sameRules(rules, PRESETS.levant) ? 'levant' : sameRules(rules, PRESETS.saudi) ? 'saudi' : 'custom';
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.toggleLabel}>{t('rulePlayers')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('rulePlayers')} options={[2, 3, 4].map((n) => ({ id: n, label: `👤 ${n}` }))} value={rules.players} onChange={(n) => set({ players: n })} />
        </View>
        <Text style={styles.toggleLabel}>{t('hdPreset')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('hdPreset')}
            options={[
              { id: 'levant' as const, label: t('hdPresetLevant') },
              { id: 'saudi' as const, label: t('hdPresetSaudi') },
              ...(preset === 'custom' ? [{ id: 'custom' as const, label: '✎' }] : []),
            ]}
            value={preset}
            onChange={(v) => v !== 'custom' && set(PRESETS[v])}
          />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleRounds')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleRounds')} options={[5, 7].map((n) => ({ id: n, label: String(n) }))} value={rules.rounds} onChange={(n) => set({ rounds: n })} />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleOpenMin')}</Text>
        <View style={styles.chips}>
          <ChipRow label={t('ruleOpenMin')} options={[51, 61, 71, 91].map((n) => ({ id: n, label: String(n) }))} value={rules.openMin} onChange={(n) => set({ openMin: n })} />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleWilds')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleWilds')}
            options={[
              { id: 'indicator' as const, label: t('wildsIndicator') },
              { id: 'jokers' as const, label: t('wildsJokers') },
            ]}
            value={rules.wilds}
            onChange={(v) => set({ wilds: v })}
          />
        </View>
        <Text style={styles.toggleLabel}>{t('ruleDealer')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleDealer')}
            options={[
              { id: 'loser' as const, label: t('dealerLoser') },
              { id: 'rotate' as const, label: t('dealerRotate') },
            ]}
            value={rules.dealerRule}
            onChange={(v) => set({ dealerRule: v })}
          />
        </View>
        <Toggle label={t('ruleEscalate')} hint={t('ruleEscalateHint')} value={rules.escalate} onChange={(v) => set({ escalate: v })} />
        <Toggle label={t('ruleAceLow')} hint={t('ruleAceLowHint')} value={rules.aceLowOne} onChange={(v) => set({ aceLowOne: v })} />
        <Text style={styles.ruleFoot}>{t('hdScoringRule')}</Text>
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
