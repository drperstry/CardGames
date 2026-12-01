import { StyleSheet, View } from 'react-native';
import { useLang } from '../../i18n';
import { updateSettings, useSettings } from '../../settings';
import { ChipRow } from '../MatchSettings';
import { Text } from '../Text';
import { colors, radius } from '../theme';

export function HokmHouseRules() {
  const { t } = useLang();
  const rules = useSettings().hokm;
  return (
    <>
      <Text style={styles.section}>{t('houseRules')}</Text>
      <View style={styles.note}>
        <Text style={styles.label}>{t('rulePlayers')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('rulePlayers')}
            options={[
              { id: 4 as const, label: `👥 ${t('players4')}` },
              { id: 2 as const, label: `🧑‍🤝‍🧑 ${t('players2')}` },
            ]}
            value={rules.players}
            onChange={(n) => updateSettings((s) => ({ hokm: { ...s.hokm, players: n } }))}
          />
        </View>
        {rules.players === 2 ? <Text style={styles.hint}>{t('hkTwoHint')}</Text> : null}
        <Text style={[styles.label, { marginTop: 6 }]}>{t('ruleTarget')}</Text>
        <View style={styles.chips}>
          <ChipRow
            label={t('ruleTarget')}
            options={[3, 5, 7].map((n) => ({ id: n, label: String(n) }))}
            value={rules.targetScore}
            onChange={(n) => updateSettings((s) => ({ hokm: { ...s.hokm, targetScore: n } }))}
          />
        </View>
        <Text style={styles.hint}>{t('hkQuickHint')}</Text>
        <Text style={styles.foot}>{t('hkFirstToSeven')}</Text>
        <Text style={styles.foot}>{t('hkPointsRule')}</Text>
        <Text style={styles.foot}>{t('rulesApplyHost')}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  note: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14 },
  chips: { marginTop: 8, marginBottom: 6 },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  hint: { color: colors.textDim, fontSize: 12, marginBottom: 4 },
  foot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
