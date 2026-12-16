import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type SteamAccount } from '@prisma/client';
import {
  STEAM_ACCOUNT_NAME_MAX,
  STEAM_ACCOUNT_NAME_MIN,
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_QUERY_MAX,
  STEAM_ACCOUNT_SCOPE_KEYS,
  STEAM_ACCOUNT_STATUS_KEYS,
  parseSteamAccountId,
  steamAccountStatusLabel,
  type ParsedSteamAccountId,
  type SteamAccountScope,
  type SteamAccountStats,
  type SteamAccountStatus,
  type SteamAccountView,
  type SteamAccountsView,
  type SteamLinkedPlayerSummary,
} from '@redcore/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateSteamAccountDto } from './dto';

export interface SteamAccountSnapshot {
  displayName: string;
  status: SteamAccountStatus;
  notes: string | null;
}

export interface SteamAccountUpdateResult {
  account: SteamAccountView;
  changed: boolean;
  changedFields: string[];
  before: SteamAccountSnapshot;
  after: SteamAccountSnapshot;
}

export interface SteamAccountProvisionResult {
  account: SteamAccount;
  provisioned: boolean;
}

// Recherche insensible a la casse et aux accents (coherente avec la collation
// MariaDB utilisee par les modules voisins).
function foldSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
}

function queryText(value: unknown, field: string): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    throw new BadRequestException({
      code: 'INVALID_QUERY',
      message: `Le paramètre ${field} doit être une seule valeur texte.`,
    });
  }
  return value.trim();
}

const STATUS_ORDER: Record<SteamAccountStatus, number> = {
  ACTIVE: 0,
  SUSPENDED: 1,
  DISABLED: 2,
};

@Injectable()
export class SteamAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: unknown, scopeRaw: unknown): Promise<SteamAccountsView> {
    const query = queryText(q, 'q');
    if (query.length > STEAM_ACCOUNT_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${STEAM_ACCOUNT_QUERY_MAX} caractères.`,
      });
    }

    const scopeValue = queryText(scopeRaw, 'scope').toLowerCase() || 'all';
    if (!STEAM_ACCOUNT_SCOPE_KEYS.includes(scopeValue as SteamAccountScope)) {
      throw new BadRequestException({
        code: 'INVALID_SCOPE',
        message: 'Filtre de comptes Steam invalide.',
      });
    }
    const scope = scopeValue as SteamAccountScope;

    const rows = await this.prisma.steamAccount.findMany({
      orderBy: { createdAt: 'desc' },
    });
    const players = await this.linkedPlayersBySteamId(rows.map((row) => row.steamId));
    const allViews = rows.map((row) => this.toView(row, players.get(row.steamId) ?? null));

    const counts: Record<SteamAccountStatus, number> = { ACTIVE: 0, SUSPENDED: 0, DISABLED: 0 };
    let linked = 0;
    for (const account of allViews) {
      counts[account.status] += 1;
      if (account.linkedPlayer) linked += 1;
    }
    const stats: SteamAccountStats = {
      total: allViews.length,
      active: counts.ACTIVE,
      suspended: counts.SUSPENDED,
      disabled: counts.DISABLED,
      linked,
    };

    const needle = foldSearch(query);
    const accounts = allViews
      .filter((account) => {
        if (scope === 'active' && account.status !== 'ACTIVE') return false;
        if (scope === 'suspended' && account.status !== 'SUSPENDED') return false;
        if (scope === 'disabled' && account.status !== 'DISABLED') return false;
        if (!needle) return true;
        return (
          foldSearch(account.displayName).includes(needle) ||
          account.steamId.includes(needle) ||
          account.steamId32.includes(needle) ||
          foldSearch(account.notes ?? '').includes(needle) ||
          foldSearch(account.linkedPlayer?.name ?? '').includes(needle)
        );
      })
      .sort((a, b) => this.compareAccounts(a, b));

    return { accounts, stats };
  }

  /**
   * Provisionne un compte lors d'une premiere connexion Steam OpenID validee.
   * Le pseudo vient du dossier joueur s'il existe (et y reste synchronise), sinon
   * de « Joueur Steam <SteamID32> ». Un compte existant n'est jamais ecrase :
   * seul son pseudo suit le dossier joueur s'il a change.
   */
  async findOrProvisionForPlayerLogin(
    identity: ParsedSteamAccountId,
    now: Date,
  ): Promise<SteamAccountProvisionResult> {
    const [existing, player] = await Promise.all([
      this.prisma.steamAccount.findUnique({ where: { steamId: identity.steamId } }),
      this.prisma.player.findUnique({
        where: { steamId: identity.steamId },
        select: { name: true },
      }),
    ]);
    if (existing) {
      if (player) {
        const displayName = this.provisionDisplayName(player.name, identity.steamId32);
        if (displayName !== existing.displayName) {
          const account = await this.prisma.steamAccount.update({
            where: { id: existing.id },
            data: { displayName },
          });
          return { account, provisioned: false };
        }
      }
      return { account: existing, provisioned: false };
    }

    const data = {
      steamId: identity.steamId,
      steamId32: identity.steamId32,
      displayName: this.provisionDisplayName(player?.name, identity.steamId32),
      notes: null,
      status: 'ACTIVE' as const,
      createdById: null,
      createdByLabel: 'Connexion Steam OpenID',
      lastLoginAt: now,
    };
    return this.createAccount(data);
  }

  /**
   * Provisionne les comptes manquants a partir des dossiers joueurs alimentes
   * par les agents et synchronise le pseudo. Le statut et les notes internes
   * definis par le staff ne sont jamais ecrases.
   */
  async syncFromPlayerDossiers(players: Array<{ steamId: string; name: string }>): Promise<void> {
    const entries = new Map<string, { steamId: string; steamId32: string; displayName: string }>();
    for (const player of players) {
      const parsed = parseSteamAccountId(player.steamId);
      if (!parsed) continue;
      entries.set(parsed.steamId, {
        steamId: parsed.steamId,
        steamId32: parsed.steamId32,
        displayName: this.provisionDisplayName(player.name, parsed.steamId32),
      });
    }
    if (entries.size === 0) return;

    const existing = await this.prisma.steamAccount.findMany({
      where: { steamId: { in: [...entries.keys()] } },
      select: { id: true, steamId: true, displayName: true },
    });
    const bySteam = new Map(existing.map((account) => [account.steamId, account]));
    const toCreate: Prisma.SteamAccountCreateManyInput[] = [];
    for (const entry of entries.values()) {
      const current = bySteam.get(entry.steamId);
      if (!current) {
        toCreate.push({
          steamId: entry.steamId,
          steamId32: entry.steamId32,
          displayName: entry.displayName,
          notes: null,
          status: 'ACTIVE',
          createdById: null,
          createdByLabel: 'Dossier joueur',
        });
        continue;
      }
      if (current.displayName !== entry.displayName) {
        await this.prisma.steamAccount.update({
          where: { id: current.id },
          data: { displayName: entry.displayName },
        });
      }
    }
    if (toCreate.length > 0) {
      await this.prisma.steamAccount.createMany({ data: toCreate, skipDuplicates: true });
    }
  }

  async update(id: string, input: UpdateSteamAccountDto): Promise<SteamAccountUpdateResult> {
    const existing = await this.prisma.steamAccount.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'STEAM_ACCOUNT_NOT_FOUND',
        message: 'Compte joueur Steam introuvable.',
      });
    }

    const nextNotes = input.notes === undefined ? existing.notes : this.cleanNotes(input.notes);
    let nextStatus = existing.status as SteamAccountStatus;
    if (input.status !== undefined) {
      if (!STEAM_ACCOUNT_STATUS_KEYS.includes(input.status)) {
        throw new BadRequestException({
          code: 'INVALID_STATUS',
          message: 'Statut de compte Steam invalide.',
        });
      }
      nextStatus = input.status;
    }

    const changedFields: string[] = [];
    if (nextNotes !== existing.notes) changedFields.push('notes');
    if (nextStatus !== existing.status) changedFields.push('status');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      const players = await this.linkedPlayersBySteamId([existing.steamId]);
      return {
        account: this.toView(existing, players.get(existing.steamId) ?? null),
        changed: false,
        changedFields,
        before,
        after: before,
      };
    }

    let updated: SteamAccount;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        const account = await tx.steamAccount.update({
          where: { id },
          data: {
            notes: nextNotes,
            status: nextStatus,
          },
        });
        // Un compte non actif ne doit plus disposer de session espace joueur :
        // les sessions sont revoquees des que le statut est Suspendu ou Desactive.
        if (nextStatus !== 'ACTIVE') {
          await tx.playerAuthSession.updateMany({
            where: { steamAccountId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        return account;
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'STEAM_ACCOUNT_NOT_FOUND',
          message: 'Compte joueur Steam introuvable.',
        });
      }
      throw error;
    }

    const players = await this.linkedPlayersBySteamId([updated.steamId]);
    return {
      account: this.toView(updated, players.get(updated.steamId) ?? null),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  // La verification d'existence et l'insertion sont dans la meme transaction
  // serialisable : deux premieres connexions concurrentes du meme SteamID
  // aboutissent a un seul compte (l'autre requete relit le compte cree).
  private async createAccount(
    data: Prisma.SteamAccountUncheckedCreateInput,
  ): Promise<SteamAccountProvisionResult> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const existing = await tx.steamAccount.findUnique({
              where: { steamId: data.steamId },
            });
            if (existing) return { account: existing, provisioned: false };
            const account = await tx.steamAccount.create({ data });
            return { account, provisioned: true };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (this.isUniqueViolation(error)) {
          const concurrent = await this.prisma.steamAccount.findUnique({
            where: { steamId: data.steamId },
          });
          if (concurrent) return { account: concurrent, provisioned: false };
          throw error;
        }
        if (this.isSerializationFailure(error) && attempt < 2) continue;
        throw error;
      }
    }
    throw new ConflictException({
      code: 'STEAM_ACCOUNT_CONFLICT',
      message: 'Création concurrente détectée : réessayez.',
    });
  }

  private provisionDisplayName(playerName: string | undefined, steamId32: string): string {
    const cleaned = (playerName ?? '').trim().slice(0, STEAM_ACCOUNT_NAME_MAX);
    if (cleaned.length >= STEAM_ACCOUNT_NAME_MIN) return cleaned;
    return `Joueur Steam ${steamId32}`.slice(0, STEAM_ACCOUNT_NAME_MAX);
  }

  private compareAccounts(a: SteamAccountView, b: SteamAccountView): number {
    if (a.status !== b.status) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  }

  private cleanNotes(value: string | null): string | null {
    if (value === null) return null;
    const notes = value.trim();
    if (notes.length > STEAM_ACCOUNT_NOTES_MAX) {
      throw new BadRequestException({
        code: 'STEAM_ACCOUNT_NOTES_TOO_LONG',
        message: `Les notes ne doivent pas dépasser ${STEAM_ACCOUNT_NOTES_MAX} caractères.`,
      });
    }
    return notes || null;
  }

  private snapshot(account: SteamAccount): SteamAccountSnapshot {
    return {
      displayName: account.displayName,
      status: account.status as SteamAccountStatus,
      notes: account.notes,
    };
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private isUniqueViolation(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }

  private isSerializationFailure(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
  }

  private async linkedPlayersBySteamId(
    steamIds: string[],
  ): Promise<Map<string, SteamLinkedPlayerSummary>> {
    const map = new Map<string, SteamLinkedPlayerSummary>();
    if (steamIds.length === 0) return map;
    const players = await this.prisma.player.findMany({
      where: { steamId: { in: steamIds } },
      select: {
        id: true,
        steamId: true,
        name: true,
        lastSeenAt: true,
        totalPlaytimeSec: true,
        riskScore: true,
      },
    });
    for (const player of players) {
      map.set(player.steamId, {
        id: player.id,
        name: player.name,
        lastSeenAt: player.lastSeenAt.toISOString(),
        totalPlaytimeSec: player.totalPlaytimeSec,
        riskScore: player.riskScore,
      });
    }
    return map;
  }

  private toView(
    account: SteamAccount,
    linkedPlayer: SteamLinkedPlayerSummary | null,
  ): SteamAccountView {
    const status = account.status as SteamAccountStatus;
    return {
      id: account.id,
      steamId: account.steamId,
      steamId32: account.steamId32,
      profileUrl:
        parseSteamAccountId(account.steamId)?.profileUrl ??
        `https://steamcommunity.com/profiles/${account.steamId}`,
      displayName: account.displayName,
      status,
      statusLabel: steamAccountStatusLabel(status),
      notes: account.notes,
      linkedPlayer,
      createdById: account.createdById,
      createdByLabel: account.createdByLabel,
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
      lastLoginAt: account.lastLoginAt ? account.lastLoginAt.toISOString() : null,
    };
  }
}
