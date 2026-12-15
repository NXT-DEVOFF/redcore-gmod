import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Confidentialité',
  description: 'Politique de confidentialité de REDCORE — document de travail.',
};

export default function PrivacyPage(): React.ReactElement {
  return (
    <article className="space-y-7 text-[12.5px] leading-relaxed text-muted">
      <header>
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-warning">
          Document de travail — à faire valider
        </p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-ink">Politique de confidentialité</h1>
        <p className="mt-2 text-[11.5px] text-faint">Version de travail : 14 novembre 2026</p>
      </header>

      <div className="rounded-xl border border-warning/30 bg-warning/5 p-3.5 text-[11.5px] text-muted">
        <strong className="text-ink">Brouillon.</strong> Les durées, sous-traitants et bases légales
        doivent être confirmés selon l’installation, l’hébergeur, le pays du responsable de traitement
        et les contrats réellement signés.
      </div>

      <Section title="1. Responsable du traitement">
        <p>
          Pour les données de compte, de facturation et de prospection, le responsable est
          <strong> [RAISON SOCIALE]</strong>, <strong>[ADRESSE]</strong>. Contact :
          <strong> [EMAIL DE CONTACT]</strong>.
        </p>
        <p>
          Pour les données des joueurs et des serveurs traitées via l’espace client, le Client est
          responsable du traitement et REDCORE agit comme sous-traitant. Un DPA doit être signé avant
          tout traitement à grande échelle.
        </p>
      </Section>

      <Section title="2. Données collectées">
        <ul className="list-disc space-y-1 pl-5">
          <li>Compte : nom, adresse e-mail, rôle, journaux de connexion et préférences.</li>
          <li>Facturation : identifiants de client et d’abonnement Stripe, adresse de facturation et statut de paiement. Les données de carte restent chez Stripe.</li>
          <li>Service : serveurs, configurations, sanctions, tickets, journaux techniques, adresses IP et événements de sécurité.</li>
          <li>Données de jeu : identifiants Steam, pseudos, sessions, métriques et positions lorsque l’agent est activé.</li>
        </ul>
      </Section>

      <Section title="3. Finalités et bases légales">
        <p>
          Les données sont utilisées pour fournir le service, gérer les comptes et les paiements,
          assurer la sécurité, répondre aux demandes de support, respecter nos obligations légales et,
          le cas échéant, envoyer des informations commerciales avec le consentement requis. Les bases
          légales doivent être précisées (contrat, intérêt légitime, obligation légale, consentement)
          dans la version validée.
        </p>
      </Section>

      <Section title="4. Destinataires et sous-traitants">
        <p>
          Les données peuvent être accessibles aux membres habilités du Client, aux prestataires
          d’hébergement et de paiement (Stripe), ainsi qu’aux intégrations configurées par le Client
          (Pterodactyl, Discord). La liste définitive, les rôles et les garanties de transfert
          hors UE doivent être documentés avant publication.
        </p>
      </Section>

      <Section title="5. Durées de conservation">
        <p>
          Les données de compte sont conservées pendant la relation contractuelle, puis selon les
          obligations légales et les délais de prescription. Les journaux techniques, métriques,
          positions et données de jeu sont conservés selon la configuration de l’installation et les
          durées affichées dans l’offre. Les durées exactes doivent être arrêtées avec le Client et
          reportées ici.
        </p>
      </Section>

      <Section title="6. Droits des personnes">
        <p>
          Selon le droit applicable, les personnes peuvent demander l’accès, la rectification,
          l’effacement, la limitation, l’opposition ou la portabilité de leurs données. Les demandes
          relatives aux données de jeu doivent d’abord être adressées au Client concerné. Contact :
          <strong> [EMAIL DE CONTACT]</strong>. Une réclamation peut être adressée à l’autorité de
          protection des données compétente, notamment la CNIL en France.
        </p>
      </Section>

      <Section title="7. Sécurité et transferts">
        <p>
          REDCORE met en œuvre des mesures techniques et organisationnelles raisonnables :
          chiffrement des secrets d’intégration, contrôle d’accès, journalisation, rotation des
          sessions et limitation des privilèges. Aucun système n’est infaillible. Les transferts hors
          de l’Union européenne, s’ils existent, doivent reposer sur un mécanisme approprié et être
          décrits dans la version validée.
        </p>
      </Section>

      <Section title="8. Contact et modifications">
        <p>
          Pour exercer vos droits ou poser une question : <strong>[EMAIL DE CONTACT]</strong>.
          Cette politique peut être mise à jour ; la date de version sera publiée en tête de page.
          Consultez également les <Link href="/legal/cgu" className="text-accent-bright underline">CGU/CGV</Link>.
        </p>
      </Section>

      <p className="border-t border-line pt-4 text-[10.5px] text-faint">
        Ce document est un modèle de travail et ne remplace pas une analyse juridique ni un DPA signé.
      </p>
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
