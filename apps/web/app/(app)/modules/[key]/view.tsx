'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, Construction } from 'lucide-react';
import { MODULE_BY_KEY } from '@redcore/shared';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState } from '@/components/ui';
import { InlineNotice } from '@/components/overlay';
import { MODULE_ICONS } from '@/lib/module-icons';

export default function PlannedModulePage(): React.ReactElement {
  const params = useParams<{ key: string }>();
  const router = useRouter();
  const key = typeof params?.key === 'string' ? params.key : '';
  const module = MODULE_BY_KEY[key];
  // Les modules live ou partiels possedent une vraie interface (href reel) :
  // on y redirige au lieu d'afficher la fiche d'attente.
  const target = module && module.href !== `/modules/${key}` ? module.href : null;

  React.useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (target) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          title="Ouverture du module…"
          description="Redirection vers l'interface de ce module."
        />
      </div>
    );
  }

  if (!module) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          title="Module inconnu"
          description="Ce module n'existe pas dans le registre REDCORE."
          action={
            <Link href="/">
              <Button variant="primary" size="sm">
                Retour au dashboard
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const Icon = MODULE_ICONS[module.icon] ?? Construction;
  const isLive = module.status === 'live';

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[11.5px] text-faint hover:text-muted">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour au dashboard
      </Link>

      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-raised text-muted">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-ink">{module.label}</h1>
            <Badge tone={isLive ? 'success' : module.status === 'partial' ? 'warning' : 'muted'}>
              {isLive ? 'Operationnel' : module.status === 'partial' ? 'Partiel' : 'Non disponible'}
            </Badge>
            <Badge tone="accent">Phase {module.phase}</Badge>
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{module.summary}</p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Etat reel du module"
          subtitle="REDCORE ne simule aucune fonctionnalite : cette page decrit ce qui existe et ce qui reste."
          action={<Clock className="h-4 w-4 text-faint" />}
        />
        <CardBody className="space-y-4">
          <InlineNotice tone="warning" title="Aucune donnee factice">
            Ce module n’est pas encore branche a un backend. Aucun bouton d’action n’est affiche ici
            afin d’eviter toute impression de fonctionnalite disponible.
          </InlineNotice>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
              Deja en place
            </p>
            <ul className="mt-2 space-y-1.5">
              <li className="flex items-start gap-2 text-[12px] text-muted">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                Entree de navigation, permissions et etat du module enregistres dans le catalogue.
              </li>
              <li className="flex items-start gap-2 text-[12px] text-muted">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                Schema de base de donnees et contrats d’API prevus pour ce domaine.
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
              Reste a construire
            </p>
            <ul className="mt-2 space-y-1.5">
              {(module.remaining ?? ['Implementation du module et de son interface.']).map((item) => (
                <li key={item} className="flex items-start gap-2 text-[12px] text-faint">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-strong" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-faint">
            Permission requise : <code className="font-mono text-muted">{module.permission ?? '—'}</code>.
            La phase cible et les dependances sont detaillees dans <code className="font-mono">docs/PHASES.md</code>.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
