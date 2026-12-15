import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { clientIp } from '../common/client-ip';
import { CryptoService } from '../common/crypto.service';
import type { AgentContext, RequestWithUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';

const FAILURE_WINDOW_MS = 60_000;
const MAX_FAILURES_PER_WINDOW = 40;
const MAX_TRACKED_IPS = 5_000;

/**
 * Authentification de l'addon Lua installe sur le serveur de jeu.
 *
 * - jeton fourni par x-redcore-server / x-redcore-token, jamais en clair en base ;
 * - comparaison timing-safe de l'empreinte SHA-256 ;
 * - message d'erreur generique (aucune enumeration de serveurs) ;
 * - limiteur de tentatives par adresse IP pour ralentir le bourrage de jetons.
 */
@Injectable()
export class AgentAuthGuard implements CanActivate {
  private readonly failures = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const ip = clientIp(request);
    this.assertNotThrottled(ip);

    const serverId = this.header(request, 'x-redcore-server');
    const token = this.header(request, 'x-redcore-token');

    if (!serverId || !token) {
      this.noteFailure(ip);
      throw new UnauthorizedException({
        code: 'AGENT_AUTH_MISSING',
        message: 'En-tetes x-redcore-server et x-redcore-token requis.',
      });
    }

    const server = await this.prisma.gameServer.findUnique({
      where: { id: serverId },
      select: { id: true, name: true, slug: true, environment: true, agentTokenHash: true },
    });

    if (
      !server ||
      !server.agentTokenHash ||
      !this.crypto.safeEqualHash(this.crypto.hashToken(token), server.agentTokenHash)
    ) {
      this.noteFailure(ip);
      throw new UnauthorizedException({
        code: 'AGENT_AUTH_INVALID',
        message: 'Authentification agent invalide.',
      });
    }

    this.failures.delete(ip);

    const agent: AgentContext = {
      id: server.id,
      name: server.name,
      slug: server.slug,
      environment: server.environment,
    };
    request.agentServer = agent;
    return true;
  }

  private header(request: RequestWithUser, name: string): string | null {
    const value = request.headers[name];
    if (Array.isArray(value)) return value[0] ?? null;
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  }

  private assertNotThrottled(ip: string): void {
    const entry = this.failures.get(ip);
    if (!entry) return;
    if (entry.resetAt <= Date.now()) {
      this.failures.delete(ip);
      return;
    }
    if (entry.count >= MAX_FAILURES_PER_WINDOW) {
      const retryAfterSec = Math.ceil((entry.resetAt - Date.now()) / 1000);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: 'AGENT_AUTH_THROTTLED',
          message: `Trop de tentatives agent invalides. Reessayez dans ${retryAfterSec}s.`,
          details: { retryAfterSec },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private noteFailure(ip: string): void {
    const now = Date.now();
    if (!this.failures.has(ip) && this.failures.size >= MAX_TRACKED_IPS) {
      // Empeche une growth illimitee de la Map via des IP forgees.
      for (const [key, entry] of this.failures) {
        if (entry.resetAt <= now) this.failures.delete(key);
      }
      if (this.failures.size >= MAX_TRACKED_IPS) {
        const oldest = this.failures.keys().next().value;
        if (oldest) this.failures.delete(oldest);
      }
    }
    const entry = this.failures.get(ip);
    if (!entry || entry.resetAt <= now) {
      this.failures.set(ip, { count: 1, resetAt: now + FAILURE_WINDOW_MS });
      return;
    }
    entry.count += 1;
  }
}
