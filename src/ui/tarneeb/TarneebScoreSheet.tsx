import { type BidEntry, type TarneebRoundSummary } from '../../games/tarneeb/engine';
import { t, useLang } from '../../i18n';
import type { SeatInfo } from '../../net/protocol';
import { BidChips, TeamScoreSheet } from '../table/TeamScoreSheet';
import { denomText } from './TarneebTable';

export function tarneebBidLabel(b: BidEntry): string {
  if (b.bid === 'pass') return t('pass');
  if (b.bid === 'double') return `${t('double')} ×2`;
  if (b.bid === 'redouble') return `${t('redouble')} ×4`;
  return b.suit ? `${b.bid}${denomText(b.suit)}` : String(b.bid);
}

/** Tarneeb match score sheet: contract per deal, made/failed, points and running totals; tap for the auction. */
export function TarneebScoreSheet({
  visible,
  onClose,
  history,
  seats,
  myTeam,
  targetScore,
}: {
  visible: boolean;
  onClose: () => void;
  history: TarneebRoundSummary[];
  seats: SeatInfo[];
  myTeam: number;
  targetScore: number;
}) {
  useLang();
  const name = (s: number) => seats[s]?.name || `#${s + 1}`;
  const last = history[history.length - 1];
  const totals: [number, number] = last ? [last.scoresAfter[myTeam], last.scoresAfter[1 - myTeam]] : [0, 0];
  const rows = history.map((r) => {
    const mark = r.kaboot ? `💥 ${t('kaboot')}` : r.made ? `✓ ${t('contractMade')}` : `✖ ${t('contractFailed')}`;
    const mult = r.mult > 1 ? ` ×${r.mult}` : '';
    return {
      title: name(r.bidder),
      subtitle: `${r.bid} ${denomText(r.trump)}${mult} · ${mark}`,
      points: [r.awarded[myTeam], r.awarded[1 - myTeam]] as [number, number],
      running: [r.scoresAfter[myTeam], r.scoresAfter[1 - myTeam]] as [number, number],
      detail: r.bids?.length ? (
        <BidChips
          head={`${name(r.dealer)} ${t('sheetDealt')} · ${t('tricks')} ${r.tricks[myTeam]}–${r.tricks[1 - myTeam]}`}
          items={r.bids.map((b) => ({ label: `${name(b.seat)}: ${tarneebBidLabel(b)}`, strong: b.bid !== 'pass' }))}
        />
      ) : undefined,
    };
  });
  return (
    <TeamScoreSheet
      visible={visible}
      onClose={onClose}
      subtitle={`${t('target')}: ${targetScore} · ${history.length ? t('sheetBidHint') : t('sheetEmpty')}`}
      firstHead={t('sheetContract')}
      rows={rows}
      totals={totals}
    />
  );
}
