import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('audit')
@Controller('audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions('audit.view')
  @ApiOperation({ summary: "Journal d'audit des actions sensibles" })
  async list(
    @Query('limit') limit?: string,
    @Query('page') page?: string,
    @Query('action') action?: string,
    @Query('actor') actor?: string,
    @Query('targetType') targetType?: string,
  ) {
    const take = Math.min(Math.max(Number.parseInt(limit ?? '60', 10) || 60, 1), 200);
    const currentPage = Math.max(Number.parseInt(page ?? '1', 10) || 1, 1);
    const where = {
      ...(action ? { action: { contains: action } } : {}),
      ...(actor ? { actorLabel: { contains: actor } } : {}),
      ...(targetType ? { targetType } : {}),
    };

    const [entries, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (currentPage - 1) * take,
        take,
        include: { actor: { select: { id: true, displayName: true, email: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      total,
      page: currentPage,
      pageSize: take,
      entries: entries.map((entry) => ({
        id: entry.id,
        actorId: entry.actorId,
        actorLabel: entry.actorLabel,
        actorName: entry.actor?.displayName ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        metadata: entry.metadata,
        ip: entry.ip,
        at: entry.createdAt.toISOString(),
      })),
    };
  }
}
