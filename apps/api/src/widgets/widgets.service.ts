import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, type DashboardLayout } from '@prisma/client';
import {
  DASHBOARD_WIDGETS,
  DEFAULT_DASHBOARD_WIDGETS,
  normalizeDashboardWidgets,
  resolveDashboardWidgets,
  type DashboardWidgetsView,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateWidgetsDto } from './dto';

/**
 * Composition personnelle du tableau de bord. Chaque compte dispose de sa
 * propre liste ordonnee de widgets actifs ; aucune donnee d'un autre compte
 * n'est exposee.
 */
@Injectable()
export class WidgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async current(actor: AuthUser): Promise<DashboardWidgetsView> {
    const row = await this.prisma.dashboardLayout.findUnique({ where: { userId: actor.id } });
    return this.view(row);
  }

  async update(input: UpdateWidgetsDto, actor: AuthUser): Promise<DashboardWidgetsView> {
    const widgets = normalizeDashboardWidgets(input.widgets);
    if (!widgets) {
      throw new BadRequestException({
        code: 'WIDGETS_INVALID',
        message: 'Composition de widgets invalide.',
      });
    }

    const { row, before } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.dashboardLayout.findUnique({ where: { userId: actor.id } });
      const previous = existing ? resolveDashboardWidgets(existing.widgets) : [...DEFAULT_DASHBOARD_WIDGETS];
      const saved = await tx.dashboardLayout.upsert({
        where: { userId: actor.id },
        create: {
          userId: actor.id,
          widgets: widgets as Prisma.InputJsonValue,
        },
        update: {
          widgets: widgets as Prisma.InputJsonValue,
        },
      });
      return { row: saved, before: previous };
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'widgets.updated',
      targetType: 'dashboard_layout',
      targetId: actor.id,
      metadata: {
        before: { widgets: before },
        after: { widgets },
      },
    });

    return this.view(row);
  }

  private view(row: DashboardLayout | null): DashboardWidgetsView {
    return {
      widgets: row ? resolveDashboardWidgets(row.widgets) : [...DEFAULT_DASHBOARD_WIDGETS],
      available: DASHBOARD_WIDGETS,
      defaults: [...DEFAULT_DASHBOARD_WIDGETS],
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }
}
