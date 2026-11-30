import { GameLobby } from '../../ui/GameLobby';
import { HandHouseRules } from '../../ui/hand/HandHouseRules';

export default function HandLobby() {
  return <GameLobby gameId="hand" title={{ en: 'Hand', ar: 'هاند' }} extra={<HandHouseRules />} />;
}
