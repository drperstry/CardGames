import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Animated, { FadeInUp, FadeOut } from 'react-native-reanimated';
import { t, type StringKey } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { colors, radius, shadow } from '../theme';

/**
 * Table banter: preset phrases and emoji only (no free text), so it works across languages and
 * needs no moderation. Sent as protocol `emote` messages; the host relays them to everyone.
 */
const PHRASES: { id: string; key: StringKey }[] = [
  { id: 'yalla', key: 'emoteYalla' },
  { id: 'nice', key: 'emoteNice' },
  { id: 'unlucky', key: 'emoteUnlucky' },
  { id: 'think', key: 'emoteThink' },
  { id: 'thanks', key: 'emoteThanks' },
  { id: 'gg', key: 'emoteGG' },
];
const EMOJI = ['😂', '🔥', '👏', '🤔', '😎', '🙏', '😤', '☕'];
const SHOW_MS = 3500;

export function emoteText(id: string): string {
  const p = PHRASES.find((x) => x.id === id);
  if (p) return t(p.key);
  return EMOJI.includes(id) ? id : '';
}

export interface QuickChatProps {
  emotes: { seat: number; id: string; at: number }[];
  seats: SeatInfo[];
  mySeat: number | null;
  onEmote: (id: string) => void;
}

export function QuickChat({ emotes, seats, mySeat, onEmote }: QuickChatProps) {
  // Floating pieces sit below the score bar, which starts under the status bar / Dynamic Island.
  const { top } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const recent = emotes.filter((e) => now - e.at < SHOW_MS && emoteText(e.id));
  // A newly arrived emote is newer than `now`, so it counts as recent until the next tick.
  const hasRecent = recent.length > 0;

  // Tick only while something is on screen.
  useEffect(() => {
    if (!hasRecent) return;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [hasRecent, emotes]);

  const send = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    onEmote(id);
    setOpen(false);
  };

  return (
    <>
      <View style={[styles.bubbles, { top: 210 + top }]} pointerEvents="none">
        {recent.slice(-3).map((e) => (
          <Animated.View key={`${e.seat}-${e.at}`} entering={FadeInUp} exiting={FadeOut} style={[styles.bubble, e.seat === mySeat && styles.mine]}>
            <Text style={styles.bubbleName}>{seats[e.seat]?.name || `#${e.seat + 1}`}</Text>
            <Text style={styles.bubbleText}>{emoteText(e.id)}</Text>
          </Animated.View>
        ))}
      </View>

      {open ? (
        <Animated.View entering={FadeInUp} style={[styles.panel, { top: 156 + top }]}>
          <View style={styles.row}>
            {EMOJI.map((e) => (
              <Pressable key={e} onPress={() => send(e)} style={styles.emoji} accessibilityRole="button" accessibilityLabel={e}>
                <Text style={styles.emojiText}>{e}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            {PHRASES.map((p) => (
              <Pressable key={p.id} onPress={() => send(p.id)} style={styles.phrase} accessibilityRole="button">
                <Text style={styles.phraseText}>{t(p.key)}</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}

      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.fab, { top: 104 + top }, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel={t('quickChat')}
      >
        <Text style={styles.fabText}>{open ? '✕' : '💬'}</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  bubbles: { position: 'absolute', top: 210, alignSelf: 'center', alignItems: 'center', gap: 6 },
  bubble: { backgroundColor: colors.cardFace, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center', ...shadow },
  mine: { backgroundColor: colors.goldSoft },
  bubbleName: { color: '#55606A', fontSize: 11, fontWeight: '700' },
  bubbleText: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  fab: { position: 'absolute', right: 14, top: 104, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center', ...shadow },
  fabText: { fontSize: 20, color: colors.text },
  panel: { position: 'absolute', right: 12, left: 12, top: 156, backgroundColor: colors.feltDark, borderRadius: radius.lg, padding: 10, gap: 8, borderWidth: 1, borderColor: colors.panelBorder, ...shadow },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  emoji: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.panel },
  emojiText: { fontSize: 22 },
  phrase: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  phraseText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
});
