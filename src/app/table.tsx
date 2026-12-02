import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePreventRemove } from 'expo-router';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../ui/Text';
import { getLang, useLang } from '../i18n';
import { hasActiveTable, kickSeat, leaveTable, sitAt, startHostedGame, swapSeats, useTable } from '../net/tableStore';
import { TABLE_VIEWS } from '../ui/tables';
import { hasTeams } from '../games/registry';
import { Avatar, Backdrop, GameButton } from '../ui/kit';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TurnClockContext } from '../ui/table/shared';
import { RulesButton, TurnClockBadge } from '../ui/table/TableOverlay';
import { QuickChat } from '../ui/table/QuickChat';
import { useTableSounds } from '../ui/sound';
import { colors, radius } from '../ui/theme';
import { PageHead } from '../seo/PageHead';
import { pageMetadata, TABLE_PAGE } from '../seo/site';

/** Mounted table screens (React may mount twice in development). */
let tableMounts = 0;

export default function TableScreen() {
  const { t } = useLang();
  const { table } = useTable();
  // Back swipe / Android back / browser back must not leave a game running (bots playing on, a hosted
  // room left open for the other players). Native: confirm first. Everywhere: close it on unmount.
  const disableRef = useRef<() => void>(() => {});
  const disablePrevention = usePreventRemove(Platform.OS !== 'web' && table !== null, ({ repeat }) => {
    const leaveNow = () => {
      leaveTable();
      disableRef.current();
      repeat();
    };
    if (!hasActiveTable()) return leaveNow(); // our own Leave button already closed the table
    Alert.alert(t('leaveConfirmTitle'), t('leaveConfirmBody'), [
      { text: t('stay'), style: 'cancel' },
      { text: t('leave'), style: 'destructive', onPress: leaveNow },
    ]);
  });
  useEffect(() => {
    disableRef.current = disablePrevention;
  }, [disablePrevention]);
  useEffect(() => {
    tableMounts++;
    return () => {
      tableMounts--;
      setTimeout(() => {
        if (tableMounts === 0) leaveTable();
      }, 0);
    };
  }, []);
  return (
    <>
      <PageHead page={TABLE_PAGE} />
      <TableContent />
    </>
  );
}

function TableContent() {
  const { t } = useLang();
  const insets = useSafeAreaInsets();
  const { table, snap } = useTable();
  // Bots are named by the host; show them in the viewer's language.
  const seats = (snap?.seats ?? []).map((s) => (s.kind === 'bot' ? { ...s, name: `${t('bot')} ${localDigits(s.seat + 1)}` } : s));
  useTableSounds(snap?.view ?? null, snap?.seat ?? null);
  // The "room closed" notice shows for a few seconds, then gets out of the way.
  const relayClosed = table?.relay?.status === 'closed' && table.kind === 'host';
  const [closedSeen, setClosedSeen] = useState(false);
  useEffect(() => {
    if (!relayClosed) return;
    const h = setTimeout(() => setClosedSeen(true), 6000);
    return () => clearTimeout(h);
  }, [relayClosed]);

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
        <Text style={styles.dim}>
          {snap.errorCode === 'kicked'
            ? t('kickedOut')
            : snap.errorCode === 'host-left'
              ? t('hostLeftRoom')
              : snap.errorCode === 'not-found'
                ? t('roomNotFound')
                : snap.errorCode === 'full'
                  ? t('roomFull')
                  : (snap.error ?? t('connectionClosed'))}
        </Text>
        <Btn label={t('backHome')} onPress={leave} />
      </Center>
    );
  }

  // Waiting room before the game starts (host, and players who joined).
  const isHost = table.kind === 'host';
  if ((isHost && !table.started) || (table.kind === 'join' && !snap.started && snap.seat !== null)) {
    const me = snap.seat ?? 0;
    // Trix is every player for themselves unless the partners variant is on.
    const gameId = snap.gameId ?? table.gameId;
    const teams = hasTeams(gameId, snap.rules);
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
            const mine = s.seat % 2 === me % 2;
            const isMe = s.seat === me;
            const human = s.kind === 'human';
            return (
              <SeatRow key={s.seat} highlight={isMe} onPress={human ? undefined : () => sitAt(s.seat)} label={`${t('sitHere')} ${s.seat + 1}`}>
                <Avatar seat={s.seat} name={s.name} bot={!human} size={34} />
                <Text style={[styles.seatLine, !human && { color: colors.textDim }]} numberOfLines={1}>
                  {human ? s.name : t('openSeat')}
                  {isMe ? ` · ${t('you')}` : ''}
                </Text>
                {!human ? <Text style={styles.sitHint}>{t('sitHere')}</Text> : null}
                {isHost && human && !isMe ? (
                  <>
                    <Pressable onPress={() => swapSeats(me, s.seat)} style={styles.seatAction} accessibilityRole="button" accessibilityLabel={`${t('swapWithMe')} ${s.name}`}>
                      <Text style={styles.seatActionText}>⇄</Text>
                    </Pressable>
                    <Pressable onPress={() => kickSeat(s.seat)} style={[styles.seatAction, styles.kick]} accessibilityRole="button" accessibilityLabel={`${t('kick')} ${s.name}`}>
                      <Text style={styles.seatActionText}>✕</Text>
                    </Pressable>
                  </>
                ) : null}
                {teams ? (
                  <View style={[styles.teamTag, { backgroundColor: mine ? colors.us : colors.them }]}>
                    <Text style={styles.teamTagText}>{mine ? t('us') : t('them')}</Text>
                  </View>
                ) : null}
              </SeatRow>
            );
          })}
        </View>
        <Text style={styles.dim}>{t('seatHelp')}</Text>
        <Text style={styles.dim}>{t('emptySeatsBots')}</Text>
        {isHost ? <Btn label={t('start')} onPress={startHostedGame} /> : <Text style={styles.dim}>{t('waitingForHost')}</Text>}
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

  // Host: our relay link dropped (room held for us) or was lost for good. Joiner: the host is away.
  const relayStatus = table.relay?.status;
  const linkBanner =
    relayStatus === 'reconnecting'
      ? { text: t('hostLinkLost'), sub: t('hostLinkLostSub'), closed: false }
      : relayStatus === 'closed' && table.kind === 'host' && !closedSeen
        ? { text: t('roomClosedBots'), sub: null, closed: true }
        : snap.hostAway && snap.status === 'seated'
          ? { text: t('hostAway'), sub: t('clockPaused'), closed: false }
          : null;

  return (
    <TurnClockContext.Provider value={{ endsAt: snap.turnEndsAt, totalMs: snap.turnTotalMs, pending: snap.pending }}>
    <View style={{ flex: 1 }}>
      <GameTable view={snap.view} seats={seats} onAction={(a: unknown) => table.client.act(a)} onLeave={leave} />
      <QuickChat emotes={snap.emotes} seats={seats} mySeat={snap.seat} onEmote={(id) => table.client.emote(id)} />
      <TurnClockBadge myTurn={snap.seat !== null && snap.pending.includes(snap.seat)} timedOutAt={snap.timedOutAt} />
      <RulesButton rules={snap.rules} />
      {linkBanner ? (
        <View style={[styles.reconnecting, { top: 60 + insets.top }, linkBanner.closed && styles.linkClosed]} pointerEvents="none" accessibilityLiveRegion="polite">
          {linkBanner.closed ? null : <ActivityIndicator color={colors.ink} />}
          <View style={styles.linkTexts}>
            <Text style={[styles.reconnectingText, styles.linkText, linkBanner.closed && { color: colors.text }]}>{linkBanner.text}</Text>
            {linkBanner.sub ? <Text style={styles.linkSub}>{linkBanner.sub}</Text> : null}
          </View>
        </View>
      ) : null}
      {snap.status === 'reconnecting' ? (
        <View style={[styles.reconnecting, { top: 60 + insets.top }]} pointerEvents="box-none">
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
    </TurnClockContext.Provider>
  );
}

/** A waiting-room row; open seats are buttons ("sit here"), occupied ones are plain rows. */
function SeatRow({ children, highlight, onPress, label }: { children: ReactNode; highlight: boolean; onPress?: () => void; label: string }) {
  if (!onPress) return <View style={[styles.seatRow, highlight && styles.seatRowMe]}>{children}</View>;
  return (
    <Pressable style={({ pressed }) => [styles.seatRow, pressed && { opacity: 0.7 }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </Pressable>
  );
}

function Center({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Backdrop>
      {/* Scrolls on short phones (a full waiting room is tall); centred otherwise. */}
      <ScrollView contentContainerStyle={[styles.center, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>{children}</ScrollView>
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
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  dim: { color: colors.textDim, fontSize: 15, textAlign: 'center' },
  code: { color: colors.gold, fontSize: 46, fontWeight: '900', letterSpacing: 8 },
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingHorizontal: 6, borderRadius: radius.md },
  seatRowMe: { backgroundColor: 'rgba(255,255,255,0.06)' },
  sitHint: { color: colors.goldSoft, fontSize: 12, fontWeight: '700' },
  seatAction: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center' },
  kick: { backgroundColor: 'rgba(224, 90, 79, 0.85)' },
  seatActionText: { color: colors.text, fontWeight: '800', fontSize: 14 },
  teamTag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1 },
  teamTagText: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  seats: { backgroundColor: colors.panel, borderRadius: radius.md, padding: 14, minWidth: 240, gap: 6 },
  seatLine: { flex: 1,  color: colors.text, fontSize: 16 },
  btn: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 32, minWidth: 220, alignItems: 'center' },
  btnSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.panelBorder },
  btnText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  clockMine: { backgroundColor: colors.gold, borderColor: colors.gold },
  clockUrgent: { backgroundColor: colors.danger, borderColor: colors.danger },
  clockText: { color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  reconnecting: { position: 'absolute', top: 60, alignSelf: 'center', maxWidth: '92%', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  reconnectingText: { color: colors.ink, fontWeight: '800', textAlign: 'center' },
  linkText: { fontSize: 14 },
  linkTexts: { flexShrink: 1, alignItems: 'center' },
  linkSub: { color: colors.ink, fontSize: 12, opacity: 0.8 },
  linkClosed: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder },
  reconnectNow: { color: colors.ink, textDecorationLine: 'underline', fontWeight: '700' },
});

export function generateMetadata() {
  return pageMetadata(TABLE_PAGE);
}
