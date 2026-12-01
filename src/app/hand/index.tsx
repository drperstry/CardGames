import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { HandHouseRules } from '../../ui/hand/HandHouseRules';

export default function HandLobby() {
  return <GameLobby gameId="hand" title={{ en: 'Hand', ar: 'هاند' }} extra={<HandHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('hand');
}
