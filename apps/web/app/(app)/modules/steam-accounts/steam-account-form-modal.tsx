'use client';

import * as React from 'react';
import {
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_STATUSES,
  steamAccountStatusLabel,
  type SteamAccountStatus,
  type SteamAccountView,
} from '@redcore/shared';
import {
  Button,
  Field,
  InlineNotice,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';

export interface SteamAccountFormState {
  notes: string;
  status: SteamAccountStatus;
}

export function steamAccountToForm(account: SteamAccountView): SteamAccountFormState {
  return {
    notes: account.notes ?? '',
    status: account.status,
  };
}

export function SteamAccountFormModal({
  open,
  account,
  form,
  saving,
  canSubmit,
  onChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  account: SteamAccountView | null;
  form: SteamAccountFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: SteamAccountFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedNotes = form.notes.trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Modifier le compte Steam"
      description="Le statut et les notes internes sont gérés par le staff ; le SteamID64 et le pseudo proviennent du dossier joueur ou de la connexion Steam OpenID. Chaque modification est auditée."
      closeDisabled={saving}
      footer={
        <>
          <Button size="sm" variant="ghost" disabled={saving} onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            Enregistrer
          </Button>
        </>
      }
    >
      {account ? (
        <div className="space-y-3">
          <Field
            label="SteamID64"
            hint={`SteamID32 ${account.steamId32} · identité non modifiable, issue du dossier joueur ou de la connexion Steam OpenID.`}
          >
            <Input value={account.steamId} disabled readOnly className="font-mono" />
          </Field>
          <Field
            label="Pseudo"
            hint="Pseudo suivi depuis le dossier joueur ou la connexion Steam OpenID."
          >
            <Input value={account.displayName} disabled readOnly />
          </Field>
          <Field
            label="Statut"
            required
            hint="Actif autorise l’espace joueur Steam OpenID et les récompenses. Suspendu ou Désactivé bloque l’espace joueur (sessions actives révoquées) et l’envoi d’une récompense, sans bloquer la connexion au serveur de jeu. Le blocage de l’espace joueur concerne les joueurs qui l’ont déjà ouvert ou qui tentent de s’y connecter ; le refus de récompense s’applique à tout compte non actif."
          >
            <Select
              value={form.status}
              disabled={saving}
              onChange={(event) => onChange({ ...form, status: event.target.value as SteamAccountStatus })}
            >
              {STEAM_ACCOUNT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status === 'ACTIVE'
                    ? `${steamAccountStatusLabel(status)} — espace joueur et récompenses autorisés`
                    : `${steamAccountStatusLabel(status)} — espace joueur et récompenses bloqués`}
                </option>
              ))}
            </Select>
          </Field>
          <InlineNotice tone="info">
            Passer un compte à Suspendu ou Désactivé révoque ses sessions joueur actives. Le statut est
            contrôlé à la connexion Steam OpenID et à chaque requête de l’espace joueur ; il ne bloque pas
            la connexion au serveur de jeu.
          </InlineNotice>
          <Field
            label="Notes internes"
            hint={`Facultatives, ${trimmedNotes.length}/${STEAM_ACCOUNT_NOTES_MAX} caractères.`}
          >
            <Textarea
              value={form.notes}
              maxLength={STEAM_ACCOUNT_NOTES_MAX}
              disabled={saving}
              className="min-h-24"
              onChange={(event) => onChange({ ...form, notes: event.target.value })}
              placeholder="Contexte, échanges avec le joueur, vérification effectuée…"
            />
          </Field>
        </div>
      ) : null}
    </Modal>
  );
}
