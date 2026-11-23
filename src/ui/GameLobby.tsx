import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { getRelayUrl, hostOnlineTable, joinOnlineTable, setRelayUrl, startBotTable } from '../net/tableStore';
import { getPlayerName } from './profile';
import { updateSettings, useSettings } from '../settings';
import { colors, radius, shadow } from '../ui/theme';

export interface GameLobbyProps {
  gameId: string;
  title: { en: string; ar: string };
  /** Game-specific settings (e.g. house rules) shown under the nearby section. */
  extra?: ReactNode;
}

export function GameLobby({ gameId, title, extra }: GameLobbyProps) {
  const { t, lang } = useLang();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [relay, setRelay] = useState(getRelayUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { turnSeconds } = useSettings();
  const name = () => getPlayerName(lang === 'ar' ? 'أنا' : 'Me');

  const go = () => router.push('/table');

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹ {t('backHome')}</Text>
      </Pressable>
      <Text style={styles.title}>{lang === 'ar' ? title.ar : title.en}</Text>

      <Big
        label={t('playBots')}
        icon="🤖"
        onPress={() => {
          startBotTable(gameId, name());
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
            await hostOnlineTable(gameId, name());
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
            joinOnlineTable(gameId, name(), code);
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

      {extra}

      <Text style={styles.label}>{t('turnTimer')}</Text>
      <View style={styles.timerRow}>
        {[0, 20, 30, 45, 60].map((n) => (
          <Pressable
            key={n}
            onPress={() => updateSettings({ turnSeconds: n })}
            style={[styles.timerOpt, turnSeconds === n && styles.timerOptOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: turnSeconds === n }}
          >
            <Text style={[styles.timerText, turnSeconds === n && styles.timerTextOn]}>{n ? `${n}s` : t('noLimit')}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>{t('relayServer')}</Text>
      <TextInput value={relay} onChangeText={setRelay} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholderTextColor={colors.textDim} />
    </ScrollView>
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
  timerRow: { flexDirection: 'row', gap: 8 },
  timerOpt: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center' },
  timerOptOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  timerText: { color: colors.text, fontWeight: '700' },
  timerTextOn: { color: colors.ink },
  label: { color: colors.textDim, fontSize: 13, marginTop: 24, marginBottom: 6 },
});
