import type { Metadata } from 'next';
import PortalView from './view';

export const metadata: Metadata = {
  title: 'Portail joueur',
  description:
    "Portail public du réseau : état réel des serveurs de production, joueurs connectés et actualités publiées par l'équipe.",
};

export default function PortalPage() {
  return <PortalView />;
}
