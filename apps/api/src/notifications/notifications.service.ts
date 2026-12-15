import { Injectable, Logger } from '@nestjs/common';
import type { NotificationLevel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export interface NotifyInput {
  userIds: string[];
  level: NotificationLevel;
  title: string;
  body: string;
  link?: string | null;
}

/** Seuls les liens internes sont acceptes : jamais de javascript: ni //host. */
function safeInternalLink(value: string | null | undefined): string | null {
  if (!value) return null;
  const link = value.trim();
  if (link.length === 0 || link.length > 512) return null;
  if (!link.startsWith('/') || link.startsWith('//')) return null;
  if (/[\u0000-\u001f\u007f]/.test(link)) return null;
  return link;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    const targets = [...new Set(input.userIds)].filter(Boolean);
    if (targets.length === 0) return;

    try {
      const created = await this.prisma.$transaction(
        targets.map((userId) =>
          this.prisma.notification.create({
            data: {
              userId,
              level: input.level,
              title: input.title.slice(0, 190),
              body: input.body.slice(0, 4000),
              link: safeInternalLink(input.link),
            },
          }),
        ),
      );
      for (const notification of created) {
        this.realtime.emitNotification(notification.userId, notification);
      }
    } catch (error) {
      this.logger.error(`Impossible de creer la notification : ${String(error)}`);
    }
  }

  /** Notifie tous les utilisateurs dont le role possede la permission donnee. */
  async notifyPermission(
    permission: string,
    input: Omit<NotifyInput, 'userIds'>,
  ): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        role: {
          permissions: {
            some: { permission: { in: [permission, '*'] } },
          },
        },
      },
      select: { id: true },
      take: 200,
    });
    await this.notify({ ...input, userIds: users.map((user) => user.id) });
  }

  async list(userId: string, unreadOnly: boolean, limit = 40) {
    const notifications = await this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
    });
    const unread = await this.prisma.notification.count({ where: { userId, readAt: null } });
    return {
      unread,
      notifications: notifications.map((notification) => ({
        id: notification.id,
        level: notification.level.toLowerCase(),
        title: notification.title,
        body: notification.body,
        link: safeInternalLink(notification.link),
        read: notification.readAt !== null,
        createdAt: notification.createdAt.toISOString(),
      })),
    };
  }

  async markRead(userId: string, id: string): Promise<{ success: true }> {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
    return { success: true };
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}
