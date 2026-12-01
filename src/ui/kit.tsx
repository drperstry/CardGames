import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View, type StyleProp, type SwitchProps, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Text } from './Text';
import { colors, glow, gradients, radius, SEAT_COLORS, shadow } from './theme';

// ───────────────────────── Backdrop ─────────────────────────

const WATERMARK = ['♠', '♥', '♦', '♣'];

/** Full-screen gradient with a faint, tiled suit pattern. */
export function Backdrop({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.fill, style]}>
      <LinearGradient colors={gradients.screen} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* Decoration only: hidden from screen readers and search engines. */}
      <View style={styles.watermark} pointerEvents="none" aria-hidden>
        {Array.from({ length: 48 }).map((_, i) => (
          <Text key={i} style={[styles.mark, { transform: [{ rotate: `${(i % 5) * 9 - 18}deg` }] }]}>
            {WATERMARK[i % 4]}
          </Text>
        ))}
      </View>
      {children}
    </View>
  );
}

// ───────────────────────── Buttons ─────────────────────────

export interface GameButtonProps {
  label: string;
  onPress: () => void;
  icon?: string;
  variant?: 'gold' | 'ghost' | 'danger' | 'accent';
  accent?: readonly [string, string];
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Chunky, springy button used for every primary action. */
export function GameButton({ label, onPress, icon, variant = 'gold', accent, disabled, size = 'md', style, accessibilityLabel }: GameButtonProps) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const pad = size === 'lg' ? 16 : size === 'sm' ? 8 : 12;
  const font = size === 'lg' ? 18 : size === 'sm' ? 14 : 16;
  const grad = variant === 'danger' ? gradients.danger : variant === 'accent' && accent ? accent : gradients.gold;
  const ghost = variant === 'ghost';
  return (
    <Animated.View style={[anim, style, disabled && { opacity: 0.45 }]}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        onPressIn={() => scale.set(withSpring(0.94, { damping: 14, stiffness: 300 }))}
        onPressOut={() => scale.set(withSpring(1, { damping: 10, stiffness: 220 }))}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
      >
        {ghost ? (
          <View style={[styles.btn, styles.ghost, { paddingVertical: pad }]}>
            <Text style={[styles.btnText, { color: colors.text, fontSize: font }]}>
              {icon ? `${icon}  ` : ''}
              {label}
            </Text>
          </View>
        ) : (
          <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.btn, { paddingVertical: pad }, shadow]}>
            <View style={styles.shine} pointerEvents="none" />
            <Text style={[styles.btnText, { fontSize: font, color: variant === 'danger' ? '#fff' : colors.ink }]}>
              {icon ? `${icon}  ` : ''}
              {label}
            </Text>
          </LinearGradient>
        )}
      </Pressable>
    </Animated.View>
  );
}

// ───────────────────────── Avatar ─────────────────────────

/** Round gradient avatar; bots show 🤖. A pulsing ring marks the player whose turn it is. */
export function Avatar({ seat, name, bot, active, size = 46 }: { seat: number; name: string; bot?: boolean; active?: boolean; size?: number }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (active) {
      pulse.value = withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 700 })), -1);
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(0, { duration: 200 });
    }
  }, [active, pulse]);
  const ring = useAnimatedStyle(() => ({
    opacity: active ? 0.35 + pulse.value * 0.65 : 0,
    transform: [{ scale: 1 + pulse.value * 0.18 }],
  }));
  const [c1, c2] = SEAT_COLORS[seat % SEAT_COLORS.length];
  const initial = (name || '?').trim().slice(0, 1).toUpperCase();
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[{ position: 'absolute', width: size + 10, height: size + 10, borderRadius: (size + 10) / 2, borderWidth: 3, borderColor: colors.turnGlow }, glow(colors.turnGlow), ring]}
        pointerEvents="none"
      />
      <LinearGradient colors={[c1, c2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.avatarText, { fontSize: size * 0.42 }]}>{bot ? '🤖' : initial}</Text>
      </LinearGradient>
    </View>
  );
}

// ───────────────────────── Panel ─────────────────────────

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg0, overflow: 'hidden' },
  watermark: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', alignContent: 'space-around', opacity: 0.045 },
  mark: { fontSize: 46, color: '#FFFFFF', width: '16%', textAlign: 'center' },
  btn: { borderRadius: radius.pill, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ghost: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.panelBorder },
  shine: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%', backgroundColor: 'rgba(255,255,255,0.18)' },
  btnText: { fontWeight: '800' },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.65)', ...shadow },
  avatarText: { color: '#fff', fontWeight: '900' },
  confetti: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  panel: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.panelBorder, padding: 14 },
});

// ───────────────────────── Celebration ─────────────────────────

const CONFETTI = ['🎉', '✨', '♠️', '♥️', '♦️', '♣️', '⭐', '🃏'];

/** Falling confetti for a win. Purely decorative and ignores touches. */
export function Confetti({ count = 26 }: { count?: number }) {
  // Deterministic layout per mount (no Math.random in render).
  const pieces = Array.from({ length: count }, (_, i) => ({
    left: ((i * 37) % 100) / 100,
    delay: (i * 97) % 900,
    duration: 1800 + ((i * 53) % 1400),
    spin: ((i * 71) % 2 ? 1 : -1) * (180 + ((i * 29) % 360)),
    emoji: CONFETTI[i % CONFETTI.length],
    size: 16 + ((i * 13) % 14),
  }));
  return (
    <View style={styles.confetti} pointerEvents="none">
      {pieces.map((p, i) => (
        <ConfettiPiece key={i} {...p} />
      ))}
    </View>
  );
}

function ConfettiPiece({ left, delay, duration, spin, emoji, size }: { left: number; delay: number; duration: number; spin: number; emoji: string; size: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    const h = setTimeout(() => {
      t.value = withRepeat(withTiming(1, { duration, easing: Easing.in(Easing.quad) }), 2, false);
    }, delay);
    return () => clearTimeout(h);
  }, [t, delay, duration]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value > 0.92 ? (1 - t.value) * 12 : t.value > 0 ? 1 : 0,
    transform: [{ translateY: -60 + t.value * 900 }, { translateX: Math.sin(t.value * 6) * 18 }, { rotate: `${t.value * spin}deg` }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: `${left * 100}%`, top: 0 }, style]}>
      <Text style={{ fontSize: size }}>{emoji}</Text>
    </Animated.View>
  );
}

// ───────────────────────── Toggle ─────────────────────────

/** On/off switch in the app's colours. react-native-web's Switch breaks under RTL, so it stays LTR there. */
export function Switcher(props: SwitchProps) {
  return (
    <View style={Platform.OS === 'web' ? { direction: 'ltr' } : undefined}>
      <Switch trackColor={{ true: colors.gold, false: '#33463F' }} thumbColor={colors.cardFace} {...props} />
    </View>
  );
}
