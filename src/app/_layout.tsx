import {
  Cairo_400Regular,
  Cairo_700Bold,
  Cairo_800ExtraBold,
  Cairo_900Black,
} from '@expo-google-fonts/cairo';
// expo-font's own hook (not the font package's wrapper) so the static web export can inline the fonts.
import { FontDisplay, useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { setFontsReady } from '../ui/Text';
import { colors } from '../ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // Arabic flips row layouts (menus, buttons, score sheets) right-to-left without an app restart.
  // Table seating is positioned absolutely and stays physical, matching real anticlockwise play.
  const { isRTL } = useLang();
  // Web: `swap` paints text at once in a fallback font instead of hiding it until Cairo arrives.
  const [loaded, error] = useFonts({
    Cairo_400Regular: { uri: Cairo_400Regular, display: FontDisplay.SWAP },
    Cairo_700Bold: { uri: Cairo_700Bold, display: FontDisplay.SWAP },
    Cairo_800ExtraBold: { uri: Cairo_800ExtraBold, display: FontDisplay.SWAP },
    Cairo_900Black: { uri: Cairo_900Black, display: FontDisplay.SWAP },
  });
  const ready = loaded || !!error; // on failure, fall back to the system font rather than hang
  if (loaded) setFontsReady(true);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // Web: keep <html lang/dir> in step with the in-app language (screen readers, browser translation).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = isRTL ? 'ar' : 'en';
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
  }, [isRTL]);

  if (!ready) return null;

  return (
    // Plain root view: the app uses no gesture-handler gestures (saves ~270 KB of web JavaScript).
    <View style={{ flex: 1, backgroundColor: colors.bg0, direction: isRTL ? 'rtl' : 'ltr' }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg0, direction: isRTL ? 'rtl' : 'ltr' },
            animation: 'fade',
          }}
        >
          {/* A game in progress isn't dismissed by an edge swipe; Leave (or Android back) asks first. */}
          <Stack.Screen name="table" options={{ gestureEnabled: false }} />
        </Stack>
      </SafeAreaProvider>
    </View>
  );
}
