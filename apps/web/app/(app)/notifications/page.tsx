'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { formatRelative } from '@/lib/format';
import { Button, Card, EmptyState, LoadingBlock } from '@/components/ui';
import { Badge, InlineNotice } from '@/components/overlay';
import { useToast } from '@/components/toast';

interface NotificationRow {
  id: string;
  level: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

const TONES: Record<string, 'info' | 'success' | 'warning' | 'danger'> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  critical: 'danger',
};

export default function NotificationsPage(): React.ReactElement {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync<{ unread: number; notifications: NotificationRow[] }>(
    () => api<{ unread: number; notifications: NotificationRow[] }>('/notifications'),
  );

  useRealtime({ onNotification: () => void reload(true) });

  const markAll = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      await reload(true);
      toast.success('Notifications marquees comme lues');
    } catch (caught) {
      toast.error('Operation impossible', String(caught));
    }
  };

  const rows = data?.notifications ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Centre</p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">Notifications</h1>
          <p className="mt-0.5 text-[12px] text-faint">
            {data ? `${data.unread} non lue(s) sur ${rows.length}` : 'Chargement…'}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void markAll()} disabled={!data?.unread}>
          <CheckCheck className="h-3.5 w-3.5" /> Tout marquer comme lu
        </Button>
      </div>

      {error ? <InlineNotice tone="danger">{error}</InlineNotice> : null}

      <Card>
        {loading && !data ? (
          <LoadingBlock />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="Aucune notification"
            description="Les alertes agents, erreurs critiques et actions staff apparaitront ici en temps reel."
          />
        ) : (
          <ul className="divide-y divide-line/70">
            {rows.map((notification) => (
              <li key={notification.id} className={notification.read ? 'opacity-70' : ''}>
                <div className="flex items-start gap-3 px-4 py-3">
                  <div className="mt-0.5">
                    <Badge tone={TONES[notification.level] ?? 'neutral'} dot>
                      {notification.level === 'critical'
                        ? 'Critique'
                        : notification.level === 'warning'
                          ? 'Alerte'
                          : notification.level === 'success'
                            ? 'Succes'
                            : 'Info'}
                    </Badge>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium text-ink">{notification.title}</p>
                    <p className="mt-0.5 whitespace-pre-line text-[11.5px] leading-relaxed text-faint">
                      {notification.body}
                    </p>
                    <div className="mt-1 flex items-center gap-3 text-[10.5px] text-faint">
                      <span>{formatRelative(notification.createdAt)}</span>
                      {notification.link ? (
                        <Link
                          href={notification.link}
                          className="inline-flex items-center gap-1 text-accent-bright hover:underline"
                        >
                          Ouvrir <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                  {!notification.read ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/notifications/${notification.id}/read`, { method: 'POST' });
                        await reload(true);
                      }}
                      className="shrink-0 rounded-md border border-line px-2 py-1 text-[10.5px] text-muted hover:border-line-strong hover:text-ink"
                    >
                      Lu
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
