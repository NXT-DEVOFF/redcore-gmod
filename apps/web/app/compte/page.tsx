import type { Metadata } from 'next';
import PlayerAccountView from './view';

export const metadata: Metadata = {
  title: 'Espace joueur',
  description:
    'Espace joueur authentifié par Steam OpenID : compte Steam, sanctions et appels liés à votre compte.',
};

export default function PlayerAccountPage() {
  return <PlayerAccountView />;
}
