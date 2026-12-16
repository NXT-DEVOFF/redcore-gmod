'use client';

import * as React from 'react';
import {
  STEAM_ACCOUNT_NAME_MAX,
  STEAM_ACCOUNT_NAME_MIN,
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_STATUSES,
  parseSteamAccountId,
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
  steamId: string;
  displayName: string;
  notes: string;
  status: SteamAccountStatus;
}

export const EMPTY_STEAM_ACCOUNT_FORM: SteamAccountFormState = {
  steamId: '',
  displayName: '',
  notes: '',
  status: 'ACTIVE',
};

export function steamAccountToForm(account: SteamAccountView): SteamAccountFormState {
  return {
    steamId: account.steamId,
    displayName: account.displayName,
    notes: account.notes ?? '',
    status: account.status,
  };
}

export function SteamAccountFormModal({
  open,
  editing,
  form,
  saving,
  canSubmit,
  onChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: boolean;
  form: SteamAccountFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: SteamAccountFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const parsed = parseSteamAccountId(form.steamId);
  const trimmedNotes = form.notes.trim();
  const steamIdInvalid = form.steamId.trim().length > 0 && !parsed;

  const steamIdHint = editing
    ? `SteamID32 ${parsed?.steamId32 ?? '—'} · identité immuable : supprimez et recréez le compte pour corriger le SteamID64.`
    : parsed
      ? `SteamID32 dérivé : ${parsed.steamId32} · profil : ${parsed.profileUrl}`
      : '17 chiffres, compte Steam individuel (plage 76561197960265728 à 76561202255233023).';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier le compte Steam' : 'Nouveau compte joueur Steam'}
      description="Registre staff des comptes Steam, relié aux connexions Steam OpenID ; chaque création, modification ou suppression est auditée."
      closeDisabled={saving}
      footer={
        <>
          <Button size="sm" variant="ghost" disabled={saving} onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Créer le compte'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field
          label="SteamID64"
          required
          error={steamIdInvalid ? 'SteamID64 invalide : 17 chiffres et compte Steam individuel attendu.' : null}
          hint={steamIdHint}
        >
          <Input
            value={form.steamId}
            disabled={editing}
            inputMode="numeric"
            autoComplete="off"
            maxLength={17}
            onChange={(event) => onChange({ ...form, steamId: event.target.value })}
            placeholder="76561198000000001"
            className="font-mono"
          />
        </Field>
        <Field
          label="Pseudo Steam"
          required
          hint={`${STEAM_ACCOUNT_NAME_MIN} à ${STEAM_ACCOUNT_NAME_MAX} caractères ; ce pseudo est propre au registre et ne remplace pas le pseudo en jeu.`}
        >
          <Input
            value={form.displayName}
            maxLength={STEAM_ACCOUNT_NAME_MAX}
            onChange={(event) => onChange({ ...form, displayName: event.target.value })}
            placeholder="Pseudo du joueur"
          />
        </Field>
        {editing ? (
          <Field
            label="Statut"
            required
            hint="Actif autorise la connexion à l’espace joueur Steam OpenID. Suspendu ou Désactivé la bloque et révoque les sessions joueur actives, sans bloquer automatiquement le serveur de jeu."
          >
            <Select
              value={form.status}
              onChange={(event) => onChange({ ...form, status: event.target.value as SteamAccountStatus })}
            >
              {STEAM_ACCOUNT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {steamAccountStatusLabel(status)}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Statut initial" hint="Un nouveau compte démarre au statut Actif.">
            <Input value="Actif" disabled readOnly />
          </Field>
        )}
        <InlineNotice tone="info">
          Le SteamID32 et l’URL du profil sont calculés depuis le SteamID64. La connexion à l’espace joueur
          passe par Steam OpenID et vérifie le statut : Actif autorise l’accès, Suspendu ou Désactivé le bloque.
          Les statuts ne bloquent pas la connexion au serveur de jeu.
        </InlineNotice>
        <Field
          label="Notes internes"
          hint={`Facultatives, ${trimmedNotes.length}/${STEAM_ACCOUNT_NOTES_MAX} caractères.`}
        >
          <Textarea
            value={form.notes}
            maxLength={STEAM_ACCOUNT_NOTES_MAX}
            className="min-h-24"
            onChange={(event) => onChange({ ...form, notes: event.target.value })}
            placeholder="Contexte, échanges avec le joueur, vérification effectuée…"
          />
        </Field>
      </div>
    </Modal>
  );
}
