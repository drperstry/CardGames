import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useLang } from '../i18n';
import { colors } from '../ui/theme';

export default function RootLayout() {
  // Arabic flips row layouts (menus, buttons, score sheets) right-to-left without an app restart.
  // Table seating is positioned absolutely and stays physical, matching real anticlockwise play.
  const { isRTL } = useLang();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.felt, direction: isRTL ? 'rtl' : 'ltr' }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.felt, direction: isRTL ? 'rtl' : 'ltr' },
            animation: 'fade',
          }}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
