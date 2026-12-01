import { type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t, useLang, type StringKey } from '../i18n';
import type { MatchRules } from '../net/protocol';
import { updateSettings, useSettings, type BotLevel, type BotSpeed } from '../settings';
import { GameButton } from './kit';
import { Text } from './Text';
import { colors, radius } from './theme';
import { AppModal } from './AppModal';

export const TURN_OPTIONS = [0, 10, 15, 20, 30, 45, 60];
const SPEEDS: { id: BotSpeed; icon: string; key: StringKey }[] = [
  { id: 'fast', icon: '🐇', key: 'speedFast' },
  { id: 'normal', icon: '🚶', key: 'speedNormal' },
  { id: 'slow', icon: '🐢', key: 'speedSlow' },
];
const LEVELS: { id: BotLevel; icon: string; key: StringKey }[] = [
  { id: 'easy', icon: '🙂', key: 'levelEasy' },
  { id: 'normal', icon: '🧠', key: 'levelNormal' },
];

/** Row of selectable chips. */
export function ChipRow<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={String(o.id)}
            onPress={() => onChange(o.id)}
            style={[styles.chip, on && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function formatSeconds(n: number) {
  return n ? `${n}${t('secondsShort')}` : t('noLimit');
}

/**
 * Pre-game sheet: everything that defines this match, chosen just before starting —
 * turn timer, bot speed, and the game's own rules (passed in as `children`).
 */
export function MatchSettingsSheet({
  visible,
  title,
  mode,
  onStart,
  onClose,
  botLevels,
  children,
}: {
  visible: boolean;
  title: string;
  mode: 'bots' | 'host';
  onStart: () => void;
  onClose: () => void;
  /** Show the bot skill picker (games whose bot has levels). */
  botLevels?: boolean;
  children?: ReactNode;
}) {
  useLang();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { turnSeconds, botSpeed, botLevel } = useSettings();
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose} safeEdges={['top']}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('cancel')} />
      <Animated.View entering={SlideInDown.springify().damping(18)} style={[styles.sheet, { paddingBottom: insets.bottom + 16, maxHeight: height - insets.top - 12 }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>⚙️ {t('matchSettings')}</Text>
        <Text style={styles.subtitle}>
          {title} · {mode === 'bots' ? t('playBots') : t('hostOnline')}
        </Text>
        <ScrollView style={{ maxHeight: 460, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
          <Text style={styles.label}>⏱ {t('turnTimer')}</Text>
          <ChipRow
            label={t('turnTimer')}
            options={TURN_OPTIONS.map((n) => ({ id: n, label: formatSeconds(n) }))}
            value={turnSeconds}
            onChange={(n) => updateSettings({ turnSeconds: n })}
          />
          <Text style={styles.hint}>{t('turnTimerHint')}</Text>

          <Text style={styles.label}>🤖 {t('botSpeed')}</Text>
          <ChipRow
            label={t('botSpeed')}
            options={SPEEDS.map((s) => ({ id: s.id, label: `${s.icon} ${t(s.key)}` }))}
            value={botSpeed}
            onChange={(v) => updateSettings({ botSpeed: v })}
          />

          {botLevels && (
            <>
              <Text style={styles.label}>🎓 {t('botLevel')}</Text>
              <ChipRow
                label={t('botLevel')}
                options={LEVELS.map((l) => ({ id: l.id, label: `${l.icon} ${t(l.key)}` }))}
                value={botLevel}
                onChange={(v) => updateSettings({ botLevel: v })}
              />
              <Text style={styles.hint}>{t('botLevelHint')}</Text>
            </>
          )}

          {children}
        </ScrollView>
        <View style={styles.actions}>
          <GameButton label={t('cancel')} variant="ghost" onPress={onClose} style={{ flex: 1 }} />
          <GameButton label={mode === 'bots' ? t('start') : t('openTable')} size="lg" onPress={onStart} style={{ flex: 2 }} />
        </View>
      </Animated.View>
    </AppModal>
  );
}

// ───────────────────────── Read-only summary (in game) ─────────────────────────

const RULE_LABELS: Record<string, StringKey> = {
  turnSeconds: 'turnTimer',
  botSpeed: 'botSpeed',
  botLevel: 'botLevel',
  targetScore: 'ruleTarget',
  kingdoms: 'ruleKingdoms',
  allowCheating: 'ruleCheating',
  allowDoubling: 'ruleDoubling',
  firstLead: 'ruleBuyerLeads',
  kawesh: 'ruleKawesh',
  ashkalRound2: 'ruleAshkal2',
  dealerMustBid: 'ruleDealerMustBid',
  doubleOnFailedThirteen: 'ruleDoubleThirteen',
  variant: 'ruleVariant',
  auction: 'ruleAuction',
  noTrump: 'ruleNoTrump',
  redouble: 'ruleRedouble',
  throwIns: 'ruleThrowIns',
  partners: 'rulePartners',
  restrictHeartLead: 'ruleHeartLead',
  complex: 'ruleTrixComplex',
  fourTwosThrowIn: 'ruleThrowIn',
  forcedDiscard: 'ruleForcedDiscard',
  highBids: 'ruleHighBids',
  reduceFiveSix: 'ruleReduceFiveSix',
  risingMinBid: 'ruleRisingMinBid',
  risingTotal: 'ruleRisingTotal',
  players: 'rulePlayers',
  sevenDiamonds: 'ruleKomi',
  jackDoubleBasra: 'ruleJackDouble',
  allowNil: 'ruleNil',
  bagPenalty: 'ruleBags',
  blindNil: 'ruleBlindNil',
  noPointsFirstTrick: 'rulePointsFirst',
  queenBreaksHearts: 'ruleQueenBreaks',
  moon: 'ruleMoon',
  rounds: 'ruleRounds',
  openMin: 'ruleOpenMin',
  wilds: 'ruleWilds',
  escalate: 'ruleEscalate',
  aceLowOne: 'ruleAceLow',
  dealerRule: 'ruleDealer',
  scoring: 'ruleScoring',
  penaltyLimit: 'rulePenaltyLimit',
  autoPairs: 'ruleAutoPairs',
};

function ruleValue(key: string, v: string | number | boolean): string {
  if (key === 'players') return String(v);
  if (key === 'turnSeconds') return formatSeconds(Number(v));
  if (key === 'botSpeed') return t(SPEEDS.find((s) => s.id === v)?.key ?? 'speedNormal');
  if (key === 'botLevel') return t(LEVELS.find((l) => l.id === v)?.key ?? 'levelNormal');
  if (key === 'highBids') return v === 'pagat' ? t('ruleHighPagat') : t('ruleHighJawaker');
  if (key === 'moon') return v === 'subtractSelf' ? t('ruleMoonSelf') : v === 'choice' ? t('ruleMoonChoice') : t('ruleMoonOthers');
  if (key === 'wilds') return v === 'jokers' ? t('wildsJokers') : t('wildsIndicator');
  if (key === 'dealerRule') return v === 'rotate' ? t('dealerRotate') : t('dealerLoser');
  if (key === 'scoring') return v === 'penalty' ? t('scoringPenalty') : t('scoringPlacement');
  if (key === 'variant') return v === 'egyptian' ? t('variantEgyptian') : t('variantClassic');
  if (key === 'auction') return v === 'oneBid' ? t('auctionOneBid') : t('auctionOpen');
  if (key === 'firstLead') return v === 'declarer' ? t('on') : t('off');
  if (key === 'allowDoubling' && typeof v === 'boolean') return v ? t('on') : t('off');
  if (typeof v === 'boolean') return v ? t('on') : t('off');
  return String(v);
}

/** The host's match settings, shown to everyone at the table. */
export function RulesSummary({ rules }: { rules: MatchRules }) {
  useLang();
  const rows = Object.entries(rules).filter(([k]) => RULE_LABELS[k]);
  return (
    <View>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.ruleRow}>
          <Text style={styles.ruleLabel}>{t(RULE_LABELS[k])}</Text>
          <Text style={[styles.ruleValue, v === false && { color: colors.textDim }]}>{ruleValue(k, v)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.panelBorder, marginBottom: 8 },
  title: { color: colors.gold, fontSize: 22, fontWeight: '900' },
  subtitle: { color: colors.textDim, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: '800', marginTop: 14, marginBottom: 8 },
  hint: { color: colors.textDim, fontSize: 12, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelBorder, backgroundColor: colors.glass },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  chipTextOn: { color: colors.ink },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  ruleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.panelBorder },
  ruleLabel: { color: colors.textDim, fontSize: 14, flex: 1 },
  ruleValue: { color: colors.text, fontSize: 14, fontWeight: '800' },
});
