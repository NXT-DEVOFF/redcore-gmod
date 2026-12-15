import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp } from './client-ip';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditInput {
  actorId?: string | null;
  actorLabel: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Journal d'audit : toute action administrative importante doit y laisser une
 * trace. Ne jamais y ecrire de secret (mot de passe, jeton, cle API).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId ?? null,
          actorLabel: input.actorLabel.slice(0, 190),
          action: input.action.slice(0, 96),
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          metadata: (input.metadata ?? undefined) as never,
          ip: input.ip?.slice(0, 64) ?? null,
          userAgent: input.userAgent?.slice(0, 512) ?? null,
        },
      });
    } catch (error) {
      // L'audit ne doit jamais casser l'action metier, mais doit etre visible.
      this.logger.error(`Echec d'ecriture du journal d'audit (${input.action}): ${String(error)}`);
    }
  }

  /** Contexte reseau utile pour tracer une action. */
  static context(req: Request): { ip: string | null; userAgent: string | null } {
    const ip = clientIp(req);
    return {
      ip: ip === 'unknown' ? null : ip,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }
}
