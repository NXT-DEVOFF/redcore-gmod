'use client';

import * as React from 'react';
import {
  PLANNING_ASSIGNEE_MAX,
  PLANNING_ASSIGNEE_MIN,
  PLANNING_NOTES_MAX,
  PLANNING_TITLE_MAX,
  PLANNING_TITLE_MIN,
  type StaffShiftView,
} from '@redcore/shared';
import {
  Button,
  Field,
  InlineNotice,
  Input,
  Modal,
  Textarea,
} from '@/components/ui';

export interface ShiftFormState {
  title: string;
  assignee: string;
  /** Valeurs datetime-local (heure locale). */
  startsAt: string;
  endsAt: string;
  notes: string;
}

export const EMPTY_SHIFT_FORM: ShiftFormState = {
  title: '',
  assignee: '',
  startsAt: '',
  endsAt: '',
  notes: '',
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

export function shiftToForm(shift: StaffShiftView): ShiftFormState {
  return {
    title: shift.title,
    assignee: shift.assignee,
    startsAt: toDateTimeLocal(shift.startsAt),
    endsAt: toDateTimeLocal(shift.endsAt),
    notes: shift.notes ?? '',
  };
}

export function ShiftFormModal({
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
  form: ShiftFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: ShiftFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedNotes = form.notes.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier le créneau' : 'Nouveau créneau de garde'}
      description="Les créneaux sont visibles par les porteurs de planning.view ; chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Ajouter le créneau'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Intitulé" required hint={`${PLANNING_TITLE_MIN} à ${PLANNING_TITLE_MAX} caractères.`}>
          <Input
            value={form.title}
            maxLength={PLANNING_TITLE_MAX}
            onChange={(event) => onChange({ ...form, title: event.target.value })}
            placeholder="Garde soirée modération"
          />
        </Field>
        <Field
          label="Membre assigné"
          required
          hint={`${PLANNING_ASSIGNEE_MIN} à ${PLANNING_ASSIGNEE_MAX} caractères (nom ou pseudo du membre staff).`}
        >
          <Input
            value={form.assignee}
            maxLength={PLANNING_ASSIGNEE_MAX}
            onChange={(event) => onChange({ ...form, assignee: event.target.value })}
            placeholder="Nom du membre staff"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Début"
            required
            hint={editing ? 'Inchangé : la date d’origine est conservée.' : 'Doit être dans le futur.'}
          >
            <Input
              type="datetime-local"
              value={form.startsAt}
              onChange={(event) => onChange({ ...form, startsAt: event.target.value })}
            />
          </Field>
          <Field label="Fin" required hint="Doit être après le début.">
            <Input
              type="datetime-local"
              value={form.endsAt}
              onChange={(event) => onChange({ ...form, endsAt: event.target.value })}
            />
          </Field>
        </div>
        <InlineNotice tone="info">
          Le statut est calculé automatiquement à partir des horaires : À venir, En cours ou Passé. Il ne se modifie
          pas à la main.
        </InlineNotice>
        <Field
          label="Notes"
          hint={`Facultatives, ${trimmedNotes.length}/${PLANNING_NOTES_MAX} caractères. Visible par les porteurs de planning.view.`}
        >
          <Textarea
            value={form.notes}
            maxLength={PLANNING_NOTES_MAX}
            className="min-h-28"
            onChange={(event) => onChange({ ...form, notes: event.target.value })}
            placeholder="Consignes de garde, points de vigilance, remplacement prévu…"
          />
        </Field>
      </div>
    </Modal>
  );
}
