import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useLang } from '../i18n';
import { PageHead } from '../seo/PageHead';
import { pageMetadata, type PageInfo } from '../seo/site';
import { Backdrop } from '../ui/kit';
import { Text } from '../ui/Text';
import { colors, radius } from '../ui/theme';

const NOT_FOUND: PageInfo = { path: '/404', title: 'Page not found | Majlis Cards', description: 'This page does not exist. Play Baloot, Tarneeb, Trix and more on Majlis Cards.', noindex: true };

export default function NotFound() {
  const { t } = useLang();
  return (
    <Backdrop>
      <PageHead page={NOT_FOUND} />
      <View style={styles.body}>
        <Text style={styles.emoji}>🃏</Text>
        <Text style={styles.title} role="heading" aria-level={1}>
          {t('notFoundTitle')}
        </Text>
        <Text style={styles.text}>{t('notFoundBody')}</Text>
        <Link href="/" style={styles.button} accessibilityRole="link">
          <Text style={styles.buttonText}>{t('backHome')}</Text>
        </Link>
      </View>
    </Backdrop>
  );
}

export function generateMetadata() {
  return pageMetadata(NOT_FOUND);
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emoji: { fontSize: 56 },
  title: { color: colors.gold, fontSize: 24, fontWeight: '900', textAlign: 'center' },
  text: { color: colors.text, fontSize: 15, textAlign: 'center', maxWidth: 360 },
  button: { marginTop: 12, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 22, paddingVertical: 10 },
  buttonText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
});
