'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.ReactElement {
  useEffect(() => {
    // L'erreur reste dans la console locale ; aucun détail technique n'est
    // affiché à l'utilisateur.
    console.error('REDCORE root error', error);
  }, [error]);

  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          background: '#06070a',
          color: '#f3f5f9',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}
      >
        <main style={{ width: '100%', maxWidth: '460px', textAlign: 'center' }}>
          <p
            style={{
              margin: 0,
              color: '#ff3347',
              fontSize: '11px',
              fontWeight: 600,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
            }}
          >
            REDCORE
          </p>
          <h1 style={{ margin: '10px 0 0', fontSize: '22px', lineHeight: 1.2 }}>
            Une erreur critique est survenue.
          </h1>
          <p style={{ margin: '12px 0 0', color: '#9ba4b4', fontSize: '13px', lineHeight: 1.6 }}>
            L’interface n’a pas pu démarrer. Vos données ne sont pas modifiées. Réessayez ou
            rechargez la page.
          </p>
          <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={reset}
              style={{
                border: 0,
                borderRadius: '8px',
                background: '#e11d2e',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
                padding: '9px 14px',
              }}
            >
              Réessayer
            </button>
            <a
              href="/"
              style={{
                border: '1px solid #333c4d',
                borderRadius: '8px',
                color: '#f3f5f9',
                fontSize: '13px',
                padding: '9px 14px',
                textDecoration: 'none',
              }}
            >
              Accueil
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
