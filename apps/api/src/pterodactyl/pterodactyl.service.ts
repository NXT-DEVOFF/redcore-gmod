import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, normalizeHttpBaseUrl, readJsonLimited } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';

const REQUEST_TIMEOUT_MS = 15_000;

export class PterodactylError extends ServiceUnavailableException {
  constructor(code: string, message: string, details?: unknown) {
    super({ code, message, details });
  }
}

interface PanelConfig {
  baseUrl: string;
  applicationKey: string;
  clientKey: string;
}

export interface RemoteServer {
  id: number;
  identifier: string;
  name: string;
  node: string | null;
  status: string | null;
  suspended: boolean;
}

export interface RemoteResources {
  state: string;
  suspended: boolean;
  memoryBytes: number;
  cpuPercent: number;
  diskBytes: number;
  networkRxBytes: number;
  networkTxBytes: number;
  uptimeMs: number;
}

/**
 * Client du panel Pterodactyl.
 *
 * - Cle "application"  : lecture de l'inventaire (association des serveurs).
 * - Cle "client"       : ressources, alimentation, commandes.
 *
 * Les cles sont dechiffrees uniquement en memoire, cote serveur. Elles ne sont
 * jamais renvoyees au navigateur ni journalisees.
 */
@Injectable()
export class PterodactylService {
  private readonly logger = new Logger('Pterodactyl');

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async getConfig(): Promise<PanelConfig | null> {
    const record = await this.prisma.pterodactylIntegration.findFirst();
    if (!record || !record.enabled) return null;
    let baseUrl: string;
    try {
      baseUrl = normalizeHttpBaseUrl(record.baseUrl);
    } catch {
      throw new PterodactylError(
        'PTERODACTYL_URL_INVALID',
        "L'URL du panel Pterodactyl est invalide. Reenregistrez-la dans les parametres.",
      );
    }
    try {
      return {
        baseUrl,
        applicationKey: this.crypto.decrypt(record.encryptedApplicationKey),
        clientKey: this.crypto.decrypt(record.encryptedClientKey),
      };
    } catch (error) {
      this.logger.error(`Secrets Pterodactyl illisibles : ${String(error)}`);
      throw new PterodactylError(
        'PTERODACTYL_SECRET_UNREADABLE',
        "Les cles Pterodactyl ne peuvent pas etre dechiffrees. Reenregistrez-les.",
      );
    }
  }

  async isConfigured(): Promise<boolean> {
    return (await this.prisma.pterodactylIntegration.count({ where: { enabled: true } })) > 0;
  }

  async saveConfig(input: {
    baseUrl: string;
    applicationKey?: string;
    clientKey?: string;
    enabled: boolean;
    updatedById: string;
  }): Promise<void> {
    let baseUrl: string;
    try {
      baseUrl = normalizeHttpBaseUrl(input.baseUrl);
    } catch (error) {
      throw new PterodactylError(
        'PTERODACTYL_URL_INVALID',
        error instanceof Error ? error.message : "URL du panel invalide.",
      );
    }
    const existing = await this.prisma.pterodactylIntegration.findFirst();

    const encryptedApplicationKey = input.applicationKey
      ? this.crypto.encrypt(input.applicationKey.trim())
      : existing?.encryptedApplicationKey;
    const encryptedClientKey = input.clientKey
      ? this.crypto.encrypt(input.clientKey.trim())
      : existing?.encryptedClientKey;

    if (!encryptedApplicationKey || !encryptedClientKey) {
      throw new PterodactylError(
        'PTERODACTYL_KEYS_REQUIRED',
        "Les deux cles (application et client) sont requises lors de la premiere configuration.",
      );
    }

    if (existing) {
      await this.prisma.pterodactylIntegration.update({
        where: { id: existing.id },
        data: {
          baseUrl,
          encryptedApplicationKey,
          encryptedClientKey,
          enabled: input.enabled,
          updatedById: input.updatedById,
        },
      });
      return;
    }
    await this.prisma.pterodactylIntegration.create({
      data: {
        baseUrl,
        encryptedApplicationKey,
        encryptedClientKey,
        enabled: input.enabled,
        updatedById: input.updatedById,
      },
    });
  }

  async describeConfig(): Promise<{
    configured: boolean;
    enabled: boolean;
    baseUrl: string | null;
    applicationKeyMasked: string | null;
    clientKeyMasked: string | null;
    updatedAt: string | null;
  }> {
    const record = await this.prisma.pterodactylIntegration.findFirst();
    if (!record) {
      return {
        configured: false,
        enabled: false,
        baseUrl: null,
        applicationKeyMasked: null,
        clientKeyMasked: null,
        updatedAt: null,
      };
    }
    return {
      configured: true,
      enabled: record.enabled,
      baseUrl: record.baseUrl,
      applicationKeyMasked: this.maskSecret(record.encryptedApplicationKey),
      clientKeyMasked: this.maskSecret(record.encryptedClientKey),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  /** Ne jamais exposer la cle : on n'affiche que son prefixe applicatif connu. */
  private maskSecret(encrypted: string): string {
    try {
      const plain = this.crypto.decrypt(encrypted);
      const prefix = plain.slice(0, plain.indexOf('_', 4) + 1 || 5);
      return `${prefix}••••••••`;
    } catch {
      return '••••••••';
    }
  }

  async test(): Promise<{
    ok: boolean;
    latencyMs: number;
    application: { reachable: boolean; message: string };
    client: { reachable: boolean; message: string };
  }> {
    const config = await this.requireConfig();
    const startedAt = Date.now();

    const check = async (key: string, path: string): Promise<{ reachable: boolean; message: string }> => {
      try {
        const response = await this.fetchPanel(config.baseUrl, path, key, { method: 'GET' });
        if (!response.ok) {
          return {
            reachable: false,
            message:
              response.status === 401 || response.status === 403
                ? 'Cle refusee par le panel (401/403).'
                : `Panel a repondu HTTP ${response.status}.`,
          };
        }
        return { reachable: true, message: 'Connexion etablie.' };
      } catch (error) {
        return {
          reachable: false,
          message: error instanceof Error ? error.message : 'Panel injoignable.',
        };
      }
    };

    const [application, client] = await Promise.all([
      check(config.applicationKey, '/api/application/servers?per_page=1'),
      check(config.clientKey, '/api/client'),
    ]);

    return { ok: application.reachable && client.reachable, latencyMs: Date.now() - startedAt, application, client };
  }

  async listRemoteServers(): Promise<RemoteServer[]> {
    const config = await this.requireConfig();
    const payload = await this.requestJson<{ data?: RawServer[] }>(
      config,
      'application',
      '/api/application/servers?per_page=100',
    );
    return (payload.data ?? []).map((entry) => ({
      id: entry.attributes.id,
      identifier: entry.attributes.identifier,
      name: entry.attributes.name,
      node: entry.attributes.node ?? null,
      status: entry.attributes.status ?? null,
      suspended: Boolean(entry.attributes.suspended),
    }));
  }

  async getResources(identifier: string): Promise<RemoteResources> {
    const config = await this.requireConfig();
    const payload = await this.requestJson<{
      attributes?: {
        current_state?: string;
        is_suspended?: boolean;
        resources?: {
          memory_bytes?: number;
          cpu_absolute?: number;
          disk_bytes?: number;
          network_rx_bytes?: number;
          network_tx_bytes?: number;
          uptime?: number;
        };
      };
    }>(config, 'client', `/api/client/servers/${encodeURIComponent(identifier)}/resources`);

    const attributes = payload.attributes ?? {};
    const resources = attributes.resources ?? {};
    return {
      state: attributes.current_state ?? 'unknown',
      suspended: Boolean(attributes.is_suspended),
      memoryBytes: resources.memory_bytes ?? 0,
      cpuPercent: resources.cpu_absolute ?? 0,
      diskBytes: resources.disk_bytes ?? 0,
      networkRxBytes: resources.network_rx_bytes ?? 0,
      networkTxBytes: resources.network_tx_bytes ?? 0,
      uptimeMs: resources.uptime ?? 0,
    };
  }

  async power(identifier: string, signal: 'start' | 'stop' | 'restart' | 'kill'): Promise<void> {
    const config = await this.requireConfig();
    const response = await this.fetchPanel(
      config.baseUrl,
      `/api/client/servers/${encodeURIComponent(identifier)}/power`,
      config.clientKey,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signal }),
      },
    );
    if (!response.ok) throw await this.toError(response);
  }

  async sendCommand(identifier: string, command: string): Promise<void> {
    const config = await this.requireConfig();
    const response = await this.fetchPanel(
      config.baseUrl,
      `/api/client/servers/${encodeURIComponent(identifier)}/command`,
      config.clientKey,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      },
    );
    if (!response.ok) throw await this.toError(response);
  }

  // ------------------------------------------------------------- transport

  private async requireConfig(): Promise<PanelConfig> {
    const config = await this.getConfig();
    if (!config) {
      throw new PterodactylError(
        'PTERODACTYL_NOT_CONFIGURED',
        "L'integration Pterodactyl n'est pas configuree. Renseignez l'URL du panel et les deux cles API dans Parametres > Integrations.",
      );
    }
    return config;
  }

  private async requestJson<T>(
    config: PanelConfig,
    kind: 'application' | 'client',
    path: string,
  ): Promise<T> {
    const key = kind === 'application' ? config.applicationKey : config.clientKey;
    const response = await this.fetchPanel(config.baseUrl, path, key, { method: 'GET' });
    if (!response.ok) throw await this.toError(response);
    try {
      return await readJsonLimited<T>(response, 5_000_000);
    } catch {
      throw new PterodactylError(
        'PTERODACTYL_INVALID_RESPONSE',
        'Le panel Pterodactyl a renvoye une reponse illisible ou trop volumineuse.',
      );
    }
  }

  private async fetchPanel(
    baseUrl: string,
    path: string,
    key: string,
    init: RequestInit,
  ): Promise<Response> {
    try {
      return await fetchWithTimeout(
        `${baseUrl}${path}`,
        {
          ...init,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${key}`,
            ...(init.headers ?? {}),
          },
        },
        REQUEST_TIMEOUT_MS,
      );
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Le panel Pterodactyl ne repond pas dans le delai imparti.'
          : 'Impossible de joindre le panel Pterodactyl.';
      this.logger.warn(`Panel Pterodactyl injoignable : ${reason}`);
      throw new PterodactylError('PTERODACTYL_UNREACHABLE', reason);
    }
  }

  private async toError(response: Response): Promise<PterodactylError> {
    if (response.status === 401 || response.status === 403) {
      return new PterodactylError(
        'PTERODACTYL_UNAUTHORIZED',
        'Les cles API Pterodactyl sont refusees (401/403).',
      );
    }
    if (response.status === 404) {
      return new PterodactylError(
        'PTERODACTYL_NOT_FOUND',
        'Serveur ou ressource introuvable sur le panel Pterodactyl.',
      );
    }
    if (response.status === 429) {
      return new PterodactylError(
        'PTERODACTYL_RATE_LIMITED',
        'Limite de requetes du panel Pterodactyl atteinte. Reessayez dans un instant.',
      );
    }
    return new PterodactylError(
      'PTERODACTYL_ERROR',
      `Le panel Pterodactyl a repondu HTTP ${response.status}.`,
    );
  }
}

interface RawServer {
  attributes: {
    id: number;
    identifier: string;
    name: string;
    node?: string | null;
    status?: string | null;
    suspended?: boolean;
  };
}
