import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang, type StringKey } from '../i18n';
import { PageHead } from '../seo/PageHead';
import { pageMetadata, PRIVACY_PAGE } from '../seo/site';
import { Backdrop } from '../ui/kit';
import { Text } from '../ui/Text';
import { colors, radius } from '../ui/theme';

const SECTIONS: [StringKey, StringKey][] = [
  ['privacyH1', 'privacyP1'],
  ['privacyH2', 'privacyP2'],
  ['privacyH3', 'privacyP3'],
  ['privacyH4', 'privacyP4'],
  ['privacyH5', 'privacyP5'],
  ['privacyH6', 'privacyP6'],
  ['privacyH7', 'privacyP7'],
];

/** Privacy policy (required by the App Store and Google Play; also public on the website). */
export default function PrivacyScreen() {
  const { t } = useLang();
  const insets = useSafeAreaInsets();
  return (
    <Backdrop>
      <PageHead page={PRIVACY_PAGE} />
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          style={styles.back}
          hitSlop={8}
        >
          <Text style={styles.backText}>‹ {t('backHome')}</Text>
        </Pressable>
        <Text style={styles.title} role="heading" aria-level={1}>
          {t('privacyTitle')}
        </Text>
        <Text style={styles.updated}>{t('privacyUpdated')}</Text>
        {SECTIONS.map(([h, p]) => (
          <View key={h} style={styles.section}>
            <Text style={styles.h2} role="heading" aria-level={2}>
              {t(h)}
            </Text>
            <Text style={styles.p}>{t(p)}</Text>
          </View>
        ))}
      </ScrollView>
    </Backdrop>
  );
}

export function generateMetadata() {
  return pageMetadata(PRIVACY_PAGE);
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  back: { alignSelf: 'flex-start', marginBottom: 8 },
  backText: { color: colors.goldSoft, fontSize: 15, fontWeight: '700' },
  title: { color: colors.gold, fontSize: 28, fontWeight: '900' },
  updated: { color: colors.textDim, fontSize: 13, marginBottom: 12 },
  section: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14, marginTop: 10 },
  h2: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 6 },
  p: { color: colors.text, fontSize: 15, lineHeight: 24 },
});
