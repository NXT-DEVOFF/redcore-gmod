import type { AgentCommandType, Prisma } from '@prisma/client';
import {
  MODERATION_LOG_LIMIT,
  playerSanctionTypeLabel,
  type ModerationActionLogEntry,
  type ModerationLogEntry,
  type ModerationSanctionLogEntry,
  type ModerationScreenLogEntry,
} from '@redcore/shared';

const ACTION_LABELS: Record<string, string> = {
  KICK: 'Expulsion',
  MESSAGE: 'Message',
  ANNOUNCE: 'Annonce',
  TELEPORT: 'Téléportation',
  SLAY: 'Slay',
  FREEZE: 'Freeze',
  UNFREEZE: 'Libération',
  SET_JOB: 'Changement de métier',
};

export const MODERATION_ACTION_TYPES = Object.keys(ACTION_LABELS) as AgentCommandType[];

export type ActionCommandRow = Prisma.AgentCommandGetPayload<{
  include: { requestedBy: { select: { id: true; displayName: true; email: true } } };
}>;

export type ScreenAuditRow = Prisma.AuditLogGetPayload<{
  include: { actor: { select: { id: true; displayName: true; email: true } } };
}>;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function truncateText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function auditMetadataString(metadata: unknown, key: string): string | null {
  return textValue(asRecord(metadata)?.[key]);
}

function actionDetail(type: string, payload: unknown): string | null {
  const data = asRecord(payload);
  if (!data) return null;
  if (type === 'MESSAGE') {
    const text = textValue(data.text);
    return text ? `Message : « ${truncateText(text, 280)} »` : null;
  }
  if (type === 'KICK') {
    const reason = textValue(data.reason);
    return reason ? `Motif : ${truncateText(reason, 280)}` : null;
  }
  if (type === 'ANNOUNCE') {
    const text = textValue(data.text);
    return text ? `Annonce : « ${truncateText(text, 280)} »` : null;
  }
  if (type === 'TELEPORT') {
    const x = numberValue(data.x);
    const y = numberValue(data.y);
    const z = numberValue(data.z);
    return x !== null && y !== null && z !== null ? `Destination : ${x}, ${y}, ${z}` : null;
  }
  if (type === 'SET_JOB') {
    const job = textValue(data.job);
    return job ? `Métier : ${truncateText(job, 120)}` : null;
  }
  return null;
}

function actionOutcome(command: { status: string; output: string | null; error: string | null }): {
  statusLabel: string;
  result: string;
} {
  const output = textValue(command.output);
  const error = textValue(command.error);
  switch (command.status) {
    case 'DONE':
      return { statusLabel: 'Terminée', result: output ?? 'Action exécutée.' };
    case 'FAILED':
      return { statusLabel: 'Échec', result: error ?? output ?? 'Échec sans détail.' };
    case 'PENDING':
      return { statusLabel: 'En attente', result: 'En attente de prise en charge par l’agent.' };
    case 'DELIVERED':
      return { statusLabel: 'Transmise', result: 'Transmise à l’agent, résultat en attente.' };
    case 'EXPIRED':
      return { statusLabel: 'Expirée', result: error ?? 'Commande expirée avant exécution.' };
    default:
      return { statusLabel: command.status, result: error ?? output ?? 'Résultat indisponible.' };
  }
}

function toActionLogEntry(
  command: ActionCommandRow,
  serverNames: Map<string, string>,
  recoveredAuthor: string | undefined,
): ModerationActionLogEntry {
  const outcome = actionOutcome(command);
  const author = command.requestedBy;
  return {
    id: `action:${command.id}`,
    kind: 'ACTION',
    at: command.createdAt.toISOString(),
    completedAt: command.completedAt ? command.completedAt.toISOString() : null,
    authorLabel:
      author?.displayName ||
      author?.email ||
      recoveredAuthor ||
      (command.requestedById ? 'Compte supprimé' : 'Auteur inconnu'),
    commandId: command.id,
    title: ACTION_LABELS[command.type] ?? command.type,
    detail: actionDetail(command.type, command.payload),
    status: command.status,
    statusLabel: outcome.statusLabel,
    result: outcome.result,
    serverName: serverNames.get(command.serverId) ?? 'Serveur supprimé',
  };
}

function toSanctionLogEntry(
  sanction: {
    id: string;
    type: string;
    scope: string;
    reason: string;
    serverId: string | null;
    createdById: string | null;
    createdByLabel: string;
    expiresAt: Date | null;
    revokedAt: Date | null;
    revokedByLabel: string | null;
    revokedReason: string | null;
    createdAt: Date;
  },
  serverNames: Map<string, string>,
): ModerationSanctionLogEntry {
  const status = sanction.revokedAt
    ? 'REVOKED'
    : sanction.expiresAt && sanction.expiresAt.getTime() <= Date.now()
      ? 'EXPIRED'
      : 'ACTIVE';
  const statusLabel = status === 'REVOKED' ? 'Levée' : status === 'EXPIRED' ? 'Expirée' : 'Active';
  return {
    id: `sanction:${sanction.id}`,
    kind: 'SANCTION',
    at: sanction.createdAt.toISOString(),
    authorLabel: sanction.createdByLabel || (sanction.createdById ? 'Compte supprimé' : 'Système'),
    title: playerSanctionTypeLabel(sanction.type),
    reason: sanction.reason,
    scope: sanction.scope === 'SERVER' ? 'SERVER' : 'NETWORK',
    serverName: sanction.serverId ? serverNames.get(sanction.serverId) ?? 'Serveur supprimé' : null,
    status,
    statusLabel,
    expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
    revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
    revokedByLabel: sanction.revokedByLabel,
    revokedReason: sanction.revokedReason,
  };
}

function toScreenLogEntry(log: ScreenAuditRow, serverNames: Map<string, string>): ModerationScreenLogEntry {
  const serverId = auditMetadataString(log.metadata, 'serverId');
  const reason = auditMetadataString(log.metadata, 'reason');
  const isStop = log.action === 'player.screen.stop';
  const expired = isStop && reason === 'lease_expired';
  return {
    id: `screen:${log.id}`,
    kind: 'SCREEN',
    at: log.createdAt.toISOString(),
    authorLabel: log.actor?.displayName || log.actorLabel || log.actor?.email || 'Compte supprimé',
    title: 'Observation d’écran',
    detail: !isStop
      ? 'Début de l’observation de l’écran en jeu.'
      : expired
        ? 'Fin automatique : bail d’observation expiré.'
        : 'Fin de l’observation demandée par le staff.',
    status: !isStop ? 'WATCH' : expired ? 'EXPIRED' : 'STOPPED',
    statusLabel: !isStop ? 'Début' : expired ? 'Expirée' : 'Arrêt',
    serverName: serverId ? serverNames.get(serverId) ?? 'Serveur supprimé' : null,
  };
}

export function buildModerationLog(input: {
  steamId: string;
  commands: ActionCommandRow[];
  sanctions: Array<Parameters<typeof toSanctionLogEntry>[0]>;
  screenLogs: ScreenAuditRow[];
  commandAuthors: Map<string, string>;
  serverNames: Map<string, string>;
}): ModerationLogEntry[] {
  const entries: ModerationLogEntry[] = [
    ...input.commands
      .filter((command) => textValue(asRecord(command.payload)?.steamId) === input.steamId)
      .map((command) => toActionLogEntry(command, input.serverNames, input.commandAuthors.get(command.id))),
    ...input.sanctions.map((sanction) => toSanctionLogEntry(sanction, input.serverNames)),
    ...input.screenLogs.map((log) => toScreenLogEntry(log, input.serverNames)),
  ];
  entries.sort((left, right) => right.at.localeCompare(left.at) || left.id.localeCompare(right.id));
  return entries.slice(0, MODERATION_LOG_LIMIT);
}
