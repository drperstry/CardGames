import { gameMetadata } from '../../seo/site';
import { GameLobby } from '../../ui/GameLobby';
import { FourHundredHouseRules } from '../../ui/fourhundred/FourHundredHouseRules';

export default function FourHundredLobby() {
  return <GameLobby gameId="fourhundred" title={{ en: '400', ar: 'أربعمية' }} extra={<FourHundredHouseRules />} />;
}

export function generateMetadata() {
  return gameMetadata('fourhundred');
}
