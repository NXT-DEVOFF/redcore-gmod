'use client';

import * as React from 'react';
import { Activity, CalendarDays, LogIn, Megaphone, Pin, RefreshCw, Server, Users, Wrench } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-chrome';
import { Badge, Button, Card, EmptyState, InlineNotice, LoadingBlock } from '@/components/ui';
import { api } from '@/lib/api';
import { STATUS_LABELS, formatDateTime } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { PublicAppealForm } from './appeal-form';

interface PortalPostPublic {
  id: string;
  title: string;
  excerpt: string | null;
  content: string;
  pinned: boolean;
  authorLabel: string;
  publishedAt: string | null;
  createdAt: string;
}

interface PortalServerPublic {
  slug: string;
  name: string;
  description: string | null;
  status: string;
  maxPlayers: number;
  playersOnline: number;
  maintenance: boolean;
}

interface PortalOverview {
  stats: {
    serversTotal: number;
    serversOnline: number;
    serversMaintenance: number;
    playersOnline: number;
  };
  servers: PortalServerPublic[];
  posts: PortalPostPublic[];
}

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'ONLINE') return 'success';
  if (status === 'MAINTENANCE') return 'warning';
  if (status === 'OFFLINE') return 'danger';
  return 'neutral';
}

export default function PortalView(): React.ReactElement {
  const data = useAsync<PortalOverview>(() => api('/portal'), []);
  const overview = data.data;

  return (
    <div className="min-h-screen bg-void">
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-4 pt-10 sm:px-6 sm:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent-bright">
              Portail joueur
            </p>
            <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-tight text-ink sm:text-[42px]">
              L’état du réseau,
              <span className="block text-accent-bright">en direct.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted">
              Les serveurs de production et les dernières actualités publiées par l’équipe.
              Les compteurs viennent des agents connectés : aucune donnée n’est simulée.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/compte"
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-3 text-[12.5px] font-medium text-accent-bright transition-colors hover:bg-accent/15"
            >
              <LogIn className="h-3.5 w-3.5" /> Espace joueur
            </a>
            <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
              <RefreshCw className="h-3.5 w-3.5" /> Actualiser
            </Button>
          </div>
        </div>

        {data.error ? (
          <div className="mt-6">
            <InlineNotice tone="danger">Impossible de charger le portail : {data.error}</InlineNotice>
          </div>
        ) : null}

        {data.loading && !overview ? (
          <div className="mt-8">
            <LoadingBlock label="Chargement du portail…" />
          </div>
        ) : !overview ? null : (
          <>
            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <StatBlock
                icon={<Server className="h-4 w-4 text-accent-bright" />}
                label="Serveurs en ligne"
                value={`${overview.stats.serversOnline} / ${overview.stats.serversTotal}`}
                hint={
                  overview.stats.serversMaintenance > 0
                    ? `${overview.stats.serversMaintenance} en maintenance`
                    : 'Serveurs de production'
                }
              />
              <StatBlock
                icon={<Users className="h-4 w-4 text-accent-bright" />}
                label="Joueurs connectés"
                value={String(overview.stats.playersOnline)}
                hint="Remontés par les agents"
              />
              <StatBlock
                icon={<Megaphone className="h-4 w-4 text-accent-bright" />}
                label="Actualités publiées"
                value={String(overview.posts.length)}
                hint="Annonces de l’équipe"
              />
            </div>

            <section className="mt-10">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-accent-bright" />
                <h2 className="text-[15px] font-semibold tracking-tight text-ink">État des serveurs</h2>
              </div>
              {overview.servers.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    icon={<Server className="h-5 w-5" />}
                    title="Aucun serveur de production publié"
                    description="Les serveurs de production apparaîtront ici dès qu’ils seront configurés dans REDCORE."
                  />
                </div>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {overview.servers.map((server) => (
                    <article
                      key={server.slug}
                      className="rounded-2xl border border-line bg-surface/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-[14px] font-semibold text-ink">{server.name}</h3>
                          {server.description ? (
                            <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-faint">
                              {server.description}
                            </p>
                          ) : null}
                        </div>
                        <Badge tone={statusTone(server.status)} dot>
                          {STATUS_LABELS[server.status] ?? server.status}
                        </Badge>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-faint" />
                          <span className="font-medium text-ink">{server.playersOnline}</span>
                          <span className="text-faint">/ {server.maxPlayers} joueurs</span>
                        </span>
                      </div>

                      {server.maintenance ? (
                        <p className="mt-3 flex items-center gap-1.5 rounded-lg border border-warning/25 bg-warning/5 px-2.5 py-2 text-[11.5px] text-warning">
                          <Wrench className="h-3.5 w-3.5" /> Maintenance en cours : le serveur revient dès que possible.
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-12">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-accent-bright" />
                <h2 className="text-[15px] font-semibold tracking-tight text-ink">Actualités</h2>
              </div>
              {overview.posts.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    icon={<Megaphone className="h-5 w-5" />}
                    title="Aucune actualité publiée"
                    description="Les annonces de l’équipe apparaîtront ici après leur publication."
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {overview.posts.map((post) => (
                    <Card key={post.id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-[16px] font-semibold tracking-tight text-ink">{post.title}</h3>
                        {post.pinned ? (
                          <Badge tone="accent">
                            <Pin className="h-3 w-3" /> Épinglée
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-3 w-3" />
                          {formatDateTime(post.publishedAt ?? post.createdAt)}
                        </span>
                        <span>Par {post.authorLabel}</span>
                      </div>
                      {post.excerpt ? (
                        <p className="mt-3 text-[13px] font-medium leading-relaxed text-muted">{post.excerpt}</p>
                      ) : null}
                      <p className="mt-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-muted">
                        {post.content}
                      </p>
                    </Card>
                  ))}
                </div>
              )}
            </section>

          </>
        )}

        <PublicAppealForm />
      </main>
      <PublicFooter />
    </div>
  );
}

function StatBlock({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
}): React.ReactElement {
  return (
    <div className="rounded-2xl border border-line bg-surface/60 p-4">
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
        {icon}
        {label}
      </div>
      <p className="mt-3 text-[26px] font-semibold leading-none tracking-tight text-ink">{value}</p>
      <p className="mt-1.5 text-[11px] text-faint">{hint}</p>
    </div>
  );
}
