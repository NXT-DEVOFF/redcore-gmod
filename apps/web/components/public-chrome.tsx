'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { useBranding } from '@/lib/branding';
import { useSession } from '@/lib/session';
import { BrandLogo } from './brand-mark';

export function PublicHeader(): React.ReactElement {
  const { branding } = useBranding();
  const { user, loading } = useSession();

  return (
    <header className="border-b border-line/80 bg-base/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/pricing" className="flex min-w-0 items-center gap-2.5">
          <BrandLogo className="h-8 w-8 text-[11px] font-bold" />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold tracking-[0.14em] text-ink">
              {branding.name}
            </span>
            <span className="block truncate text-[9px] uppercase tracking-[0.18em] text-faint">
              {branding.tagline}
            </span>
          </span>
        </Link>

        <nav aria-label="Navigation publique" className="ml-auto hidden items-center gap-1 sm:flex">
          <Link href="/portal" className="rounded-lg px-3 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink">
            Portail
          </Link>
          <Link href="/compte" className="rounded-lg px-3 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink">
            Espace joueur
          </Link>
          <Link href="/pricing" className="rounded-lg px-3 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink">
            Tarifs
          </Link>
          <Link
            href="/legal/cgu"
            className="rounded-lg px-3 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink"
          >
            CGU
          </Link>
          <Link
            href="/legal/confidentialite"
            className="rounded-lg px-3 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink"
          >
            Confidentialité
          </Link>
        </nav>

        {!loading && user ? (
          <Link
            href="/settings/billing"
            className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-[12px] font-medium text-accent-bright hover:bg-accent/15"
          >
            Gérer l’abonnement <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <Link
            href="/login?next=%2Fsettings%2Fbilling"
            className="ml-2 inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[12px] font-medium text-white hover:bg-accent-bright"
          >
            Se connecter <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </header>
  );
}

export function PublicFooter(): React.ReactElement {
  return (
    <footer className="mt-16 border-t border-line/80 bg-base/50">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-7 text-[11px] text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="flex items-center gap-1.5">
          <LockKeyhole className="h-3.5 w-3.5" /> Paiement traité par Stripe. Aucune donnée de carte stockée par REDCORE.
        </p>
        <nav aria-label="Liens légaux" className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/portal" className="hover:text-muted">Portail joueur</Link>
          <Link href="/compte" className="hover:text-muted">Espace joueur</Link>
          <Link href="/legal/mentions-legales" className="hover:text-muted">Mentions légales</Link>
          <Link href="/legal/cgu" className="hover:text-muted">CGU / CGV</Link>
          <Link href="/legal/confidentialite" className="hover:text-muted">Confidentialité</Link>
          <Link href="/login" className="hover:text-muted">Accès staff</Link>
        </nav>
      </div>
    </footer>
  );
}
