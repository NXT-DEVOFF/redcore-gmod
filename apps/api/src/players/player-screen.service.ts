import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MIN_AGENT_VERSION, isAgentVersionSupported } from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { LiveStateService } from '../common/live-state.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { AgentScreenFrameDto } from '../agent/dto';

/** Duree de vie d'une demande d'observation (renouvelee par l'interface). */
const WATCH_TTL_MS = 15_000;
/** Une image plus vieille que ce delai n'est plus diffusee. */
const FRAME_TTL_MS = 10_000;
/** Duree de cache de l'identite joueur pour eviter une requete base a chaque poll. */
const PLAYER_REF_TTL_MS = 30_000;
/** Limites de la capture JPEG envoyee par l'agent (base64). */
const MAX_BASE64_CHARS = 800_000;
const MAX_FRAME_BYTES = 600_000;
const MIN_FRAME_BYTES = 64;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface StoredFrame {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png';
  capturedAt: number;
  width: number | null;
  height: number | null;
  bytes: number;
  /** Revision monotone (base horodatee) : evite de retransferer une image inchangee, meme apres redemarrage. */
  revision: number;
}

interface WatcherLease {
  expiresAt: number;
  playerId: string;
  steamId: string;
  serverId: string;
  actorId: string;
  actorLabel: string;
  ip: string | null;
  userAgent: string | null;
}

export interface ScreenAuditContext {
  ip?: string | null;
  userAgent?: string | null;
}

export interface ScreenFrameView {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png';
  capturedAt: string;
  width: number | null;
  height: number | null;
  bytes: number;
  revision: number;
}

/**
 * Observation ephemere de l'ecran en jeu d'un joueur.
 *
 * Les images vivent uniquement en memoire (jamais en base ni sur disque) et
 * seulement tant qu'un membre du staff renouvelle sa demande d'observation.
 * L'agent interroge les demandes actives puis pousse la derniere image.
 */
@Injectable()
export class PlayerScreenService {
  private readonly watchers = new Map<string, Map<string, WatcherLease>>();
  private readonly frames = new Map<string, StoredFrame>();
  private readonly playerRefs = new Map<string, { steamId: string; expiresAt: number }>();
  // Base horodatee : une nouvelle instance API ne reutilise pas les revisions
  // d'un processus precedent.
  private revisionCounter = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly audit: AuditService,
  ) {}

  private keyOf(serverId: string, steamId: string): string {
    return `${serverId}:${steamId}`;
  }

  private async logStop(lease: WatcherLease, reason: 'stopped' | 'lease_expired', context?: ScreenAuditContext): Promise<void> {
    await this.audit
      .log({
        actorId: lease.actorId,
        actorLabel: lease.actorLabel,
        action: 'player.screen.stop',
        targetType: 'player',
        targetId: lease.playerId,
        metadata: { steamId: lease.steamId, serverId: lease.serverId, reason },
        ip: context?.ip ?? lease.ip,
        userAgent: context?.userAgent ?? lease.userAgent,
      })
      .catch(() => undefined);
  }

  private prune(now = Date.now()): void {
    for (const [key, watchers] of this.watchers) {
      for (const [watcherId, lease] of watchers) {
        if (lease.expiresAt <= now) {
          watchers.delete(watcherId);
          void this.logStop(lease, 'lease_expired');
        }
      }
      if (watchers.size === 0) {
        this.watchers.delete(key);
        this.frames.delete(key);
      }
    }
    for (const [key, frame] of this.frames) {
      if (now - frame.capturedAt > FRAME_TTL_MS) this.frames.delete(key);
    }
    for (const [playerId, ref] of this.playerRefs) {
      if (ref.expiresAt <= now) this.playerRefs.delete(playerId);
    }
  }

  async watch(
    playerId: string,
    active: boolean,
    actor: AuthUser,
    context?: ScreenAuditContext,
  ): Promise<{ watching: boolean; serverId?: string; expiresAt?: string; ttlSec: number }> {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      select: { id: true, steamId: true, name: true },
    });
    if (!player) {
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }

    const now = Date.now();
    this.prune(now);
    this.playerRefs.set(player.id, { steamId: player.steamId, expiresAt: now + PLAYER_REF_TTL_MS });

    if (!active) {
      let stopped: WatcherLease | null = null;
      for (const [key, watchers] of this.watchers) {
        if (!key.endsWith(`:${player.steamId}`)) continue;
        const lease = watchers.get(actor.id);
        if (!lease) continue;
        watchers.delete(actor.id);
        stopped = stopped ?? lease;
        if (watchers.size === 0) {
          this.watchers.delete(key);
          this.frames.delete(key);
        }
      }
      if (stopped) await this.logStop(stopped, 'stopped', context);
      return { watching: false, ttlSec: WATCH_TTL_MS / 1000 };
    }

    const live = this.liveState.findPlayer(player.steamId);
    if (!live) {
      throw new ConflictException({
        code: 'PLAYER_OFFLINE',
        message: "Le joueur n'est pas connecte : aucune image d'ecran n'est disponible.",
      });
    }

    const snapshot = this.liveState.getSnapshot(live.serverId);
    let agentVersion = snapshot.agentVersion ?? null;
    if (!agentVersion) {
      const server = await this.prisma.gameServer.findUnique({
        where: { id: live.serverId },
        select: { agentVersion: true },
      });
      agentVersion = server?.agentVersion ?? null;
    }
    if (!isAgentVersionSupported(agentVersion)) {
      throw new ConflictException({
        code: 'AGENT_VERSION_UNSUPPORTED',
        message: agentVersion
          ? `L'agent GMod (version ${agentVersion}) doit etre mis a jour en version ${MIN_AGENT_VERSION} ou plus pour observer l'ecran.`
          : `La version de l'agent GMod est inconnue : la version ${MIN_AGENT_VERSION} ou plus est requise pour observer l'ecran.`,
      });
    }

    const key = this.keyOf(live.serverId, player.steamId);
    let watchers = this.watchers.get(key);
    if (!watchers) {
      watchers = new Map<string, WatcherLease>();
      this.watchers.set(key, watchers);
    }
    const wasWatching = watchers.has(actor.id);
    const expiresAt = now + WATCH_TTL_MS;
    watchers.set(actor.id, {
      expiresAt,
      playerId: player.id,
      steamId: player.steamId,
      serverId: live.serverId,
      actorId: actor.id,
      actorLabel: actor.email,
      ip: context?.ip ?? null,
      userAgent: context?.userAgent ?? null,
    });

    if (!wasWatching) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'player.screen.watch',
        targetType: 'player',
        targetId: player.id,
        metadata: { steamId: player.steamId, serverId: live.serverId },
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
      });
    }

    return {
      watching: true,
      serverId: live.serverId,
      expiresAt: new Date(expiresAt).toISOString(),
      ttlSec: WATCH_TTL_MS / 1000,
    };
  }

  async getScreen(
    playerId: string,
    actor: AuthUser,
    sinceRevision: number | null = null,
  ): Promise<{
    online: boolean;
    serverId: string | null;
    frame: ScreenFrameView | null;
    frameTtlSec: number;
    revision: number;
    unchanged: boolean;
  }> {
    const now = Date.now();
    let steamId: string;
    const cached = this.playerRefs.get(playerId);
    if (cached && cached.expiresAt > now) {
      steamId = cached.steamId;
    } else {
      const player = await this.prisma.player.findUnique({
        where: { id: playerId },
        select: { id: true, steamId: true },
      });
      if (!player) {
        throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
      }
      steamId = player.steamId;
      this.playerRefs.set(playerId, { steamId, expiresAt: now + PLAYER_REF_TTL_MS });
    }

    this.prune(now);
    const frameTtlSec = FRAME_TTL_MS / 1000;
    const live = this.liveState.findPlayer(steamId);
    if (!live) {
      return { online: false, serverId: null, frame: null, frameTtlSec, revision: 0, unchanged: false };
    }
    const key = this.keyOf(live.serverId, steamId);
    // Seul un porteur d'un bail d'observation actif recoit l'image : l'acces
    // reste ainsi toujours lie a une entree d'audit player.screen.watch.
    const lease = this.watchers.get(key)?.get(actor.id);
    const frame = lease && lease.expiresAt > now ? this.frames.get(key) ?? null : null;
    if (!frame) {
      return { online: true, serverId: live.serverId, frame: null, frameTtlSec, revision: 0, unchanged: false };
    }
    if (sinceRevision !== null && sinceRevision > 0 && sinceRevision === frame.revision) {
      // Le client connait deja cette revision : reponse minuscule sans image.
      return {
        online: true,
        serverId: live.serverId,
        frame: null,
        frameTtlSec,
        revision: frame.revision,
        unchanged: true,
      };
    }
    return {
      online: true,
      serverId: live.serverId,
      frame: {
        imageBase64: frame.imageBase64,
        mimeType: frame.mimeType,
        capturedAt: new Date(frame.capturedAt).toISOString(),
        width: frame.width,
        height: frame.height,
        bytes: frame.bytes,
        revision: frame.revision,
      },
      frameTtlSec,
      revision: frame.revision,
      unchanged: false,
    };
  }

  agentRequests(serverId: string): { requests: string[]; ttlSec: number } {
    const now = Date.now();
    this.prune(now);
    const prefix = `${serverId}:`;
    const requests: string[] = [];
    for (const [key, watchers] of this.watchers) {
      if (!key.startsWith(prefix) || watchers.size === 0) continue;
      requests.push(key.slice(prefix.length));
    }
    requests.sort();
    return { requests, ttlSec: WATCH_TTL_MS / 1000 };
  }

  ingestFrame(
    serverId: string,
    dto: AgentScreenFrameDto,
  ): { ok: true; stored: boolean } {
    const image = dto.image.trim();
    if (
      image.length > MAX_BASE64_CHARS ||
      image.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(image)
    ) {
      throw new BadRequestException({
        code: 'SCREEN_IMAGE_INVALID',
        message: "Image d'ecran invalide (base64 attendu, taille limitee).",
      });
    }

    const buffer = Buffer.from(image, 'base64');
    if (buffer.length < MIN_FRAME_BYTES || buffer.length > MAX_FRAME_BYTES) {
      throw new BadRequestException({
        code: 'SCREEN_IMAGE_INVALID',
        message: "Image d'ecran vide ou trop volumineuse.",
      });
    }

    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC);
    if (
      (dto.mimeType === 'image/jpeg' && !isJpeg) ||
      (dto.mimeType === 'image/png' && !isPng)
    ) {
      throw new BadRequestException({
        code: 'SCREEN_IMAGE_INVALID',
        message: "Le contenu de l'image ne correspond pas au format annonce.",
      });
    }

    const now = Date.now();
    this.prune(now);
    const key = this.keyOf(serverId, dto.steamId);
    const watchers = this.watchers.get(key);
    if (!watchers || watchers.size === 0) {
      return { ok: true, stored: false };
    }

    this.frames.set(key, {
      imageBase64: image,
      mimeType: dto.mimeType,
      capturedAt: now,
      width: dto.width && dto.width > 0 ? dto.width : null,
      height: dto.height && dto.height > 0 ? dto.height : null,
      bytes: buffer.length,
      revision: ++this.revisionCounter,
    });
    return { ok: true, stored: true };
  }
}
