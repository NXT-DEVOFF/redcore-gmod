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
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSteamAccountDto, UpdateSteamAccountDto } from './dto';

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

  async create(input: CreateSteamAccountDto, actor: AuthUser): Promise<SteamAccountView> {
    const parsed = parseSteamAccountId(input.steamId);
    if (!parsed) {
      throw new BadRequestException({
        code: 'STEAM_ID_INVALID',
        message: 'SteamID64 invalide : 17 chiffres et compte Steam individuel attendu.',
      });
    }

    const existing = await this.prisma.steamAccount.findUnique({
      where: { steamId: parsed.steamId },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'STEAM_ACCOUNT_EXISTS',
        message: 'Un compte joueur Steam existe déjà pour ce SteamID64.',
      });
    }

    const displayName = this.cleanDisplayName(input.displayName);
    const notes = this.cleanNotes(input.notes ?? null);

    const data = {
      steamId: parsed.steamId,
      steamId32: parsed.steamId32,
      displayName,
      notes,
      status: 'ACTIVE' as const,
      createdById: actor.id,
      createdByLabel: this.authorLabel(actor),
    };

    const { account } = await this.createAccount(data, 'conflict');
    const players = await this.linkedPlayersBySteamId([account.steamId]);
    return this.toView(account, players.get(account.steamId) ?? null);
  }

  /**
   * Provisionne un compte lors d'une premiere connexion Steam OpenID validee.
   * Aucun plafond ne bloque la connexion d'un nouveau joueur ; un compte existant
   * (meme cree par le staff) est retourne tel quel.
   */
  async findOrProvisionForPlayerLogin(
    identity: ParsedSteamAccountId,
    now: Date,
  ): Promise<SteamAccountProvisionResult> {
    const existing = await this.prisma.steamAccount.findUnique({
      where: { steamId: identity.steamId },
    });
    if (existing) return { account: existing, provisioned: false };

    const player = await this.prisma.player.findUnique({
      where: { steamId: identity.steamId },
      select: { name: true },
    });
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
    return this.createAccount(data, 'return');
  }

  async update(id: string, input: UpdateSteamAccountDto): Promise<SteamAccountUpdateResult> {
    const existing = await this.prisma.steamAccount.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'STEAM_ACCOUNT_NOT_FOUND',
        message: 'Compte joueur Steam introuvable.',
      });
    }

    const nextDisplayName =
      input.displayName !== undefined
        ? this.cleanDisplayName(input.displayName)
        : existing.displayName;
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
    if (nextDisplayName !== existing.displayName) changedFields.push('displayName');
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
            displayName: nextDisplayName,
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

  async remove(id: string): Promise<SteamAccountView> {
    const existing = await this.prisma.steamAccount.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'STEAM_ACCOUNT_NOT_FOUND',
        message: 'Compte joueur Steam introuvable.',
      });
    }
    const players = await this.linkedPlayersBySteamId([existing.steamId]);
    const view = this.toView(existing, players.get(existing.steamId) ?? null);
    try {
      await this.prisma.steamAccount.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'STEAM_ACCOUNT_NOT_FOUND',
          message: 'Compte joueur Steam introuvable.',
        });
      }
      throw error;
    }
    return view;
  }

  // La verification d'existence et l'insertion sont dans la meme transaction
  // serialisable : deux creations concurrentes du meme SteamID aboutissent a un
  // seul compte (l'autre requete relit le compte cree ou recoit un conflit).
  private async createAccount(
    data: Prisma.SteamAccountUncheckedCreateInput,
    ifExisting: 'conflict' | 'return',
  ): Promise<SteamAccountProvisionResult> {
    const duplicate = (): ConflictException =>
      new ConflictException({
        code: 'STEAM_ACCOUNT_EXISTS',
        message: 'Un compte joueur Steam existe déjà pour ce SteamID64.',
      });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const existing = await tx.steamAccount.findUnique({
              where: { steamId: data.steamId },
            });
            if (existing) {
              if (ifExisting === 'conflict') throw duplicate();
              return { account: existing, provisioned: false };
            }
            const account = await tx.steamAccount.create({ data });
            return { account, provisioned: true };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (error instanceof ConflictException) throw error;
        if (this.isUniqueViolation(error)) {
          if (ifExisting === 'return') {
            const concurrent = await this.prisma.steamAccount.findUnique({
              where: { steamId: data.steamId },
            });
            if (concurrent) return { account: concurrent, provisioned: false };
          }
          throw duplicate();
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

  private cleanDisplayName(value: string): string {
    const displayName = value.trim();
    if (displayName.length < STEAM_ACCOUNT_NAME_MIN || displayName.length > STEAM_ACCOUNT_NAME_MAX) {
      throw new BadRequestException({
        code: 'STEAM_ACCOUNT_NAME_INVALID',
        message: `Le pseudo doit contenir entre ${STEAM_ACCOUNT_NAME_MIN} et ${STEAM_ACCOUNT_NAME_MAX} caractères.`,
      });
    }
    return displayName;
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

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return (label || 'Équipe').slice(0, 190);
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
