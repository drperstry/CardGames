import type { ComponentType } from 'react';
import type { SeatInfo } from '../net/protocol';
import { BalootTable } from './baloot/BalootTable';
import { BasraTable } from './basra/BasraTable';
import { FourHundredTable } from './fourhundred/FourHundredTable';
import { HandTable } from './hand/HandTable';
import { HeartsTable } from './hearts/HeartsTable';
import { HokmTable } from './hokm/HokmTable';
import { ShayebTable } from './shayeb/ShayebTable';
import { SpadesTable } from './spades/SpadesTable';
import { TarneebTable } from './tarneeb/TarneebTable';
import { TrixTable } from './trix/TrixTable';

/** Props every game's table view receives. */
export interface TableViewProps {
  view: any;
  seats: SeatInfo[];
  onAction: (a: any) => void;
  onLeave: () => void;
}

/** Game id → table UI. Add new games here and in src/games/registry.ts. */
export const TABLE_VIEWS: Record<string, ComponentType<TableViewProps>> = {
  baloot: BalootTable,
  tarneeb: TarneebTable,
  trix: TrixTable,
  fourhundred: FourHundredTable,
  basra: BasraTable,
  spades: SpadesTable,
  hearts: HeartsTable,
  hand: HandTable,
  shayeb: ShayebTable,
  hokm: HokmTable,
};
