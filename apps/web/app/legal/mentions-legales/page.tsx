import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Mentions légales',
  description: 'Mentions légales de REDCORE — document de travail.',
};

export default function LegalNoticePage(): React.ReactElement {
  return (
    <article className="space-y-7 text-[12.5px] leading-relaxed text-muted">
      <header>
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-warning">
          Document de travail — à compléter
        </p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-ink">Mentions légales</h1>
      </header>

      <div className="rounded-xl border border-warning/30 bg-warning/5 p-3.5 text-[11.5px] text-muted">
        Les informations entre crochets doivent être remplacées par les données officielles de
        l’éditeur et de l’hébergeur avant publication.
      </div>

      <Section title="Éditeur">
        <p>
          <strong>[RAISON SOCIALE]</strong> · <strong>[FORME JURIDIQUE]</strong> au capital de
          <strong> [CAPITAL]</strong> · Siège : <strong>[ADRESSE]</strong> ·
          SIRET/RCS : <strong>[SIRET / RCS]</strong> · TVA : <strong>[NUMÉRO TVA]</strong> ·
          Directeur de publication : <strong>[NOM]</strong> ·
          Contact : <strong>[EMAIL DE CONTACT]</strong> · Téléphone : <strong>[TÉLÉPHONE]</strong>.
        </p>
      </Section>

      <Section title="Hébergement">
        <p>
          Hébergeur : <strong>[NOM DE L’HÉBERGEUR]</strong> · Adresse :
          <strong> [ADRESSE DE L’HÉBERGEUR]</strong> · Téléphone :
          <strong> [TÉLÉPHONE]</strong>. Les informations de localisation des serveurs et de
          sauvegarde doivent être ajoutées après validation de l’infrastructure.
        </p>
      </Section>

      <Section title="Propriété intellectuelle">
        <p>
          Les marques, textes, interfaces, logiciels et éléments graphiques de REDCORE sont protégés.
          Toute reproduction ou réutilisation non autorisée est interdite. Les ressources appartenant
          à des tiers conservent leurs licences respectives.
        </p>
      </Section>

      <Section title="Liens et responsabilité">
        <p>
          Les liens vers des services tiers sont fournis à titre informatif. REDCORE ne contrôle pas
          ces services et décline toute responsabilité quant à leur disponibilité ou à leur contenu.
        </p>
      </Section>

      <Section title="Documents contractuels">
        <p>
          Consultez les <Link href="/legal/cgu" className="text-accent-bright underline">CGU/CGV</Link> et la
          <Link href="/legal/confidentialite" className="text-accent-bright underline"> politique de confidentialité</Link>.
        </p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section>
      <h2 className="mb-2 text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
