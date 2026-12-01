import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { getGameDef } from '../games/registry';
import { getRelayUrl, hostOnlineTable, joinOnlineTable, setRelayUrl, startBotTable } from '../net/tableStore';
import { Backdrop, GameButton, Panel } from './kit';
import { MatchSettingsSheet } from './MatchSettings';
import { PageHead } from '../seo/PageHead';
import { GAME_PAGES, gamePage } from '../seo/site';
import { getPlayerName } from './profile';
import { Text } from './Text';
import { colors, GAME_ACCENTS, radius, shadow } from './theme';

export interface GameLobbyProps {
  gameId: string;
  title: { en: string; ar: string };
  /** Game-specific settings (e.g. house rules) shown under the nearby section. */
  extra?: ReactNode;
}

const EMBLEM: Record<string, string> = { baloot: '♠♥', tarneeb: '♣', trix: 'K♥', fourhundred: '400', basra: '7♦', spades: '♠', hearts: 'Q♠', hand: '♦', shayeb: 'K♥', hokm: 'A♠' };

export function GameLobby({ gameId, title, extra }: GameLobbyProps) {
  const { t, lang } = useLang();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [relay, setRelay] = useState(getRelayUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [sheet, setSheet] = useState<'bots' | 'host' | null>(null);
  const accent = GAME_ACCENTS[gameId] ?? GAME_ACCENTS.baloot;
  const name = () => getPlayerName(lang === 'ar' ? 'أنا' : 'Me');
  const go = () => router.push('/table');

  return (
    <Backdrop>
      {GAME_PAGES[gameId] ? <PageHead page={gamePage(gameId)} /> : null}
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28, paddingHorizontal: 18 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back} hitSlop={8}>
          <Text style={styles.backText}>{lang === 'ar' ? '›' : '‹'} {t('backHome')}</Text>
        </Pressable>

        <Animated.View entering={FadeInDown.springify().damping(15)}>
          <LinearGradient colors={accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
            <View style={styles.headerShine} pointerEvents="none" />
            <Text style={styles.headerEmblem}>{EMBLEM[gameId] ?? '♠'}</Text>
            <Text style={styles.title} role="heading" aria-level={1}>
              {lang === 'ar' ? title.ar : title.en}
            </Text>
            <Text style={styles.subtitle}>{lang === 'ar' ? title.en : title.ar}</Text>
          </LinearGradient>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).springify().damping(15)}>
          <GameButton label={t('playBots')} icon="🤖" size="lg" onPress={() => setSheet('bots')} />
        </Animated.View>

        <Text style={styles.section}>🌐 {t('online')}</Text>
        <Panel>
          <GameButton
            label={t('hostOnline')}
            variant="accent"
            accent={accent}
            disabled={busy}
            onPress={() => setSheet('host')}
          />
          <View style={styles.divider}>
            <View style={styles.line} />
            <Text style={styles.or}>{t('or')}</Text>
            <View style={styles.line} />
          </View>
          <View style={styles.joinRow}>
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder={t('roomCode')}
              placeholderTextColor={colors.textDim}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={5}
              maxFontSizeMultiplier={1.35}
              style={[styles.codeInput, code.length > 0 && styles.codeTyped]}
              accessibilityLabel={t('roomCode')}
            />
            <GameButton
              label={t('join')}
              style={{ width: 96 }}
              size="sm"
              disabled={code.length !== 5}
              onPress={() => {
                setRelayUrl(relay);
                joinOnlineTable(gameId, name(), code);
                go();
              }}
            />
          </View>
          {busy ? <ActivityIndicator color={colors.gold} style={{ marginTop: 10 }} /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </Panel>

        {/* Server address: an advanced setting (self-hosted relays, testing), folded away by default. */}
        <Pressable
          onPress={() => setAdvanced((a) => !a)}
          style={styles.advancedToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: advanced }}
          hitSlop={8}
        >
          <Text style={styles.advancedText}>
            {advanced ? '▾' : '▸'} {t('advanced')}
          </Text>
        </Pressable>
        {advanced ? (
          <Panel>
            <Text style={styles.label}>{t('relayServer')}</Text>
            <TextInput
              value={relay}
              onChangeText={setRelay}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
              placeholderTextColor={colors.textDim}
              accessibilityLabel={t('relayServer')}
              maxFontSizeMultiplier={1.35}
            />
          </Panel>
        ) : null}
      </ScrollView>

      <MatchSettingsSheet
        visible={sheet !== null}
        mode={sheet ?? 'bots'}
        title={lang === 'ar' ? title.ar : title.en}
        onClose={() => setSheet(null)}
        botLevels={getGameDef(gameId).botLevels}
        onStart={async () => {
          const mode = sheet;
          setSheet(null);
          if (mode === 'bots') {
            startBotTable(gameId, name());
            go();
            return;
          }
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
      >
        {extra}
      </MatchSettingsSheet>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  back: { paddingVertical: 6, alignSelf: 'flex-start' },
  backText: { color: colors.goldSoft, fontSize: 15, fontWeight: '700' },
  header: { borderRadius: radius.xl, padding: 20, marginVertical: 12, minHeight: 120, justifyContent: 'flex-end', overflow: 'hidden', ...shadow },
  headerShine: { position: 'absolute', top: -60, left: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.16)' },
  headerEmblem: { position: 'absolute', end: 16, top: 4, fontSize: 72, color: 'rgba(255,255,255,0.3)', fontWeight: '900' },
  title: { color: '#fff', fontSize: 36, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  subtitle: { color: 'rgba(255,255,255,0.88)', fontSize: 15, fontWeight: '700' },
  section: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 12 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.panelBorder },
  or: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  joinRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  codeInput: {
    backgroundColor: 'rgba(0,0,0,0.25)',
    color: colors.gold,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    textAlign: 'center',
    fontFamily: 'Cairo_700Bold',
    flex: 1,
    minWidth: 0,
  },
  codeTyped: { fontSize: 20, letterSpacing: 6, fontFamily: 'Cairo_800ExtraBold' },
  input: { backgroundColor: 'rgba(0,0,0,0.25)', color: colors.text, borderRadius: radius.md, borderWidth: 1, borderColor: colors.panelBorder, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
  error: { color: colors.danger, marginTop: 8, fontWeight: '700' },
  advancedToggle: { alignSelf: 'flex-start', marginTop: 24, marginBottom: 10, paddingVertical: 6 },
  advancedText: { color: colors.textDim, fontSize: 15, fontWeight: '700' },
  timerRow: { flexDirection: 'row', gap: 6 },
  timerOpt: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center' },
  timerOptOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  timerText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  timerTextOn: { color: colors.ink },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', marginBottom: 8 },
});
