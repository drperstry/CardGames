import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { BasraHouseRules } from '../../ui/basra/BasraHouseRules';

export default function BasraLobby() {
  return <GameLobby gameId="basra" title={{ en: 'Basra', ar: 'باصرة' }} extra={<BasraHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('basra');
}
