import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { PlayingCard } from '../ui/PlayingCard';
import { setPlayerName, usePlayerName } from '../ui/profile';
import { updateSettings, useSettings } from '../settings';
import { colors, radius, shadow } from '../ui/theme';

const GAMES = [
  { id: 'baloot', en: 'Baloot', ar: 'بلوت', players: '4', ready: true },
  { id: 'tarneeb', en: 'Tarneeb', ar: 'طرنيب', players: '4', ready: true },
  { id: 'trix', en: 'Trix', ar: 'تركس', players: '4', ready: true },
  { id: 'hand', en: 'Hand', ar: 'هاند', players: '2–6', ready: false },
  { id: 'estimation', en: 'Estimation', ar: 'استميشن', players: '4', ready: false },
  { id: 'kout', en: 'Kout', ar: 'كوت بو ستة', players: '4/6', ready: false },
] as const;

export default function Home() {
  const { t, lang, setLang, isRTL } = useLang();
  const insets = useSafeAreaInsets();
  const name = usePlayerName();
  const { sound } = useSettings();

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
      <View style={styles.topRow}>
        <View style={styles.fan}>
          {(['AS', 'KH', 'QD', 'JC'] as const).map((c, i) => (
            <PlayingCard key={c} card={c} width={34} style={{ marginLeft: i ? -16 : 0, transform: [{ rotate: `${(i - 1.5) * 9}deg` }] }} />
          ))}
        </View>
        <View style={styles.topButtons}>
        <Pressable
          onPress={() => updateSettings({ sound: !sound })}
          style={styles.langBtn}
          accessibilityRole="switch"
          accessibilityState={{ checked: sound }}
          accessibilityLabel={t('soundEffects')}
        >
          <Text style={styles.langText}>{sound ? '🔊' : '🔇'}</Text>
        </Pressable>
        <Pressable onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={styles.langBtn} accessibilityRole="button">
          <Text style={styles.langText}>{t('language')}</Text>
        </Pressable>
        </View>
      </View>

      <Text style={styles.title}>{t('appName')}</Text>
      <Text style={styles.tagline}>{t('tagline')}</Text>

      <Text style={styles.label}>{t('yourName')}</Text>
      <TextInput
        value={name}
        onChangeText={setPlayerName}
        placeholder={t('yourName')}
        placeholderTextColor={colors.textDim}
        style={[styles.input, isRTL && { textAlign: 'right' }]}
        maxLength={24}
        autoCorrect={false}
      />

      <Text style={styles.section}>{t('games')}</Text>
      <View style={styles.grid}>
        {GAMES.map((g, i) => (
          <Animated.View key={g.id} entering={FadeInDown.delay(60 * i).springify()} style={styles.gridItem}>
            <Pressable
              disabled={!g.ready}
              onPress={() => router.push(`/${g.id}` as never)}
              style={({ pressed }) => [styles.gameCard, !g.ready && styles.gameCardDisabled, pressed && { transform: [{ scale: 0.97 }] }]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !g.ready }}
            >
              <Text style={styles.gameName}>{lang === 'ar' ? g.ar : g.en}</Text>
              <Text style={styles.gameSub}>{lang === 'ar' ? g.en : g.ar}</Text>
              <Text style={styles.gameMeta}>{g.ready ? `👥 ${g.players}` : t('comingSoon')}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topButtons: { flexDirection: 'row', gap: 8 },
  fan: { flexDirection: 'row', paddingVertical: 8 },
  langBtn: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6 },
  langText: { color: colors.goldSoft, fontWeight: '700' },
  title: { color: colors.gold, fontSize: 36, fontWeight: '900', marginTop: 16, textAlign: 'center' },
  tagline: { color: colors.textDim, fontSize: 15, textAlign: 'center', marginTop: 4, marginBottom: 24 },
  label: { color: colors.textDim, fontSize: 13, marginBottom: 6 },
  input: { backgroundColor: colors.panel, color: colors.text, borderRadius: radius.md, borderWidth: 1, borderColor: colors.panelBorder, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  section: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 28, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  gridItem: { width: '50%', padding: 6 },
  gameCard: { backgroundColor: colors.feltLight, borderRadius: radius.lg, padding: 16, minHeight: 112, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  gameCardDisabled: { opacity: 0.5 },
  gameName: { color: colors.goldSoft, fontSize: 22, fontWeight: '900' },
  gameSub: { color: colors.textDim, fontSize: 14, marginTop: 2 },
  gameMeta: { color: colors.text, fontSize: 13, marginTop: 'auto', paddingTop: 12 },
});
