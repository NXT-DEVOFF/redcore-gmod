'use client';

import * as React from 'react';
import {
  HANDOVER_CATEGORIES,
  HANDOVER_CONTENT_MAX,
  HANDOVER_CONTENT_MIN,
  HANDOVER_TITLE_MAX,
  HANDOVER_TITLE_MIN,
  type HandoverCategory,
  type HandoverServerView,
} from '@redcore/shared';
import {
  Button,
  Field,
  InlineNotice,
  Input,
  Modal,
  Select,
  Switch,
  Textarea,
} from '@/components/ui';

export interface HandoverFormState {
  title: string;
  content: string;
  category: HandoverCategory;
  pinned: boolean;
  serverId: string;
}

export const EMPTY_HANDOVER_FORM: HandoverFormState = {
  title: '',
  content: '',
  category: 'HANDOVER',
  pinned: false,
  serverId: '',
};

export function HandoverNoteModal({
  open,
  editing,
  form,
  servers,
  saving,
  canSubmit,
  onChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: boolean;
  form: HandoverFormState;
  servers: HandoverServerView[];
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: HandoverFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedContent = form.content.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier la note' : 'Nouvelle note'}
      description="Les notes sont visibles par toute l’équipe autorisée ; chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Publier la note'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Titre" required hint={`${HANDOVER_TITLE_MIN} à ${HANDOVER_TITLE_MAX} caractères.`}>
          <Input
            value={form.title}
            maxLength={HANDOVER_TITLE_MAX}
            onChange={(event) => onChange({ ...form, title: event.target.value })}
            placeholder="Passation de la nuit"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Catégorie" required>
            <Select
              value={form.category}
              onChange={(event) =>
                onChange({ ...form, category: event.target.value as HandoverCategory })
              }
            >
              {HANDOVER_CATEGORIES.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </Select>
          </Field>
          {servers.length > 0 ? (
            <Field label="Serveur" hint="Facultatif : la note concerne tout le réseau si vide.">
              <Select
                value={form.serverId}
                onChange={(event) => onChange({ ...form, serverId: event.target.value })}
              >
                <option value="">Réseau (aucun serveur)</option>
                {servers.map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        {servers.length === 0 ? (
          <InlineNotice tone="info">
            Rattachement à un serveur indisponible : la permission servers.view est requise pour lister les
            serveurs.
          </InlineNotice>
        ) : null}
        <Field
          label="Contenu"
          required
          hint={`${trimmedContent.length}/${HANDOVER_CONTENT_MAX} caractères (${HANDOVER_CONTENT_MIN} minimum).`}
        >
          <Textarea
            value={form.content}
            maxLength={HANDOVER_CONTENT_MAX}
            className="min-h-40"
            onChange={(event) => onChange({ ...form, content: event.target.value })}
            placeholder="Points ouverts, décisions prises, éléments à surveiller…"
          />
        </Field>
        <div className="flex items-center rounded-lg border border-line bg-base/30 px-3 py-2">
          <Switch
            checked={form.pinned}
            onChange={(pinned) => onChange({ ...form, pinned })}
            label="Épingler la note"
            description="La note reste en tête du journal de bord."
          />
        </div>
      </div>
    </Modal>
  );
}
