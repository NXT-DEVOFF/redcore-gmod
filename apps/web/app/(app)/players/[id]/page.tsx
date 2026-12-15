import type * as React from 'react';
import PlayerDetailView from './view';

/**
 * Export statique : les identifiants joueurs sont connus uniquement a
 * l'execution, on pre-rend une sentinelle qui affiche l'etat « introuvable ».
 * Le rendu reel a lieu cote client apres chargement de l'application.
 */
export function generateStaticParams(): Array<{ id: string }> {
  return [{ id: 'unknown' }];
}

export default function PlayerDetailPage(): React.ReactElement {
  return <PlayerDetailView />;
}
