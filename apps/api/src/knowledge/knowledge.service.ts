import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type KnowledgeArticle } from '@prisma/client';
import {
  KNOWLEDGE_CATEGORY_KEYS,
  KNOWLEDGE_MAX_ARTICLES,
  KNOWLEDGE_QUERY_MAX,
  KNOWLEDGE_STATUS_KEYS,
  hasPermission,
  knowledgeCategoryLabel,
  knowledgeStatusLabel,
  type KnowledgeArticleView,
  type KnowledgeCategory,
  type KnowledgeStatus,
  type KnowledgeView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateKnowledgeArticleDto, UpdateKnowledgeArticleDto } from './dto';

export interface KnowledgeSnapshot {
  title: string;
  content: string;
  category: KnowledgeCategory;
  status: KnowledgeStatus;
  pinned: boolean;
}

export interface KnowledgeUpdateResult {
  article: KnowledgeArticleView;
  changed: boolean;
  changedFields: string[];
  before: KnowledgeSnapshot | null;
  after: KnowledgeSnapshot;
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

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    q: unknown,
    category: unknown,
    status: unknown,
    actor: AuthUser,
  ): Promise<KnowledgeView> {
    const canManage = hasPermission(actor.permissions, 'knowledge.manage');
    // Les brouillons ne sont visibles que par les porteurs de knowledge.manage.
    const visibilityWhere: Prisma.KnowledgeArticleWhereInput = canManage
      ? {}
      : { status: { in: ['PUBLISHED', 'ARCHIVED'] } };
    const where: Prisma.KnowledgeArticleWhereInput = { ...visibilityWhere };

    const query = queryText(q, 'q');
    if (query.length > KNOWLEDGE_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${KNOWLEDGE_QUERY_MAX} caractères.`,
      });
    }
    if (query) {
      where.OR = [
        { title: { contains: query } },
        { content: { contains: query } },
        { authorLabel: { contains: query } },
      ];
    }

    const categoryFilter = queryText(category, 'category').toUpperCase();
    if (categoryFilter) {
      if (!KNOWLEDGE_CATEGORY_KEYS.includes(categoryFilter as KnowledgeCategory)) {
        throw new BadRequestException({
          code: 'INVALID_CATEGORY',
          message: 'Catégorie d’article invalide.',
        });
      }
      where.category = categoryFilter as KnowledgeCategory;
    }

    const statusFilter = queryText(status, 'status').toUpperCase();
    if (statusFilter) {
      if (!KNOWLEDGE_STATUS_KEYS.includes(statusFilter as KnowledgeStatus)) {
        throw new BadRequestException({
          code: 'INVALID_STATUS',
          message: 'Statut d’article invalide.',
        });
      }
      if (statusFilter === 'DRAFT' && !canManage) {
        throw new ForbiddenException({
          code: 'KNOWLEDGE_DRAFT_FORBIDDEN',
          message: 'Les brouillons sont réservés aux porteurs de knowledge.manage.',
        });
      }
      where.status = statusFilter as KnowledgeStatus;
    }

    const [articles, groupedStatus] = await Promise.all([
      this.prisma.knowledgeArticle.findMany({
        where,
        orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
        take: KNOWLEDGE_MAX_ARTICLES,
      }),
      this.prisma.knowledgeArticle.groupBy({
        by: ['status'],
        where: visibilityWhere,
        _count: { _all: true },
      }),
    ]);

    const counts: Record<KnowledgeStatus, number> = {
      DRAFT: 0,
      PUBLISHED: 0,
      ARCHIVED: 0,
    };
    for (const row of groupedStatus) {
      counts[row.status as KnowledgeStatus] = row._count._all;
    }

    return {
      articles: articles.map((article) => this.toView(article)),
      stats: {
        total: counts.DRAFT + counts.PUBLISHED + counts.ARCHIVED,
        draft: counts.DRAFT,
        published: counts.PUBLISHED,
        archived: counts.ARCHIVED,
      },
    };
  }

  async create(dto: CreateKnowledgeArticleDto, actor: AuthUser): Promise<KnowledgeArticleView> {
    const count = await this.prisma.knowledgeArticle.count();
    if (count >= KNOWLEDGE_MAX_ARTICLES) {
      throw new BadRequestException({
        code: 'KNOWLEDGE_LIMIT',
        message: `Limite de ${KNOWLEDGE_MAX_ARTICLES} articles atteinte : supprimez un article avant d’en créer un nouveau.`,
      });
    }

    const article = await this.prisma.knowledgeArticle.create({
      data: {
        title: dto.title,
        content: dto.content,
        category: dto.category,
        status: dto.status ?? 'DRAFT',
        pinned: dto.pinned ?? false,
        authorId: actor.id,
        authorLabel: this.authorLabel(actor),
      },
    });
    return this.toView(article);
  }

  async update(id: string, dto: UpdateKnowledgeArticleDto): Promise<KnowledgeUpdateResult> {
    const existing = await this.prisma.knowledgeArticle.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'KNOWLEDGE_ARTICLE_NOT_FOUND',
        message: 'Article introuvable.',
      });
    }

    const nextTitle = dto.title ?? existing.title;
    const nextContent = dto.content ?? existing.content;
    const nextCategory = (dto.category ?? existing.category) as KnowledgeCategory;
    const nextStatus = (dto.status ?? existing.status) as KnowledgeStatus;
    const nextPinned = dto.pinned ?? existing.pinned;

    const changedFields: string[] = [];
    if (nextTitle !== existing.title) changedFields.push('title');
    if (nextContent !== existing.content) changedFields.push('content');
    if (nextCategory !== existing.category) changedFields.push('category');
    if (nextStatus !== existing.status) changedFields.push('status');
    if (nextPinned !== existing.pinned) changedFields.push('pinned');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        article: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    let updated: KnowledgeArticle;
    try {
      updated = await this.prisma.knowledgeArticle.update({
        where: { id },
        data: {
          title: nextTitle,
          content: nextContent,
          category: nextCategory,
          status: nextStatus,
          pinned: nextPinned,
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'KNOWLEDGE_ARTICLE_NOT_FOUND',
          message: 'Article introuvable.',
        });
      }
      throw error;
    }

    return {
      article: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<KnowledgeArticleView> {
    const existing = await this.prisma.knowledgeArticle.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'KNOWLEDGE_ARTICLE_NOT_FOUND',
        message: 'Article introuvable.',
      });
    }
    try {
      await this.prisma.knowledgeArticle.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'KNOWLEDGE_ARTICLE_NOT_FOUND',
          message: 'Article introuvable.',
        });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private snapshot(article: KnowledgeArticle): KnowledgeSnapshot {
    return {
      title: article.title,
      content: article.content,
      category: article.category as KnowledgeCategory,
      status: article.status as KnowledgeStatus,
      pinned: article.pinned,
    };
  }

  private toView(article: KnowledgeArticle): KnowledgeArticleView {
    return {
      id: article.id,
      title: article.title,
      content: article.content,
      category: article.category as KnowledgeCategory,
      categoryLabel: knowledgeCategoryLabel(article.category),
      status: article.status as KnowledgeStatus,
      statusLabel: knowledgeStatusLabel(article.status),
      pinned: article.pinned,
      authorId: article.authorId,
      authorLabel: article.authorLabel,
      createdAt: article.createdAt.toISOString(),
      updatedAt: article.updatedAt.toISOString(),
    };
  }
}
