import { gameMetadata } from '../../seo/site';
import { BalootHouseRules } from '../../ui/baloot/BalootHouseRules';
import { GameLobby } from '../../ui/GameLobby';

export default function BalootLobby() {
  return <GameLobby gameId="baloot" title={{ en: 'Baloot', ar: 'بلوت' }} extra={<BalootHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('baloot');
}
