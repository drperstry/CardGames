import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeInUp, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { isRed, RANK_LABEL, rankOf, SUIT_SYMBOL, suitOf, type Card, type Rank, type Suit } from '../engine/cards';
import { getLang } from '../i18n';
import { Text } from './Text';
import { colors, glow } from './theme';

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
  /** Animate the card being dealt in (ms delay), once, when it first appears. */
  dealDelay?: number;
}

const SUIT_NAME_EN: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
// Gulf card-table names.
const SUIT_NAME_AR: Record<Suit, string> = { S: 'سبيت', H: 'هاص', D: 'ديمن', C: 'شيريا' };
const RANK_AR: Partial<Record<Rank, string>> = { A: 'إكة', K: 'شايب', Q: 'بنت', J: 'ولد', T: 'عشرة' };

export function suitName(s: Suit): string {
  return getLang() === 'ar' ? SUIT_NAME_AR[s] : SUIT_NAME_EN[s];
}

export function cardName(card: Card): string {
  const r = rankOf(card);
  const s = suitOf(card);
  if (getLang() === 'ar') return `${RANK_AR[r] ?? RANK_LABEL[r]} ${SUIT_NAME_AR[s]}`;
  return `${RANK_LABEL[r]} of ${SUIT_NAME_EN[s]}`;
}

const COURT = new Set<Rank>(['J', 'Q', 'K']);

function PlayingCardBase({ card, width = 64, selected, disabled, warn, onPress, style, accessibilityLabel, dealDelay }: PlayingCardProps) {
  const entering = dealDelay !== undefined ? FadeInUp.delay(dealDelay).springify().damping(15).stiffness(160) : undefined;
  const height = width * 1.42;
  const r = width * 0.11;
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: withSpring(selected ? -width * 0.32 : 0, { damping: 14, stiffness: 180 }) }],
  }));

  const body = card ? (
    <View style={[{ width, height, borderRadius: r }, styles.cardShadow, selected && glow(colors.gold), disabled && styles.disabled]}>
      <LinearGradient
        colors={[colors.cardFace, colors.cardFace2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.face, { borderRadius: r }, warn && styles.warn, selected && styles.selectedEdge]}
      >
        <Face card={card} width={width} />
      </LinearGradient>
    </View>
  ) : (
    <CardBack width={width} />
  );

  const label = accessibilityLabel ?? (card ? cardName(card) : getLang() === 'ar' ? 'ورقة' : 'Card');
  if (!onPress) {
    return (
      <Animated.View entering={entering} style={[lift, style]} accessible accessibilityLabel={label}>
        {body}
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={entering} style={[lift, style]}>
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} hitSlop={4}>
        {body}
      </Pressable>
    </Animated.View>
  );
}

function Face({ card, width }: { card: Card; width: number }) {
  const rank = rankOf(card);
  const suit = suitOf(card);
  const color = isRed(suit) ? colors.red : colors.black;
  const sym = SUIT_SYMBOL[suit];
  return (
    <>
      <Corner rank={rank} sym={sym} color={color} size={width} />
      <View style={[styles.corner, styles.cornerBottom]}>
        <Corner rank={rank} sym={sym} color={color} size={width} inline />
      </View>
      {COURT.has(rank) ? (
        <LinearGradient
          colors={isRed(suit) ? ['#FDE2E4', '#F7B7BF'] : ['#E2E8F5', '#B9C6E4']}
          style={[styles.court, { width: width * 0.56, height: width * 0.78, borderRadius: width * 0.07 }]}
        >
          <Text style={{ color, fontSize: width * 0.42, fontWeight: '900', lineHeight: width * 0.5 }}>{RANK_LABEL[rank]}</Text>
          <Text style={{ color, fontSize: width * 0.2, lineHeight: width * 0.24 }}>{sym}</Text>
        </LinearGradient>
      ) : rank === 'A' ? (
        <View style={[styles.aceRing, { width: width * 0.62, height: width * 0.62, borderRadius: width * 0.31 }]}>
          <Text style={{ color, fontSize: width * 0.46, lineHeight: width * 0.56 }}>{sym}</Text>
        </View>
      ) : (
        <Text style={{ color, fontSize: width * 0.5, lineHeight: width * 0.6 }}>{sym}</Text>
      )}
    </>
  );
}

function Corner({ rank, sym, color, size, inline }: { rank: Rank; sym: string; color: string; size: number; inline?: boolean }) {
  return (
    <View style={inline ? styles.cornerInner : styles.corner}>
      <Text style={{ color, fontSize: size * 0.26, fontWeight: '900', lineHeight: size * 0.3 }}>{RANK_LABEL[rank]}</Text>
      <Text style={{ color, fontSize: size * 0.2, lineHeight: size * 0.22, marginTop: -size * 0.02 }}>{sym}</Text>
    </View>
  );
}

/** Patterned back: deep red gradient, gold frame, diamond lattice and a star emblem. */
export function CardBack({ width }: { width: number }) {
  const height = width * 1.42;
  const r = width * 0.11;
  const cell = Math.max(6, width * 0.16);
  const cols = Math.ceil(width / cell) + 1;
  const rows = Math.ceil(height / cell) + 1;
  return (
    <View style={[{ width, height, borderRadius: r }, styles.cardShadow]}>
      <LinearGradient colors={[colors.backTop, colors.backBottom]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.back, { borderRadius: r }]}>
        <View style={[styles.backFrame, { borderRadius: r * 0.7, margin: width * 0.06 }]}>
          <View style={styles.lattice} pointerEvents="none">
            {Array.from({ length: rows * cols }).map((_, i) => (
              <View
                key={i}
                style={{
                  position: 'absolute',
                  left: (i % cols) * cell - cell / 2,
                  top: Math.floor(i / cols) * cell - cell / 2,
                  width: cell * 0.5,
                  height: cell * 0.5,
                  borderWidth: 1,
                  borderColor: 'rgba(242, 193, 78, 0.28)',
                  transform: [{ rotate: '45deg' }],
                }}
              />
            ))}
          </View>
          <Text style={{ color: colors.gold, fontSize: width * 0.34 }}>✦</Text>
        </View>
      </LinearGradient>
    </View>
  );
}

export const PlayingCard = memo(PlayingCardBase);

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  face: { flex: 1, borderWidth: 1, borderColor: colors.cardEdge, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  selectedEdge: { borderColor: colors.gold, borderWidth: 2 },
  disabled: { opacity: 0.5 },
  warn: { borderColor: colors.danger, borderWidth: 2.5 },
  corner: { position: 'absolute', top: 2, left: 4, alignItems: 'center' },
  cornerBottom: { top: undefined, left: undefined, bottom: 2, right: 4, transform: [{ rotate: '180deg' }] },
  cornerInner: { alignItems: 'center' },
  court: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  aceRing: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(217, 154, 30, 0.55)', backgroundColor: 'rgba(242, 193, 78, 0.12)' },
  back: { flex: 1, borderWidth: 1, borderColor: '#3A0712', overflow: 'hidden' },
  backFrame: { flex: 1, borderWidth: 1.5, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  lattice: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
});
