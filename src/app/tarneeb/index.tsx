import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { TarneebHouseRules } from '../../ui/tarneeb/TarneebHouseRules';

export default function TarneebLobby() {
  return <GameLobby gameId="tarneeb" title={{ en: 'Tarneeb', ar: 'طرنيب' }} extra={<TarneebHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('tarneeb');
}
