'use client';

import * as React from 'react';
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_CONTENT_MIN,
  KNOWLEDGE_STATUSES,
  KNOWLEDGE_TITLE_MAX,
  KNOWLEDGE_TITLE_MIN,
  knowledgeStatusLabel,
  type KnowledgeCategory,
  type KnowledgeStatus,
} from '@redcore/shared';
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Switch,
  Textarea,
} from '@/components/ui';

export interface KnowledgeFormState {
  title: string;
  content: string;
  category: KnowledgeCategory;
  status: KnowledgeStatus;
  pinned: boolean;
}

export const EMPTY_KNOWLEDGE_FORM: KnowledgeFormState = {
  title: '',
  content: '',
  category: 'PROCEDURE',
  status: 'DRAFT',
  pinned: false,
};

export function KnowledgeFormModal({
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
  form: KnowledgeFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: KnowledgeFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedContent = form.content.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier l’article' : 'Nouvel article'}
      description="Publiés et archivés sont visibles par knowledge.view ; les brouillons sont réservés à knowledge.manage. Chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Créer l’article'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field
          label="Titre"
          required
          hint={`${KNOWLEDGE_TITLE_MIN} à ${KNOWLEDGE_TITLE_MAX} caractères.`}
        >
          <Input
            value={form.title}
            maxLength={KNOWLEDGE_TITLE_MAX}
            onChange={(event) => onChange({ ...form, title: event.target.value })}
            placeholder="Procédure de traitement des tickets"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Catégorie" required>
            <Select
              value={form.category}
              onChange={(event) =>
                onChange({ ...form, category: event.target.value as KnowledgeCategory })
              }
            >
              {KNOWLEDGE_CATEGORIES.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Statut"
            required
            hint={
              form.status === 'PUBLISHED'
                ? 'L’article est publié pour les porteurs de knowledge.view.'
                : form.status === 'ARCHIVED'
                  ? 'L’article reste consultable, classé comme archivé.'
                  : 'Brouillon : visible uniquement par les porteurs de knowledge.manage.'
            }
          >
            <Select
              value={form.status}
              onChange={(event) => onChange({ ...form, status: event.target.value as KnowledgeStatus })}
            >
              {KNOWLEDGE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {knowledgeStatusLabel(status)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Contenu"
          required
          hint={`${trimmedContent.length}/${KNOWLEDGE_CONTENT_MAX} caractères (${KNOWLEDGE_CONTENT_MIN} minimum).`}
        >
          <Textarea
            value={form.content}
            maxLength={KNOWLEDGE_CONTENT_MAX}
            className="min-h-56"
            onChange={(event) => onChange({ ...form, content: event.target.value })}
            placeholder="Étapes, consignes, règles ou réponses fréquentes…"
          />
        </Field>
        <div className="flex items-center rounded-lg border border-line bg-base/30 px-3 py-2">
          <Switch
            checked={form.pinned}
            onChange={(pinned) => onChange({ ...form, pinned })}
            label="Épingler l’article"
            description="L’article reste en tête de la base de connaissances."
          />
        </div>
      </div>
    </Modal>
  );
}
