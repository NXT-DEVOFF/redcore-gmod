'use client';

import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  POLL_DESCRIPTION_MAX,
  POLL_OPTION_MAX,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX,
  POLL_QUESTION_MIN,
  POLL_STATUSES,
  pollStatusLabel,
  type PollStatus,
  type PollView,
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

export interface PollFormState {
  question: string;
  description: string;
  /** Valeur du champ datetime-local (heure locale), vide pour une clôture manuelle. */
  closesAt: string;
  options: string[];
  status: PollStatus;
}

export const EMPTY_POLL_FORM: PollFormState = {
  question: '',
  description: '',
  closesAt: '',
  options: ['', ''],
  status: 'OPEN',
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDateTimeLocal(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function pollToForm(poll: PollView): PollFormState {
  return {
    question: poll.question,
    description: poll.description ?? '',
    closesAt: toDateTimeLocal(poll.closesAt),
    options: poll.options.map((option) => option.label),
    status: poll.status,
  };
}

export function PollFormModal({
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
  form: PollFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: PollFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const setOption = (index: number, value: string) => {
    const options = form.options.map((option, current) => (current === index ? value : option));
    onChange({ ...form, options });
  };

  const addOption = () => {
    if (form.options.length >= POLL_OPTIONS_MAX) return;
    onChange({ ...form, options: [...form.options, ''] });
  };

  const removeOption = (index: number) => {
    if (form.options.length <= POLL_OPTIONS_MIN) return;
    onChange({ ...form, options: form.options.filter((_option, current) => current !== index) });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier le sondage' : 'Nouveau sondage'}
      description="Visible par les porteurs de polls.view ; un seul vote par compte et par sondage."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Publier le sondage'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field
          label="Question"
          required
          hint={`${POLL_QUESTION_MIN} à ${POLL_QUESTION_MAX} caractères.`}
        >
          <Input
            value={form.question}
            maxLength={POLL_QUESTION_MAX}
            onChange={(event) => onChange({ ...form, question: event.target.value })}
            placeholder="Quel mode ouvrir pour la soirée du 20 ?"
          />
        </Field>
        <Field
          label="Description"
          hint={`Facultative, ${POLL_DESCRIPTION_MAX} caractères maximum.`}
        >
          <Textarea
            value={form.description}
            maxLength={POLL_DESCRIPTION_MAX}
            onChange={(event) => onChange({ ...form, description: event.target.value })}
            placeholder="Contexte, contraintes ou précisions utiles au vote…"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Clôture automatique"
            hint="Facultative, dans le futur. Vide = clôture manuelle."
          >
            <Input
              type="datetime-local"
              value={form.closesAt}
              onChange={(event) => onChange({ ...form, closesAt: event.target.value })}
            />
          </Field>
          {editing ? (
            <Field label="Statut" hint="Un sondage fermé n’accepte plus de vote.">
              <Select
                value={form.status}
                onChange={(event) =>
                  onChange({ ...form, status: event.target.value as PollStatus })
                }
              >
                {POLL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {pollStatusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        {editing ? (
          <InlineNotice tone="info">
            Les options ne sont plus modifiables après la création : créez un nouveau sondage pour
            changer les choix.
          </InlineNotice>
        ) : (
          <Field
            label="Options"
            required
            hint={`${POLL_OPTIONS_MIN} à ${POLL_OPTIONS_MAX} options différentes, ${POLL_OPTION_MAX} caractères maximum chacune.`}
          >
            <div className="space-y-2">
              {form.options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={option}
                    maxLength={POLL_OPTION_MAX}
                    onChange={(event) => setOption(index, event.target.value)}
                    placeholder={`Option ${index + 1}`}
                    aria-label={`Option ${index + 1}`}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={form.options.length <= POLL_OPTIONS_MIN}
                    onClick={() => removeOption(index)}
                    aria-label={`Retirer l’option ${index + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                variant="ghost"
                disabled={form.options.length >= POLL_OPTIONS_MAX}
                onClick={addOption}
              >
                <Plus className="h-3.5 w-3.5" /> Ajouter une option
              </Button>
            </div>
          </Field>
        )}
        {editing ? (
          <div className="rounded-lg border border-line bg-base/30 px-3 py-2">
            <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-faint">
              Options du sondage
            </p>
            <ul className="mt-1 space-y-1 text-[11.5px] text-muted">
              {form.options.map((option, index) => (
                <li key={index}>• {option}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
