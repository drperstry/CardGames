import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { getLang, useLang } from '../i18n';
import { leaveTable, startHostedGame, useTable } from '../net/tableStore';
import { TABLE_VIEWS } from '../ui/tables';
import { Avatar, Backdrop, GameButton } from '../ui/kit';
import type { ReactNode } from 'react';
import { useCountdown } from '../ui/table/shared';
import { QuickChat } from '../ui/table/QuickChat';
import { useTableSounds } from '../ui/sound';
import { colors, radius } from '../ui/theme';

export default function TableScreen() {
  const { t } = useLang();
  const { table, snap } = useTable();
  const secondsLeft = useCountdown(snap?.turnEndsAt ?? null);
  // Bots are named by the host; show them in the viewer's language.
  const seats = (snap?.seats ?? []).map((s) => (s.kind === 'bot' ? { ...s, name: `${t('bot')} ${localDigits(s.seat + 1)}` } : s));
  useTableSounds(snap?.view ?? null, snap?.seat ?? null);

  const leave = () => {
    leaveTable();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (!table || !snap) {
    return (
      <Center>
        <Text style={styles.dim}>{t('connectionClosed')}</Text>
        <Btn label={t('backHome')} onPress={leave} />
      </Center>
    );
  }

  if (snap.status === 'error' || snap.status === 'closed') {
    return (
      <Center>
        <Text style={styles.dim}>{snap.error ?? t('connectionClosed')}</Text>
        <Btn label={t('backHome')} onPress={leave} />
      </Center>
    );
  }

  // Host waiting room before the game starts.
  if (table.kind === 'host' && !table.started) {
    return (
      <Center>
        {table.roomCode ? (
          <>
            <Text style={styles.dim}>{t('shareCode')}</Text>
            <Text style={styles.code} selectable>
              {table.roomCode}
            </Text>
          </>
        ) : (
          <ActivityIndicator color={colors.gold} />
        )}
        <View style={styles.seats}>
          {seats.map((s) => {
            const mine = s.seat % 2 === (snap.seat ?? 0) % 2;
            return (
              <View key={s.seat} style={styles.seatRow}>
                <Avatar seat={s.seat} name={s.name} bot={s.kind !== 'human'} size={34} />
                <Text style={[styles.seatLine, s.kind !== 'human' && { color: colors.textDim }]} numberOfLines={1}>
                  {s.kind === 'human' ? s.name : t('waitingSeat')}
                </Text>
                <View style={[styles.teamTag, { backgroundColor: mine ? colors.us : colors.them }]}>
                  <Text style={styles.teamTagText}>{mine ? t('us') : t('them')}</Text>
                </View>
              </View>
            );
          })}
        </View>
        <Text style={styles.dim}>{t('emptySeatsBots')}</Text>
        <Btn label={t('start')} onPress={startHostedGame} />
        <Btn label={t('leave')} onPress={leave} secondary />
      </Center>
    );
  }

  // When joining, the host decides the game.
  const GameTable = TABLE_VIEWS[snap.gameId ?? table.gameId];
  if (!GameTable) {
    return (
      <Center>
        <Text style={styles.dim}>{t('updateRequired')}</Text>
        <Btn label={t('backHome')} onPress={leave} />
      </Center>
    );
  }

  if (!snap.view) {
    return (
      <Center>
        <ActivityIndicator color={colors.gold} />
        <Text style={styles.dim}>{snap.status === 'connecting' ? t('connecting') : t('waiting')}</Text>
        <Btn label={t('leave')} onPress={leave} secondary />
      </Center>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <GameTable view={snap.view} seats={seats} onAction={(a: unknown) => table.client.act(a)} onLeave={leave} />
      <QuickChat emotes={snap.emotes} seats={seats} mySeat={snap.seat} onEmote={(id) => table.client.emote(id)} />
      {secondsLeft !== null && snap.status === 'seated' ? (
        <View
          style={[styles.clock, snap.pending.includes(snap.seat ?? -1) && styles.clockMine, secondsLeft <= 5 && styles.clockUrgent]}
          pointerEvents="none"
          accessibilityLabel={`${secondsLeft} ${t('secondsLeft')}`}
        >
          <Text style={styles.clockText}>⏱ {secondsLeft}</Text>
        </View>
      ) : null}
      {snap.status === 'reconnecting' ? (
        <View style={styles.reconnecting} pointerEvents="box-none">
          <ActivityIndicator color={colors.ink} />
          <Text style={styles.reconnectingText}>
            {t('reconnecting')} ({snap.attempts})
          </Text>
          <Pressable onPress={() => table.client.reconnectNow()} accessibilityRole="button">
            <Text style={styles.reconnectNow}>{t('retryNow')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Center({ children }: { children: ReactNode }) {
  return (
    <Backdrop>
      <View style={styles.center}>{children}</View>
    </Backdrop>
  );
}

function Btn({ label, onPress, secondary }: { label: string; onPress: () => void; secondary?: boolean }) {
  return <GameButton label={label} onPress={onPress} variant={secondary ? 'ghost' : 'gold'} size="lg" style={{ minWidth: 240 }} />;
}

/** Arabic-Indic digits in Arabic, Western digits otherwise. */
function localDigits(n: number) {
  return getLang() === 'ar' ? String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]) : String(n);
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  dim: { color: colors.textDim, fontSize: 15, textAlign: 'center' },
  code: { color: colors.gold, fontSize: 46, fontWeight: '900', letterSpacing: 8 },
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  teamTag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
  teamTagText: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  seats: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14, minWidth: 240, gap: 6 },
  seatLine: { flex: 1,  color: colors.text, fontSize: 16 },
  btn: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 32, minWidth: 220, alignItems: 'center' },
  btnSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.panelBorder },
  btnText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  clock: { position: 'absolute', top: 54, left: 14, backgroundColor: colors.panel, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: colors.panelBorder },
  clockMine: { backgroundColor: colors.gold, borderColor: colors.gold },
  clockUrgent: { backgroundColor: colors.danger, borderColor: colors.danger },
  clockText: { color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  reconnecting: { position: 'absolute', top: 60, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  reconnectingText: { color: colors.ink, fontWeight: '800' },
  reconnectNow: { color: colors.ink, textDecorationLine: 'underline', fontWeight: '700' },
});
