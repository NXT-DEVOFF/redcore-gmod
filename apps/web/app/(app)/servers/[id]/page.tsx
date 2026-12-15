import type * as React from 'react';
import ServerDetailView from './view';

/**
 * Export statique : les identifiants serveurs sont connus uniquement a
 * l'execution, on pre-rend une sentinelle qui affiche l'etat « introuvable ».
 * Le rendu reel a lieu cote client apres chargement de l'application.
 */
export function generateStaticParams(): Array<{ id: string }> {
  return [{ id: 'unknown' }];
}

export default function ServerDetailPage(): React.ReactElement {
  return <ServerDetailView />;
}
