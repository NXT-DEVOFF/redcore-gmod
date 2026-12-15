import { Injectable, NotFoundException } from '@nestjs/common';
import { MODULE_BY_KEY } from '@redcore/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from './audit.service';
import type { AuthUser } from './types';

export type ModuleStateSource = 'settings' | 'marketplace';

export interface ModuleStateToggleResult {
  key: string;
  enabled: boolean;
  previous: boolean;
  changed: boolean;
}

/**
 * Proprietaire unique de l'etat persiste des modules (ModuleState). Les
 * surfaces Parametres et Marketplace passent toutes deux par ce service pour
 * garder le meme etat et le meme format d'audit `module.toggled`.
 */
@Injectable()
export class ModuleStateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async setEnabled(
    key: string,
    enabled: boolean,
    actor: AuthUser,
    source: ModuleStateSource,
  ): Promise<ModuleStateToggleResult> {
    const module = MODULE_BY_KEY[key];
    if (!module) {
      throw new NotFoundException({ code: 'MODULE_NOT_FOUND', message: 'Module introuvable.' });
    }

    const existing = await this.prisma.moduleState.findUnique({ where: { moduleKey: key } });
    const previous = existing?.enabled ?? true;
    const changed = previous !== enabled;

    if (changed) {
      await this.prisma.moduleState.upsert({
        where: { moduleKey: key },
        create: { moduleKey: key, enabled, updatedById: actor.id },
        update: { enabled, updatedById: actor.id },
      });
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'module.toggled',
        targetType: 'module',
        targetId: key,
        metadata: {
          enabled,
          previous,
          status: module.status,
          phase: module.phase,
          source,
        },
      });
    }

    return { key, enabled, previous, changed };
  }
}
