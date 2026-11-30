import { GameLobby } from '../../ui/GameLobby';
import { HokmHouseRules } from '../../ui/hokm/HokmHouseRules';

export default function HokmLobby() {
  return <GameLobby gameId="hokm" title={{ en: 'Hokm', ar: 'حكم' }} extra={<HokmHouseRules />} />;
}
