import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, CreditCard } from 'lucide-react';
import {
  COMMERCIAL_PLANS,
  formatCommercialPrice,
  type CommercialPlan,
} from '@redcore/shared';
import { PublicFooter, PublicHeader } from '@/components/public-chrome';

export const metadata: Metadata = {
  title: 'Tarifs',
  description:
    'Offres REDCORE pour les réseaux Garry’s Mod / DarkRP : hébergement du centre de commandement, agent serveur et modules de modération.',
};

const BILLING_HREF = '/login?next=%2Fsettings%2Fbilling';

export default function PricingPage(): React.ReactElement {
  return (
    <div className="min-h-screen bg-void">
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-4 pt-12 sm:px-6 sm:pt-16">
        <div className="max-w-3xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent-bright">
            Offres REDCORE
          </p>
          <h1 className="mt-2 text-[34px] font-semibold leading-tight tracking-tight text-ink sm:text-[44px]">
            Le centre de commandement
            <span className="block text-accent-bright">de votre réseau DarkRP.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-muted">
            Un abonnement mensuel par installation, sans frais de mise en service. Les prix
            affichés sont des tarifs de lancement hors taxes ; la TVA est calculée au paiement.
            Le paiement est traité par Stripe et REDCORE ne stocke aucune donnée de carte.
          </p>
        </div>

        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {COMMERCIAL_PLANS.map((plan) => (
            <PlanCard key={plan.key} plan={plan} />
          ))}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface/60 p-3.5">
            <CreditCard className="h-4 w-4 text-accent-bright" />
            <p className="mt-2 text-[12px] font-medium text-ink">Paiement sécurisé</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              Checkout hébergé par Stripe. REDCORE ne voit et ne conserve jamais le numéro de carte.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface/60 p-3.5">
            <ArrowRight className="h-4 w-4 text-accent-bright" />
            <p className="mt-2 text-[12px] font-medium text-ink">Sans engagement caché</p>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              Les modalités de résiliation et de remboursement sont précisées dans les CGU/CGV.
              Contactez-nous pour toute question avant de souscrire.
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-xl border border-warning/25 bg-warning/5 p-4 text-[11.5px] leading-relaxed text-muted">
          <strong className="text-ink">Transparence :</strong> les tarifs et les fonctionnalités
          affichés sont une base commerciale à valider par le propriétaire du produit. La
          disponibilité du paiement dépend de la configuration Stripe de l’installation.
          Les CGU/CGV doivent être complétées par l’entité juridique et relues par un juriste
          avant toute vente.
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href={BILLING_HREF}
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-[12.5px] font-medium text-white hover:bg-accent-bright"
          >
            Choisir une offre <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/legal/cgu"
            className="text-[12px] text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
          >
            Lire les CGU/CGV
          </Link>
          <Link
            href="/legal/confidentialite"
            className="text-[12px] text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
          >
            Confidentialité
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

function PlanCard({ plan }: { plan: CommercialPlan }): React.ReactElement {
  return (
    <article
      className={`relative flex h-full flex-col rounded-2xl border p-5 ${
        plan.recommended
          ? 'border-accent/45 bg-accent-soft/25 shadow-[0_0_40px_-24px_var(--color-accent)]'
          : 'border-line bg-surface/60'
      }`}
    >
      {plan.recommended ? (
        <span className="absolute -top-2.5 left-5 rounded-full border border-accent/50 bg-void px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent-bright">
          Recommandé
        </span>
      ) : null}
      <p className="text-[13px] font-semibold text-ink">{plan.name}</p>
      <p className="mt-1 min-h-8 text-[11.5px] leading-relaxed text-faint">{plan.tagline}</p>
      <p className="mt-5 flex items-baseline gap-1.5">
        <span className="text-[30px] font-semibold tracking-tight text-ink">
          {formatCommercialPrice(plan.priceMonthlyCents, plan.currency)}
        </span>
        <span className="text-[10.5px] text-faint">/ mois HT</span>
      </p>
      <p className="mt-1 text-[10.5px] text-faint">Facturation mensuelle · TVA en sus</p>

      <div className="mt-4 grid grid-cols-3 gap-2 border-y border-line/80 py-3">
        <div>
          <p className="text-[15px] font-semibold text-ink">{plan.limits.servers}</p>
          <p className="text-[9.5px] text-faint">serveur(s)</p>
        </div>
        <div>
          <p className="text-[15px] font-semibold text-ink">{plan.limits.staffSeats}</p>
          <p className="text-[9.5px] text-faint">comptes staff</p>
        </div>
        <div>
          <p className="text-[15px] font-semibold text-ink">{plan.limits.retentionDays} j</p>
          <p className="text-[9.5px] text-faint">rétention</p>
        </div>
      </div>

      <ul className="mt-4 flex-1 space-y-2">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <Link
        href={BILLING_HREF}
        className={`mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium ${
          plan.recommended
            ? 'bg-accent text-white hover:bg-accent-bright'
            : 'border border-line bg-base text-ink hover:border-line-strong'
        }`}
      >
        Souscrire <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </article>
  );
}
