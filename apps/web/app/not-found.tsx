import Link from 'next/link';

export default function NotFound(): React.ReactElement {
  return (
    <div className="rc-grid-bg flex min-h-screen items-center justify-center bg-void px-5 py-10">
      <main className="w-full max-w-md text-center">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">REDCORE</p>
        <p className="mt-2 font-mono text-[52px] font-semibold leading-none tracking-tight text-line-strong">404</p>
        <h1 className="mt-3 text-[20px] font-semibold tracking-tight text-ink">Page introuvable</h1>
        <p className="mt-2 text-[12.5px] leading-relaxed text-faint">
          Cette adresse ne correspond à aucune page du centre de commandement. Vérifiez le lien ou
          revenez au tableau de bord.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-colors hover:bg-accent-bright"
        >
          Retour au tableau de bord
        </Link>
      </main>
    </div>
  );
}
