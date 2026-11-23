import { memo } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { isRed, RANK_LABEL, rankOf, SUIT_SYMBOL, suitOf, type Card } from '../engine/cards';
import { colors, shadow } from './theme';

export interface PlayingCardProps {
  card?: Card; // undefined → face down
  width?: number;
  selected?: boolean;
  disabled?: boolean;
  /** Tappable but marked (e.g. a card that would break the rules). */
  warn?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' } as const;

function PlayingCardBase({ card, width = 64, selected, disabled, warn, onPress, style, accessibilityLabel }: PlayingCardProps) {
  const height = width * 1.42;
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: withSpring(selected ? -width * 0.32 : 0, { damping: 14, stiffness: 180 }) }],
  }));

  const body = card ? (
    <View style={[styles.face, { width, height, borderRadius: width * 0.12 }, disabled && styles.disabled, warn && styles.warn]}>
      <Corner card={card} size={width} />
      <Text style={[styles.center, { fontSize: width * 0.55, color: isRed(suitOf(card)) ? colors.red : colors.black }]}>
        {SUIT_SYMBOL[suitOf(card)]}
      </Text>
      <View style={styles.bottomCorner}>
        <Corner card={card} size={width} />
      </View>
    </View>
  ) : (
    <View style={[styles.back, { width, height, borderRadius: width * 0.12 }]}>
      <View style={[styles.backInner, { borderRadius: width * 0.08 }]}>
        <Text style={[styles.backMotif, { fontSize: width * 0.34 }]}>✦</Text>
      </View>
    </View>
  );

  const label = accessibilityLabel ?? (card ? `${RANK_LABEL[rankOf(card)]} of ${SUIT_NAME[suitOf(card)]}` : 'Card');
  if (!onPress) {
    return (
      <Animated.View style={[lift, style]} accessible accessibilityLabel={label}>
        {body}
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[lift, style]}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, selected }}
        hitSlop={4}
      >
        {body}
      </Pressable>
    </Animated.View>
  );
}

function Corner({ card, size }: { card: Card; size: number }) {
  const color = isRed(suitOf(card)) ? colors.red : colors.black;
  return (
    <View style={styles.corner}>
      <Text style={[styles.rank, { fontSize: size * 0.27, color }]}>{RANK_LABEL[rankOf(card)]}</Text>
      <Text style={{ fontSize: size * 0.22, color, marginTop: -size * 0.05 }}>{SUIT_SYMBOL[suitOf(card)]}</Text>
    </View>
  );
}

export const PlayingCard = memo(PlayingCardBase);

const styles = StyleSheet.create({
  face: {
    backgroundColor: colors.cardFace,
    borderWidth: 1,
    borderColor: colors.cardEdge,
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadow,
  },
  disabled: { opacity: 0.55 },
  warn: { opacity: 0.72, borderColor: colors.danger, borderWidth: 2 },
  corner: { position: 'absolute', top: 3, left: 5, alignItems: 'center' },
  bottomCorner: { position: 'absolute', bottom: 0, right: 0, width: '100%', height: '100%', transform: [{ rotate: '180deg' }] },
  rank: { fontWeight: '800' },
  center: { fontWeight: '400' },
  back: { backgroundColor: '#7A1E2C', padding: 4, borderWidth: 1, borderColor: '#4A0F19', ...shadow },
  backInner: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#8E2535',
  },
  backMotif: { color: colors.gold },
});
