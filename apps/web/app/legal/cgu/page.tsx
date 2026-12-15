import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'CGU / CGV',
  description: 'Conditions générales d’utilisation et de vente de REDCORE — document de travail.',
};

export default function TermsPage(): React.ReactElement {
  return (
    <article className="space-y-7 text-[12.5px] leading-relaxed text-muted">
      <header>
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-warning">
          Document de travail — à faire valider
        </p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-ink">Conditions générales d’utilisation et de vente</h1>
        <p className="mt-2 text-[11.5px] text-faint">Version de travail : 14 novembre 2026 · version commerciale : 2026-11-14</p>
      </header>

      <DraftNotice />

      <Section title="1. Éditeur et objet">
        <p>
          Le service REDCORE est édité par <strong>[RAISON SOCIALE]</strong>, <strong>[FORME JURIDIQUE]</strong>,
          dont le siège social est situé <strong>[ADRESSE]</strong>, immatriculée sous le numéro
          <strong> [SIRET / RCS]</strong>, TVA intracommunautaire <strong>[NUMÉRO TVA]</strong>.
          Contact contractuel : <strong>[EMAIL DE CONTACT]</strong>.
        </p>
        <p>
          REDCORE est une plateforme d’administration et de supervision destinée aux réseaux de jeux
          Garry’s Mod / DarkRP. Les présentes conditions encadrent l’accès au service, la souscription
          aux offres payantes et les obligations réciproques des parties.
        </p>
        <p>
          Le contrat est conclu entre l’éditeur et le professionnel ou l’association qui souscrit
          (« le Client »). Le Client déclare disposer du pouvoir de représenter son organisation.
        </p>
      </Section>

      <Section title="2. Offres, prix et commande">
        <p>
          Les offres, limites et fonctionnalités sont décrites sur la page <Link href="/pricing" className="text-accent-bright underline">Tarifs</Link>.
          Les prix sont indiqués hors taxes en euros ; la TVA et les éventuelles taxes applicables sont
          ajoutées au moment du paiement selon le pays du Client.
        </p>
        <p>
          La commande est formalisée lorsque le Client sélectionne une offre dans son espace de
          facturation et accepte la présente version des conditions. Le paiement est traité par
          Stripe. REDCORE ne collecte ni ne conserve les numéros de carte bancaire.
        </p>
        <p>
          Sauf mention contraire, l’abonnement est mensuel et se renouvelle automatiquement pour une
          durée identique jusqu’à résiliation. Le Client autorise le débit récurrent du moyen de
          paiement enregistré auprès de Stripe. Les prix peuvent évoluer avec un préavis écrit
          raisonnable ; le Client peut résilier avant l’entrée en vigueur du nouveau prix.
        </p>
      </Section>

      <Section title="3. Accès, compte et sécurité">
        <p>
          Le Client est responsable de la confidentialité des identifiants de ses utilisateurs, de la
          gestion des rôles et des permissions, ainsi que des actions réalisées depuis son espace.
          Il doit signaler sans délai toute compromission à <strong>[EMAIL DE CONTACT]</strong>.
        </p>
        <p>
          L’éditeur peut suspendre un accès en cas de risque de sécurité, d’usage frauduleux, de
          non-paiement ou de violation grave des présentes conditions, après notification lorsque
          les circonstances le permettent.
        </p>
      </Section>

      <Section title="4. Licence d’utilisation et propriété intellectuelle">
        <p>
          Sous réserve du paiement et du respect des conditions, l’éditeur accorde au Client un droit
          d’accès non exclusif, non transférable et limité à la durée de l’abonnement, pour utiliser
          le service conformément à l’offre souscrite. Les limites de serveurs, de comptes staff et de
          rétention sont celles de l’offre active.
        </p>
        <p>
          Le logiciel, l’interface, les marques, la documentation et les composants de REDCORE
          demeurent la propriété de l’éditeur ou de ses concédants. Le Client conserve la propriété de
          ses données et accorde à l’éditeur les droits nécessaires à leur hébergement et à leur
          traitement pour fournir le service.
        </p>
      </Section>

      <Section title="5. Disponibilité, support et évolutions">
        <p>
          L’éditeur met en œuvre des moyens raisonnables pour assurer la disponibilité du service.
          Les interventions de maintenance, les dépendances externes (hébergement, Pterodactyl,
          Discord, Stripe) et les cas de force majeure peuvent entraîner des interruptions.
          Aucun niveau de service contractuel n’est garanti tant qu’un SLA écrit n’a pas été signé.
        </p>
        <p>
          Le support est fourni selon l’offre active. Les demandes sont adressées à
          <strong> [EMAIL DE SUPPORT]</strong>. Les évolutions et correctifs peuvent modifier
          l’interface ou les intégrations sans constituer une violation du contrat.
        </p>
      </Section>

      <Section title="6. Données personnelles">
        <p>
          Les traitements de données personnelles sont décrits dans la
          <Link href="/legal/confidentialite" className="text-accent-bright underline"> politique de confidentialité</Link>.
          Lorsque le Client traite des données de ses joueurs ou de son staff, il demeure responsable
          de traitement et l’éditeur agit comme sous-traitant pour les opérations nécessaires au
          service. Un accord de sous-traitance (DPA) doit être annexé avant tout traitement de données
          personnelles à grande échelle.
        </p>
      </Section>

      <Section title="7. Paiement, défaut et résiliation">
        <p>
          Le Client peut résilier son abonnement depuis les modalités qui lui sont communiquées ou en
          écrivant à <strong>[EMAIL DE CONTACT]</strong>. La résiliation met fin au renouvellement ;
          elle ne donne pas automatiquement droit à un remboursement du période en cours, sauf
          disposition légale impérative ou geste commercial écrit.
        </p>
        <p>
          En cas d’échec de paiement, l’éditeur peut relancer le moyen de paiement et suspendre
          l’accès après un délai raisonnable. Les sommes dues restent exigibles. Les conditions de
          remboursement, d’essai et de rétractation applicables aux consommateurs doivent être
          complétées selon la qualité réelle du Client et le droit applicable.
        </p>
      </Section>

      <Section title="8. Responsabilité et garanties">
        <p>
          Le service est fourni « en l’état », dans les limites permises par la loi. L’éditeur ne
          garantit pas l’absence totale d’erreur, ni la compatibilité avec toutes les configurations
          de serveurs ou d’addons tiers. Le Client reste responsable de ses sauvegardes, de ses
          configurations et des décisions de modération prises via le service.
        </p>
        <p>
          Dans les limites autorisées, la responsabilité totale de l’éditeur au titre d’un abonnement
          est plafonnée aux sommes effectivement payées pour cet abonnement au cours des douze (12)
          mois précédant le fait générateur. Les exclusions et plafonds doivent être confirmés par le
          conseil juridique de l’éditeur.
        </p>
      </Section>

      <Section title="9. Droit applicable et litiges">
        <p>
          Les présentes conditions sont soumises au droit <strong>[DROIT APPLICABLE]</strong>. Les
          parties rechercheront une solution amiable avant toute action. À défaut, le litige sera
          porté devant <strong>[JURIDICTION COMPÉTENTE]</strong>, sous réserve des règles impératives
          protégeant les consommateurs.
        </p>
        <p>
          Pour toute question : <strong>[EMAIL DE CONTACT]</strong> · <strong>[ADRESSE POSTALE]</strong>.
        </p>
      </Section>

      <p className="border-t border-line pt-4 text-[10.5px] text-faint">
        Ce texte est un modèle de travail. Il ne constitue pas un avis juridique et doit être adapté à
        l’entité de vente, au public réel (B2B/B2C), aux pays ciblés, à la TVA, aux obligations de
        rétractation, au DPA et aux conditions de Stripe avant publication.
      </p>
    </article>
  );
}

function DraftNotice(): React.ReactElement {
  return (
    <div className="rounded-xl border border-warning/30 bg-warning/5 p-3.5 text-[11.5px] text-muted">
      <strong className="text-ink">Brouillon.</strong> Les champs entre crochets doivent être
      remplacés par les informations de l’entité de vente, puis le document doit être relu et validé
      par un juriste. Les prix et fonctionnalités définitifs doivent correspondre à la page Tarifs.
    </div>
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
