import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { HeartsHouseRules } from '../../ui/hearts/HeartsHouseRules';

export default function HeartsLobby() {
  return <GameLobby gameId="hearts" title={{ en: 'Hearts', ar: 'هارتس' }} extra={<HeartsHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('hearts');
}
