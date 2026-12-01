import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { ShayebHouseRules } from '../../ui/shayeb/ShayebHouseRules';

export default function ShayebLobby() {
  return <GameLobby gameId="shayeb" title={{ en: 'Shayeb', ar: 'الشايب' }} extra={<ShayebHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('shayeb');
}
