import { Injectable } from '@nestjs/common';
import {
  MODULE_BY_KEY,
  REDCORE_MODULES,
  hasPermission,
  marketplaceGroups,
  marketplaceModuleView,
  marketplaceStats,
  type MarketplaceChange,
  type MarketplaceView,
} from '@redcore/shared';
import { ModuleStateService } from '../common/module-state.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateMarketplaceModuleDto } from './dto';

interface MarketplaceAuditRow {
  id: string;
  actorLabel: string;
  targetId: string | null;
  metadata: unknown;
  createdAt: Date;
}

/**
 * Marketplace de modules : catalogue local du registre REDCORE enrichi de
 * l'etat persiste des modules (ModuleState). Aucun catalogue externe n'est
 * simule ; desactiver un module le masque de la navigation et des acces
 * rapides, et chaque changement est journalise dans l'audit.
 */
@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleStates: ModuleStateService,
  ) {}

  async overview(actor: AuthUser): Promise<MarketplaceView> {
    const canViewChanges = hasPermission(actor.permissions, 'audit.view');
    const states = await this.prisma.moduleState.findMany();
    const changes: MarketplaceAuditRow[] = canViewChanges
      ? await this.prisma.auditLog.findMany({
          where: { action: 'module.toggled', targetType: 'module' },
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: { id: true, actorLabel: true, targetId: true, metadata: true, createdAt: true },
        })
      : [];

    const byKey = new Map(states.map((state) => [state.moduleKey, state]));
    const modules = REDCORE_MODULES.map((module) => {
      const state = byKey.get(module.key);
      return marketplaceModuleView(
        module,
        state ? { enabled: state.enabled, updatedAt: state.updatedAt.toISOString() } : null,
        actor.permissions,
      );
    });

    return {
      modules,
      groups: marketplaceGroups(modules),
      stats: marketplaceStats(modules),
      recentChanges: changes.flatMap((entry) => {
        const change = this.toChange(entry);
        return change ? [change] : [];
      }),
    };
  }

  async toggle(key: string, input: UpdateMarketplaceModuleDto, actor: AuthUser): Promise<MarketplaceView> {
    await this.moduleStates.setEnabled(key, input.enabled, actor, 'marketplace');
    return this.overview(actor);
  }

  private toChange(entry: MarketplaceAuditRow): MarketplaceChange | null {
    const metadata =
      entry.metadata && typeof entry.metadata === 'object'
        ? (entry.metadata as Record<string, unknown>)
        : {};
    if (typeof metadata.enabled !== 'boolean') return null;
    const moduleKey = entry.targetId ?? '';
    return {
      id: entry.id,
      actorLabel: entry.actorLabel,
      moduleKey,
      moduleLabel: MODULE_BY_KEY[moduleKey]?.label ?? moduleKey,
      enabled: metadata.enabled,
      at: entry.createdAt.toISOString(),
    };
  }
}
