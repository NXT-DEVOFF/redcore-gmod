'use client';

import * as React from 'react';
import { Scale, Send } from 'lucide-react';
import { APPEAL_MESSAGE_MAX, APPEAL_MESSAGE_MIN } from '@redcore/shared';
import { Button, Card, Field, InlineNotice, Input, Textarea } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

/** Formulaire public de contestation d'une sanction (sans compte). */
export function PublicAppealForm(): React.ReactElement {
  const [form, setForm] = React.useState({ steamId: '', message: '' });
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const messageLength = form.message.trim().length;
  const steamValid = /^\d{17}$/.test(form.steamId.trim());
  const messageValid = messageLength >= APPEAL_MESSAGE_MIN && messageLength <= APPEAL_MESSAGE_MAX;
  const canSubmit = steamValid && messageValid && !sending;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSending(true);
    setError(null);
    setSent(false);
    try {
      await api('/appeals', {
        method: 'POST',
        body: JSON.stringify({ steamId: form.steamId.trim(), message: form.message.trim() }),
      });
      setSent(true);
      setForm({ steamId: '', message: '' });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSending(false);
    }
  };

  return (
    <section id="appels" className="mt-12 scroll-mt-24">
      <div className="flex items-center gap-2">
        <Scale className="h-4 w-4 text-accent-bright" />
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">Contester une sanction</h2>
      </div>
      <Card className="mt-4 p-5">
        <p className="max-w-3xl text-[12.5px] leading-relaxed text-muted">
          Vous avez reçu une sanction et souhaitez la contester ? Indiquez votre SteamID64 et
          expliquez votre situation. L’équipe de modération examine chaque appel ; aucune donnée
          sur les sanctions existantes n’est affichée publiquement.
        </p>
        <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-[230px_1fr]">
          <Field label="SteamID64" required hint="17 chiffres, visible dans votre console GMod.">
            <Input
              value={form.steamId}
              inputMode="numeric"
              maxLength={17}
              placeholder="7656119…"
              onChange={(event) =>
                setForm({
                  ...form,
                  steamId: event.target.value.replace(/[^0-9]/g, '').slice(0, 17),
                })
              }
            />
          </Field>
          <Field
            label="Votre message"
            required
            hint={`${messageLength}/${APPEAL_MESSAGE_MAX} caractères (minimum ${APPEAL_MESSAGE_MIN}).`}
          >
            <Textarea
              value={form.message}
              maxLength={APPEAL_MESSAGE_MAX}
              className="min-h-24"
              placeholder="Expliquez la situation et joignez si possible la date de la sanction."
              onChange={(event) => setForm({ ...form, message: event.target.value })}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            <Button type="submit" size="sm" variant="primary" loading={sending} disabled={!canSubmit}>
              <Send className="h-3.5 w-3.5" /> Envoyer l’appel
            </Button>
            <p className="text-[11px] text-faint">
              Ne communiquez jamais votre mot de passe Steam ni vos identifiants.
            </p>
          </div>
        </form>
        {sent ? (
          <div className="mt-3">
            <InlineNotice tone="success">
              Votre appel a été enregistré. L’équipe de modération l’examinera.
            </InlineNotice>
          </div>
        ) : null}
        {error ? (
          <div className="mt-3">
            <InlineNotice tone="danger">{error}</InlineNotice>
          </div>
        ) : null}
      </Card>
    </section>
  );
}
