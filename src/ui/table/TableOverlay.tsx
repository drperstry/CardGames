import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { t, useLang } from '../../i18n';
import type { MatchRules } from '../../net/protocol';
import { GameButton } from '../kit';
import { RulesSummary } from '../MatchSettings';
import { playSound } from '../sound';
import { Text } from '../Text';
import { colors, radius, shadow } from '../theme';
import { clockColor, useTurnProgress } from './shared';
import { AppModal } from '../AppModal';

/**
 * Centre-top turn clock. Big and gold on your turn (red + pulsing in the last 5 s, with a haptic
 * warning); small and quiet while others think. Shows a notice if time ran out on your turn.
 */
export function TurnClockBadge({ myTurn, timedOutAt }: { myTurn: boolean; timedOutAt: number | null }) {
  useLang();
  const insets = useSafeAreaInsets();
  const progress = useTurnProgress();
  const pulse = useSharedValue(1);
  const warned = useRef(false);
  const urgent = !!progress && myTurn && progress.secondsLeft <= 5;

  useEffect(() => {
    if (urgent && !warned.current) {
      warned.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      playSound('turn');
    }
    if (!myTurn) warned.current = false;
    pulse.value = urgent ? withRepeat(withSequence(withTiming(1.12, { duration: 300 }), withTiming(1, { duration: 300 })), -1) : withTiming(1);
  }, [urgent, myTurn, pulse]);

  // The host tells us when it played for us; show a short notice.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const showNotice = timedOutAt !== null && dismissed !== timedOutAt;
  useEffect(() => {
    if (timedOutAt === null) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    const h = setTimeout(() => setDismissed(timedOutAt), 2800);
    return () => clearTimeout(h);
  }, [timedOutAt]);

  const anim = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <>
      {progress && myTurn ? (
        <Animated.View
          style={[styles.clock, { bottom: 262 + insets.bottom }, urgent && styles.clockUrgent, anim]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${progress.secondsLeft} ${t('secondsLeft')}`}
        >
          <Text style={[styles.clockText, urgent && { color: '#fff' }]}>
            ⏱ {progress.secondsLeft}
            {urgent ? `  ${t('hurry')}` : ''}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${progress.fraction * 100}%`, backgroundColor: urgent ? '#fff' : clockColor(progress.fraction) }]} />
          </View>
        </Animated.View>
      ) : null}
      {showNotice ? (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={[styles.notice, { bottom: 312 + insets.bottom }]} pointerEvents="none">
          <Text style={styles.noticeText}>⌛ {t('timeUp')}</Text>
        </Animated.View>
      ) : null}
    </>
  );
}

/** ⚙️ button that shows the match settings everyone is playing with. */
export function RulesButton({ rules }: { rules: MatchRules | null }) {
  useLang();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  if (!rules) return null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.fab, { top: 104 + insets.top }]} accessibilityRole="button" accessibilityLabel={t('matchSettings')}>
        <Text style={styles.fabText}>⚙️</Text>
      </Pressable>
      <AppModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.card} onPress={() => {}}>
            <Text style={styles.title}>⚙️ {t('matchSettings')}</Text>
            <RulesSummary rules={rules} />
            <GameButton label={t('done')} onPress={() => setOpen(false)} style={{ marginTop: 16 }} />
          </Pressable>
        </Pressable>
      </AppModal>
    </>
  );
}

const styles = StyleSheet.create({
  clock: { position: 'absolute', bottom: 262, alignSelf: 'center', backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 14, paddingTop: 2, paddingBottom: 6, alignItems: 'center', minWidth: 92, ...shadow },
  clockUrgent: { backgroundColor: colors.danger },
  clockText: { color: colors.ink, fontWeight: '900', fontSize: 16, fontVariant: ['tabular-nums'] },
  track: { width: 70, height: 4, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.25)', overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  notice: { position: 'absolute', bottom: 312, alignSelf: 'center', backgroundColor: colors.danger, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 6, ...shadow },
  noticeText: { color: '#fff', fontWeight: '800' },
  fab: { position: 'absolute', left: 14, top: 104, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center', ...shadow },
  fabText: { fontSize: 19 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: colors.bg1, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  title: { color: colors.gold, fontSize: 20, fontWeight: '900', marginBottom: 8 },
});
