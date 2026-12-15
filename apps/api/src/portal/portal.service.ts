import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PortalPost } from '@prisma/client';
import { PORTAL_POST_EXCERPT_MAX, PORTAL_POST_TITLE_MAX, type PortalPostStatus } from '@redcore/shared';
import { LiveStateService } from '../common/live-state.service';
import type { AuthUser } from '../common/types';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { livePlayerCount } from '../servers/servers.mapper';

export interface PortalPostView {
  id: string;
  title: string;
  excerpt: string | null;
  content: string;
  status: PortalPostStatus;
  pinned: boolean;
  authorLabel: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PortalServerPublicView {
  slug: string;
  name: string;
  description: string | null;
  status: string;
  maxPlayers: number;
  playersOnline: number;
  maintenance: boolean;
}

export interface PortalOverview {
  stats: {
    serversTotal: number;
    serversOnline: number;
    serversMaintenance: number;
    playersOnline: number;
  };
  servers: PortalServerPublicView[];
  posts: PortalPostView[];
}

interface CreatePostInput {
  title: string;
  excerpt?: string;
  content: string;
  pinned?: boolean;
  status?: PortalPostStatus;
}

interface UpdatePostInput {
  title?: string;
  excerpt?: string;
  content?: string;
  pinned?: boolean;
  status?: PortalPostStatus;
}

/**
 * Portail joueur : lecture publique (serveurs de production + actualites
 * publiees) et gestion staff des actualites. Aucune donnee personnelle de
 * joueur n'est exposee sans compte.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
  ) {}

  async publicOverview(): Promise<PortalOverview> {
    const [servers, posts] = await Promise.all([
      this.prisma.gameServer.findMany({
        where: { environment: 'PRODUCTION' },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
          status: true,
          maxPlayers: true,
          maintenance: true,
          agentLastSeenAt: true,
        },
      }),
      this.prisma.portalPost.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
        take: 20,
      }),
    ]);

    const threshold = env.agentOfflineAfterSec * 1000;
    const serverViews: PortalServerPublicView[] = servers.map((server) => {
      const live = this.liveState.getSnapshot(server.id);
      const agentOnline =
        live.connected ||
        Boolean(server.agentLastSeenAt && Date.now() - server.agentLastSeenAt.getTime() < threshold);
      const status = server.maintenance
        ? 'MAINTENANCE'
        : agentOnline
          ? 'ONLINE'
          : server.status === 'ONLINE'
            ? 'OFFLINE'
            : server.status;
      const playersOnline = agentOnline ? livePlayerCount(live) : 0;
      return {
        slug: server.slug,
        name: server.name,
        description: server.description,
        status,
        maxPlayers: server.maxPlayers,
        playersOnline,
        maintenance: server.maintenance,
      };
    });

    return {
      stats: {
        serversTotal: serverViews.length,
        serversOnline: serverViews.filter((server) => server.status === 'ONLINE').length,
        serversMaintenance: serverViews.filter((server) => server.maintenance).length,
        playersOnline: serverViews.reduce((sum, server) => sum + server.playersOnline, 0),
      },
      servers: serverViews,
      posts: posts.map((post) => this.toView(post)),
    };
  }

  async listPosts(): Promise<{
    posts: PortalPostView[];
    stats: { total: number; published: number; drafts: number };
  }> {
    const [posts, total, published, drafts] = await Promise.all([
      this.prisma.portalPost.findMany({
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
      this.prisma.portalPost.count(),
      this.prisma.portalPost.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.portalPost.count({ where: { status: 'DRAFT' } }),
    ]);
    return {
      posts: posts.map((post) => this.toView(post)),
      stats: { total, published, drafts },
    };
  }

  async createPost(input: CreatePostInput, actor: AuthUser): Promise<PortalPostView> {
    const title = this.cleanTitle(input.title);
    const content = this.cleanContent(input.content);
    const excerpt = this.cleanExcerpt(input.excerpt);
    const status = input.status ?? 'DRAFT';
    const post = await this.prisma.portalPost.create({
      data: {
        title,
        excerpt,
        content,
        status,
        pinned: input.pinned ?? false,
        authorId: actor.id,
        authorLabel: this.authorLabel(actor),
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
      },
    });
    return this.toView(post);
  }

  async updatePost(id: string, input: UpdatePostInput, actor: AuthUser): Promise<PortalPostView> {
    const existing = await this.prisma.portalPost.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PORTAL_POST_NOT_FOUND',
        message: 'Actualite introuvable.',
      });
    }

    const title = input.title !== undefined ? this.cleanTitle(input.title) : existing.title;
    const content = input.content !== undefined ? this.cleanContent(input.content) : existing.content;
    const excerpt = input.excerpt !== undefined ? this.cleanExcerpt(input.excerpt) : existing.excerpt;
    const status = input.status ?? existing.status;

    let publishedAt = existing.publishedAt;
    if (status === 'PUBLISHED' && !publishedAt) publishedAt = new Date();
    if (status === 'DRAFT') publishedAt = null;

    const updated = await this.prisma.portalPost.update({
      where: { id: existing.id },
      data: {
        title,
        excerpt,
        content,
        pinned: input.pinned ?? existing.pinned,
        status,
        publishedAt,
        authorId: existing.authorId ?? actor.id,
      },
    });
    return this.toView(updated);
  }

  async deletePost(id: string): Promise<{ success: true; id: string }> {
    const existing = await this.prisma.portalPost.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PORTAL_POST_NOT_FOUND',
        message: 'Actualite introuvable.',
      });
    }
    await this.prisma.portalPost.delete({ where: { id: existing.id } });
    return { success: true, id: existing.id };
  }

  private cleanTitle(value: string): string {
    const title = value.trim();
    if (title.length < 3 || title.length > PORTAL_POST_TITLE_MAX) {
      throw new BadRequestException({
        code: 'PORTAL_POST_TITLE_INVALID',
        message: `Le titre doit contenir entre 3 et ${PORTAL_POST_TITLE_MAX} caracteres.`,
      });
    }
    return title;
  }

  private cleanContent(value: string): string {
    const content = value.trim();
    if (!content) {
      throw new BadRequestException({
        code: 'PORTAL_POST_CONTENT_EMPTY',
        message: "Le contenu de l'actualite est vide.",
      });
    }
    return content;
  }

  private cleanExcerpt(value: string | undefined): string | null {
    const excerpt = value?.trim() ?? '';
    if (!excerpt) return null;
    if (excerpt.length > PORTAL_POST_EXCERPT_MAX) {
      throw new BadRequestException({
        code: 'PORTAL_POST_EXCERPT_TOO_LONG',
        message: `Le resume ne doit pas depasser ${PORTAL_POST_EXCERPT_MAX} caracteres.`,
      });
    }
    return excerpt;
  }

  private authorLabel(actor: AuthUser): string {
    return (actor.displayName.trim() || actor.email).slice(0, 190);
  }

  private toView(post: PortalPost): PortalPostView {
    return {
      id: post.id,
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
      status: post.status,
      pinned: post.pinned,
      authorLabel: post.authorLabel,
      publishedAt: post.publishedAt?.toISOString() ?? null,
      createdAt: post.createdAt.toISOString(),
      updatedAt: post.updatedAt.toISOString(),
    };
  }
}
