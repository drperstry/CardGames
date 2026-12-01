import { LinearGradient } from 'expo-linear-gradient';
import { Link, type Href } from 'expo-router';
import { useEffect, type ReactElement } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { updateSettings, useSettings } from '../settings';
import { Backdrop } from '../ui/kit';
import { PlayingCard } from '../ui/PlayingCard';
import { setPlayerName, usePlayerName } from '../ui/profile';
import { Text } from '../ui/Text';
import { PageHead } from '../seo/PageHead';
import { HOME_PAGE, pageMetadata } from '../seo/site';
import { colors, GAME_ACCENTS, radius, shadow } from '../ui/theme';

const GAMES = [
  { id: 'baloot', en: 'Baloot', ar: 'بلوت', players: '4', emblem: '♠♥', ready: true },
  { id: 'tarneeb', en: 'Tarneeb', ar: 'طرنيب', players: '4', emblem: '♣', ready: true },
  { id: 'trix', en: 'Trix', ar: 'تركس', players: '4', emblem: 'K♥', ready: true },
  { id: 'fourhundred', en: '400', ar: 'أربعمية', players: '4', emblem: '♥', ready: true },
  { id: 'basra', en: 'Basra', ar: 'باصرة', players: '2/4', emblem: '7♦', ready: true },
  { id: 'spades', en: 'Spades', ar: 'سبيدز', players: '4', emblem: '♠', ready: true },
  { id: 'hearts', en: 'Hearts', ar: 'هارتس', players: '4', emblem: 'Q♠', ready: true },
  { id: 'hand', en: 'Hand', ar: 'هاند', players: '2–4', emblem: '♦', ready: true },
  { id: 'shayeb', en: 'Shayeb', ar: 'الشايب', players: '4', emblem: '👴', ready: true },
  { id: 'hokm', en: 'Hokm', ar: 'حكم', players: '2/4', emblem: '👑', ready: true },
  { id: 'estimation', en: 'Estimation', ar: 'استميشن', players: '4', emblem: '7', ready: false },
  { id: 'kout', en: 'Kout', ar: 'كوت', players: '4/6', emblem: '🃏', ready: false },
] as const;

export default function Home() {
  const { t, lang, setLang } = useLang();
  const insets = useSafeAreaInsets();
  const name = usePlayerName();
  const { sound } = useSettings();

  return (
    <Backdrop>
      <PageHead page={HOME_PAGE} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28, paddingHorizontal: 18 }}>
        <View style={styles.topRow}>
          <View style={styles.topButtons}>
            <Pressable
              onPress={() => updateSettings({ sound: !sound })}
              style={styles.iconBtn}
              accessibilityRole="switch"
              accessibilityState={{ checked: sound }}
              aria-checked={sound}
              accessibilityLabel={t('soundEffects')}
            >
              <Text style={styles.iconText}>{sound ? '🔊' : '🔇'}</Text>
            </Pressable>
            <Pressable onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={styles.langBtn} accessibilityRole="button">
              <Text style={styles.langText}>{t('language')}</Text>
            </Pressable>
          </View>
        </View>

        <Hero />

        <Text style={styles.title} role="heading" aria-level={1}>
          {t('appName')}
        </Text>
        <Text style={styles.tagline}>{t('tagline')}</Text>

        <View style={styles.nameCard}>
          <Text style={styles.nameEmoji}>👤</Text>
          <TextInput
            value={name}
            onChangeText={setPlayerName}
            placeholder={t('yourName')}
            placeholderTextColor={colors.textDim}
            style={styles.input}
            maxLength={24}
            autoCorrect={false}
            autoComplete="off"
            maxFontSizeMultiplier={1.35}
            accessibilityLabel={t('yourName')}
          />
        </View>

        <Text style={styles.section} role="heading" aria-level={2}>
          {t('games')}
        </Text>
        <View style={styles.grid}>
          {/* Only playable games: store review rejects placeholder ("coming soon") features. */}
          {GAMES.filter((g) => g.ready).map((g, i) => (
            <Animated.View
              key={g.id}
              // Web pages are pre-rendered: start visible so the tiles show (and are indexed) before JavaScript runs.
              entering={Platform.OS === 'web' ? undefined : FadeInDown.delay(70 * i).springify().damping(14)}
              style={styles.gridItem}
            >
              <GameTile
                title={lang === 'ar' ? g.ar : g.en}
                subtitle={lang === 'ar' ? g.en : g.ar}
                emblem={g.emblem}
                players={g.players}
                accent={GAME_ACCENTS[g.id]}
                ready={g.ready}
                soon={t('comingSoon')}
                href={`/${g.id}` as Href}
              />
            </Animated.View>
          ))}
        </View>
        <Link href="/privacy" style={styles.footerLink} accessibilityRole="link">
          <Text style={styles.footerText}>{t('privacyLink')}</Text>
        </Link>
      </ScrollView>
    </Backdrop>
  );
}

/** Four cards gently floating in a fan. */
function Hero() {
  const float = useSharedValue(0);
  useEffect(() => {
    float.value = withRepeat(
      withSequence(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })),
      -1,
    );
  }, [float]);
  const cards = ['AS', 'KH', 'QD', 'JC'] as const;
  return (
    <View style={styles.hero} accessible={false} aria-hidden>
      <View style={styles.heroGlow} />
      {cards.map((c, i) => (
        <HeroCard key={c} card={c} index={i} float={float} />
      ))}
    </View>
  );
}

function HeroCard({ card, index, float }: { card: 'AS' | 'KH' | 'QD' | 'JC'; index: number; float: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: (index - 1.5) * 34 },
      { translateY: Math.abs(index - 1.5) * 10 - float.value * (6 + index * 2) },
      { rotate: `${(index - 1.5) * 12}deg` },
    ],
  }));
  return (
    <Animated.View style={[styles.heroCard, style]}>
      <PlayingCard card={card} width={62} />
    </Animated.View>
  );
}

/** Playable tiles are links (`<a href>` on the web, so search engines can follow them). */
function TileLink({ href, ready, children }: { href: Href; ready: boolean; children: ReactElement }) {
  if (!ready) return children;
  return (
    <Link href={href} asChild>
      {children}
    </Link>
  );
}

function GameTile(props: {
  title: string;
  subtitle: string;
  emblem: string;
  players: string;
  accent: readonly [string, string];
  ready: boolean;
  soon: string;
  /** A real link (crawlable `<a href>` on the web) for playable games. */
  href: Href;
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={anim}>
      <TileLink href={props.href} ready={props.ready}>
        <Pressable
          disabled={!props.ready}
          onPressIn={() => scale.set(withSpring(0.95, { damping: 15, stiffness: 300 }))}
          onPressOut={() => scale.set(withSpring(1, { damping: 10, stiffness: 200 }))}
          accessibilityRole={props.ready ? 'link' : 'button'}
          accessibilityLabel={props.ready ? props.title : `${props.title} — ${props.soon}`}
          accessibilityState={{ disabled: !props.ready }}
        >
          <LinearGradient
            colors={props.ready ? props.accent : ['#3A4A45', '#25332F']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.tile, !props.ready && { opacity: 0.6 }]}
          >
            <Text style={styles.tileEmblem}>{props.emblem}</Text>
            <View style={styles.tileShine} pointerEvents="none" />
            <Text style={styles.tileTitle}>{props.title}</Text>
            <Text style={styles.tileSub}>{props.subtitle}</Text>
            <View style={styles.tileFooter}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>👥 {props.players}</Text>
              </View>
              {props.ready ? <Text style={styles.play}>▶</Text> : <Text style={styles.soon}>{props.soon}</Text>}
            </View>
          </LinearGradient>
        </Pressable>
      </TileLink>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  footerLink: { alignSelf: 'center', marginTop: 24, paddingVertical: 8, paddingHorizontal: 12 },
  footerText: { color: colors.textDim, fontSize: 13, textDecorationLine: 'underline' },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  topButtons: { flexDirection: 'row', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 18 },
  langBtn: { borderWidth: 1, borderColor: colors.panelBorder, backgroundColor: colors.glass, borderRadius: radius.pill, paddingHorizontal: 16, height: 40, justifyContent: 'center' },
  langText: { color: colors.goldSoft, fontWeight: '700' },
  hero: { height: 150, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  heroGlow: { position: 'absolute', width: 220, height: 120, borderRadius: 110, backgroundColor: 'rgba(242, 193, 78, 0.16)' },
  heroCard: { position: 'absolute' },
  title: {
    color: colors.gold,
    fontSize: 40,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(242, 193, 78, 0.45)',
    textShadowRadius: 18,
    textShadowOffset: { width: 0, height: 0 },
  },
  tagline: { color: colors.textDim, fontSize: 15, textAlign: 'center', marginBottom: 20 },
  nameCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.panelBorder, paddingHorizontal: 14 },
  nameEmoji: { fontSize: 20 },
  input: { flex: 1, color: colors.text, paddingVertical: 14, fontSize: 16, fontFamily: 'Cairo_700Bold' },
  section: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 26, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  gridItem: { width: '50%', padding: 6 },
  tile: { borderRadius: radius.xl, padding: 16, minHeight: 150, overflow: 'hidden', ...shadow },
  tileShine: { position: 'absolute', top: -40, left: -40, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.14)' },
  tileEmblem: { position: 'absolute', end: 12, top: 6, fontSize: 46, color: 'rgba(255,255,255,0.28)', fontWeight: '900' },
  tileTitle: { color: '#fff', fontSize: 24, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  tileSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600' },
  tileFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 14 },
  chip: { backgroundColor: 'rgba(0,0,0,0.22)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  play: { color: '#fff', fontSize: 16, fontWeight: '900' },
  soon: { color: '#fff', fontSize: 11, fontWeight: '700', opacity: 0.9 },
});

export function generateMetadata() {
  return pageMetadata(HOME_PAGE);
}
