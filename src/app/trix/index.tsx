import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { TrixHouseRules } from '../../ui/trix/TrixHouseRules';

export default function TrixLobby() {
  return <GameLobby gameId="trix" title={{ en: 'Trix', ar: 'تركس' }} extra={<TrixHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('trix');
}
