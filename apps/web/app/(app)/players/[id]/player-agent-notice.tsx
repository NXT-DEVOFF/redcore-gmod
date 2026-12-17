'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { formatDateTime, formatRelative } from '@/lib/format';
import { Badge, InlineNotice } from '@/components/ui';
import type { PlayerAgentStatus } from './types';

/** Badge compact affiche dans l'en-tete de la fiche joueur. */
export function PlayerAgentBadge({ agent }: { agent: PlayerAgentStatus | null }): React.ReactElement | null {
  if (!agent) return null;
  if (!agent.online) {
    return (
      <span title={`Agent GMod hors ligne sur ${agent.serverName}`}>
        <Badge tone="warning" dot>
          Agent GMod hors ligne
        </Badge>
      </span>
    );
  }
  if (agent.outdated) {
    return (
      <span title={`Version ${agent.version} antérieure à ${agent.minimumVersion} sur ${agent.serverName}`}>
        <Badge tone="warning" dot>
          Agent GMod {agent.version} · à mettre à jour
        </Badge>
      </span>
    );
  }
  if (!agent.versionSupported) {
    return (
      <span title={`Version de l’agent inconnue sur ${agent.serverName}`}>
        <Badge tone="warning" dot>
          Agent GMod · version inconnue
        </Badge>
      </span>
    );
  }
  return (
    <span title={`Agent GMod ${agent.version} en ligne sur ${agent.serverName}`}>
      <Badge tone="success" dot>
        Agent GMod {agent.version}
      </Badge>
    </span>
  );
}

/** Bandeau explicite quand l'agent du serveur est hors ligne ou trop ancien. */
export function PlayerAgentNotice({
  agent,
  playerOnline = true,
  canViewServer = false,
}: {
  agent: PlayerAgentStatus | null;
  playerOnline?: boolean;
  canViewServer?: boolean;
}): React.ReactElement | null {
  if (!agent) return null;
  const issue = !agent.online ? 'offline' : agent.outdated ? 'outdated' : !agent.versionSupported ? 'unknown' : null;
  if (!issue) return null;

  const diagnosticLink = canViewServer ? (
    <Link
      href={`/servers/${agent.serverId}?tab=agent`}
      className="mt-2 inline-flex items-center gap-1 font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink"
    >
      Ouvrir le diagnostic de l’agent <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  ) : null;

  if (issue === 'offline') {
    return (
      <InlineNotice tone="warning" title={`Agent GMod hors ligne — ${agent.serverName}`}>
        <p>
          {agent.lastSeenAt
            ? `Dernier signal reçu ${formatRelative(agent.lastSeenAt)} (${formatDateTime(agent.lastSeenAt)}).`
            : 'Aucun signal reçu de cet agent.'}{' '}
          {playerOnline
            ? 'Le statut du joueur, le ping et les actions en jeu ne sont plus mis à jour tant que l’agent n’est pas reconnecté.'
            : 'Le joueur est hors ligne ; les données en direct ne seront pas disponibles à sa prochaine connexion tant que l’agent ne sera pas reconnecté.'}{' '}
          Vérifiez que le serveur GMod est démarré et que l’addon REDCORE est chargé.
        </p>
        {agent.version ? (
          <p className="mt-1">
            Dernière version signalée : {agent.version}
            {agent.outdated ? ` (antérieure à ${agent.minimumVersion}, une mise à jour est aussi requise)` : ''}.
          </p>
        ) : null}
        {diagnosticLink}
      </InlineNotice>
    );
  }

  if (issue === 'outdated') {
    return (
      <InlineNotice
        tone="warning"
        title={`Agent GMod antérieur à ${agent.minimumVersion} — version ${agent.version}`}
      >
        <p>
          {playerOnline ? (
            <>
              L’agent du serveur {agent.serverName} utilise la version {agent.version}. Les actions en jeu et
              l’observation d’écran nécessitent l’addon REDCORE {agent.minimumVersion} ou plus.
            </>
          ) : (
            <>
              Le joueur est hors ligne. L’agent de son dernier serveur ({agent.serverName}) utilise la version{' '}
              {agent.version} : les actions en jeu et l’observation d’écran nécessiteront l’addon REDCORE{' '}
              {agent.minimumVersion} ou plus à sa prochaine connexion.
            </>
          )}{' '}
          Mettez l’addon à jour, puis redémarrez le serveur GMod.
        </p>
        {diagnosticLink}
      </InlineNotice>
    );
  }

  return (
    <InlineNotice tone="warning" title={`Version de l’agent GMod inconnue — ${agent.serverName}`}>
      <p>
        {playerOnline
          ? 'L’agent est en ligne mais n’annonce aucune version exploitable.'
          : `Le joueur est hors ligne. L’agent de son dernier serveur (${agent.serverName}) est en ligne mais n’annonce aucune version exploitable.`}{' '}
        La version {agent.minimumVersion} ou plus est requise pour les actions en jeu et l’observation d’écran.
        Vérifiez l’addon chargé sur le serveur, puis redémarrez-le.
      </p>
      {diagnosticLink}
    </InlineNotice>
  );
}
