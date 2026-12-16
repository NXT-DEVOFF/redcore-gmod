'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, ArrowRight, Loader2, Lock, Server, ShieldCheck } from 'lucide-react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { useSession } from '@/lib/session';
import { BrandLogo } from '@/components/brand-mark';
import { Button, Input } from '@/components/ui';
import { Field } from '@/components/ui';
import { InlineNotice } from '@/components/overlay';

export default function LoginPage(): React.ReactElement {
  const router = useRouter();
  const { branding } = useBranding();
  const { user, loading: sessionLoading, reload } = useSession();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [needsTotp, setNeedsTotp] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const redirectTarget = React.useMemo(() => {
    if (typeof window === 'undefined') return '/';
    const next = new URLSearchParams(window.location.search).get('next');
    return next && next.startsWith('/') ? next : '/';
  }, []);

  React.useEffect(() => {
    if (!sessionLoading && user) router.replace(redirectTarget);
  }, [sessionLoading, user, router, redirectTarget]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const response = await api<{ user: { mustChangePassword: boolean } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        }),
      });
      await reload();
      router.replace(response.user.mustChangePassword ? '/settings/security' : redirectTarget);
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : '';
      if (code === 'TOTP_REQUIRED') {
        setNeedsTotp(true);
        setNotice('Saisissez le code a 6 chiffres de votre application d’authentification.');
      } else if (code === 'INVALID_TOTP') {
        setNeedsTotp(true);
        setError('Code de verification invalide ou expire.');
      } else if (code === 'RATE_LIMITED') {
        setError('Trop de tentatives. Reessayez dans une minute.');
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-void">
      {/* Panneau de marque */}
      <div className="rc-grid-bg relative hidden w-[52%] flex-col justify-between border-r border-line bg-base p-10 lg:flex">
        <div className="rc-radial-accent pointer-events-none absolute inset-0" />
        <div className="relative flex items-center gap-3">
          <BrandLogo className="h-9 w-9 text-[12px] font-bold" />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold tracking-[0.16em] text-ink">{branding.name}</p>
            <p className="truncate text-[9.5px] uppercase tracking-[0.22em] text-faint">{branding.tagline}</p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <h1 className="text-[34px] font-semibold leading-[1.12] tracking-tight text-ink">
            Le centre de commandement
            <span className="block text-accent-bright">de votre reseau DarkRP.</span>
          </h1>
          <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-muted">{branding.description}</p>

          <div className="mt-8 space-y-3">
            {[
              {
                icon: <Server className="h-4 w-4" />,
                title: 'Multi-serveurs, agent dedie',
                body: 'Chaque serveur remonte ses metriques, sa console et ses joueurs via un addon authentifie.',
              },
              {
                icon: <ShieldCheck className="h-4 w-4" />,
                title: 'Permissions verifiees cote serveur',
                body: 'RBAC granulaire, 2FA, journal d’audit et revocation immediate des sessions.',
              },
              {
                icon: <Activity className="h-4 w-4" />,
                title: 'Diagnostic sans simulation',
                body: 'Une integration non configuree est signalee comme telle — jamais remplacee par de fausses donnees.',
              },
            ].map((item) => (
              <div key={item.title} className="flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-accent-bright">
                  {item.icon}
                </span>
                <div>
                  <p className="text-[12.5px] font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-faint">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center justify-between text-[10.5px] text-faint">
          <span>Phases 1 à 5 · Agent, modération et développement</span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-success" /> API operationnelle
          </span>
        </div>
      </div>

      {/* Formulaire */}
      <div className="flex w-full flex-col items-center justify-center px-5 py-10 lg:w-[48%]">
        <div className="w-full max-w-[380px]">
          <div className="mb-7 lg:hidden">
            <BrandLogo className="h-10 w-10 rounded-xl text-[13px] font-bold" />
          </div>

          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">
            Acces staff
          </p>
          <h2 className="mt-1.5 text-[24px] font-semibold tracking-tight text-ink">
            Connexion au reseau
          </h2>
          <p className="mt-1 text-[12.5px] text-faint">
            Utilisez le compte fourni par le proprietaire du reseau.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Adresse e-mail" required>
              <Input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="vous@reseau.fr"
              />
            </Field>

            <Field label="Mot de passe" required>
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••••••"
              />
            </Field>

            {needsTotp ? (
              <Field
                label="Code de verification (2FA)"
                hint="6 chiffres (TOTP) ou code de secours."
                required
              >
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(event) => setTotpCode(event.target.value)}
                  placeholder="000000"
                  className="tracking-[0.3em]"
                />
              </Field>
            ) : null}

            {notice ? <InlineNotice tone="info">{notice}</InlineNotice> : null}
            {error ? <InlineNotice tone="danger">{error}</InlineNotice> : null}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              {submitting ? 'Connexion…' : 'Se connecter'}
              {!submitting ? <ArrowRight className="h-4 w-4" /> : null}
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[10.5px] text-faint">
            <Link href="/compte" className="font-medium text-accent-bright hover:text-ink">
              Espace joueur (Steam)
            </Link>
            <Link href="/pricing" className="hover:text-muted">Tarifs</Link>
            <Link href="/legal/cgu" className="hover:text-muted">CGU/CGV</Link>
            <Link href="/legal/confidentialite" className="hover:text-muted">Confidentialité</Link>
            <Link href="/legal/mentions-legales" className="hover:text-muted">Mentions légales</Link>
          </div>

          <div className="mt-6 flex items-start gap-2 rounded-lg border border-line bg-surface/60 px-3 py-2.5">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
            <p className="text-[11px] leading-relaxed text-faint">
              Session stockee en cookie httpOnly et renouvelee par rotation. Aucun jeton n’est
              accessible au JavaScript du navigateur.
            </p>
          </div>

          {sessionLoading ? (
            <p className="mt-4 flex items-center gap-2 text-[11px] text-faint">
              <Loader2 className="h-3 w-3 animate-spin" /> Verification de la session…
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
