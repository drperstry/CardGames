import { GameLobby } from '../../ui/GameLobby';
import { SpadesHouseRules } from '../../ui/spades/SpadesHouseRules';

export default function SpadesLobby() {
  return <GameLobby gameId="spades" title={{ en: 'Spades', ar: 'سبيدز' }} extra={<SpadesHouseRules />} />;
}
