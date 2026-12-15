'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Card, CardBody } from '@/components/ui';

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.ReactElement {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl items-center">
      <Card className="w-full border-danger/30">
        <CardBody className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-danger/30 bg-danger-soft text-danger">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-[17px] font-semibold text-ink">Cette page n’a pas pu s’afficher</h1>
          <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-faint">
            Une erreur inattendue a interrompu le rendu. Vos données n’ont pas été modifiées. Vous
            pouvez réessayer ou revenir au tableau de bord.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="primary" onClick={reset}>
              <RefreshCw className="h-3.5 w-3.5" /> Réessayer
            </Button>
            <a
              href="/"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-line px-3.5 text-[12.5px] font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              Tableau de bord
            </a>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
