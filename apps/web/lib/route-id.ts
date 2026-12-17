'use client';

import { useParams, usePathname } from 'next/navigation';

/**
 * Extrait l'identifiant reel d'une route dynamique (/players/<id>, /servers/<id>…)
 * a partir du chemin navigateur.
 *
 * L'export statique pre-rend ces routes avec la sentinelle « unknown » : sur un
 * hebergement statique, `useParams()` renvoie donc « unknown » meme quand
 * l'URL demandee contient le vrai identifiant. On relit l'identifiant dans
 * l'URL pour afficher la bonne fiche.
 */
export function routeIdFromPathname(
  pathname: string | null | undefined,
  segment: string,
): string | null {
  if (!pathname) return null;
  const escaped = segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|/)${escaped}/([^/]+?)(?:\\.html)?/?$`).exec(pathname);
  if (!match) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return id && id !== 'unknown' ? id : null;
}

/**
 * Identifiant d'une route dynamique pre-rendue avec la sentinelle « unknown ».
 * L'URL navigateur fait foi ; `useParams()` sert de repli (developpement, route connue).
 */
export function useRouteId(segment: string): string {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const paramId = typeof params?.id === 'string' ? params.id : '';
  return routeIdFromPathname(pathname, segment) ?? paramId;
}
