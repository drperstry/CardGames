import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../../i18n';
import { getRelayUrl, hostOnlineTable, joinOnlineTable, setRelayUrl, startBotTable } from '../../net/tableStore';
import { getPlayerName } from '../../ui/profile';
import { updateSettings, useSettings, type BalootHouseRules } from '../../settings';
import { colors, radius, shadow } from '../../ui/theme';

export default function BalootLobby() {
  const { t, lang } = useLang();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [relay, setRelay] = useState(getRelayUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = () => getPlayerName(lang === 'ar' ? 'أنا' : 'Me');

  const go = () => router.push('/baloot/table');

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹ {t('backHome')}</Text>
      </Pressable>
      <Text style={styles.title}>{lang === 'ar' ? 'بلوت' : 'Baloot'}</Text>

      <Big
        label={t('playBots')}
        icon="🤖"
        onPress={() => {
          startBotTable(name());
          go();
        }}
      />

      <Text style={styles.section}>Online</Text>
      <Big
        label={t('hostOnline')}
        icon="🌐"
        disabled={busy}
        onPress={async () => {
          setError(null);
          setBusy(true);
          setRelayUrl(relay);
          try {
            await hostOnlineTable(name());
            go();
          } catch (e) {
            setError(String((e as Error).message ?? e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <View style={styles.joinRow}>
        <TextInput
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase())}
          placeholder={t('roomCode')}
          placeholderTextColor={colors.textDim}
          autoCapitalize="characters"
          maxLength={5}
          style={[styles.input, { flex: 1 }]}
        />
        <Pressable
          disabled={code.length !== 5}
          style={[styles.joinBtn, code.length !== 5 && { opacity: 0.5 }]}
          onPress={() => {
            setRelayUrl(relay);
            joinOnlineTable(name(), code);
            go();
          }}
        >
          <Text style={styles.joinText}>{t('join')}</Text>
        </Pressable>
      </View>
      {busy ? <ActivityIndicator color={colors.gold} style={{ marginTop: 10 }} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.section}>{t('nearby')}</Text>
      <View style={styles.note}>
        <Text style={styles.noteText}>📶 {t('nearbyNote')}</Text>
      </View>

      <HouseRules />

      <Text style={styles.label}>{t('relayServer')}</Text>
      <TextInput value={relay} onChangeText={setRelay} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholderTextColor={colors.textDim} />
    </ScrollView>
  );
}

function HouseRules() {
  const { t } = useLang();
  const rules = useSettings().baloot;
  const set = (p: Partial<BalootHouseRules>) => updateSettings((s) => ({ baloot: { ...s.baloot, ...p } }));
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
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.gold, false: '#33463F' }}
        thumbColor={colors.cardFace}
        accessibilityLabel={label}
      />
    </View>
  );
}

function Big({ label, icon, onPress, disabled }: { label: string; icon: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.big, disabled && { opacity: 0.6 }, pressed && { transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
    >
      <Text style={styles.bigIcon}>{icon}</Text>
      <Text style={styles.bigText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  back: { paddingVertical: 6 },
  backText: { color: colors.goldSoft, fontSize: 15 },
  title: { color: colors.gold, fontSize: 34, fontWeight: '900', marginVertical: 12 },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  big: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.feltLight, borderRadius: radius.lg, padding: 18, marginBottom: 10, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  bigIcon: { fontSize: 26 },
  bigText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  joinRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { backgroundColor: colors.panel, color: colors.text, borderRadius: radius.md, borderWidth: 1, borderColor: colors.panelBorder, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, letterSpacing: 1 },
  joinBtn: { backgroundColor: colors.gold, borderRadius: radius.md, paddingHorizontal: 20, paddingVertical: 13 },
  joinText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  error: { color: colors.danger, marginTop: 8 },
  note: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14 },
  noteText: { color: colors.textDim, lineHeight: 20 },
  label: { color: colors.textDim, fontSize: 13, marginTop: 24, marginBottom: 6 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  toggleLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  toggleHint: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  ruleFoot: { color: colors.textDim, fontSize: 12, marginTop: 6, fontStyle: 'italic' },
});
