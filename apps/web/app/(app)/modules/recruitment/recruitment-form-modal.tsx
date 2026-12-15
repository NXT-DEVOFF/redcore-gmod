'use client';

import * as React from 'react';
import {
  RECRUITMENT_CANDIDATE_NAME_MAX,
  RECRUITMENT_CANDIDATE_NAME_MIN,
  RECRUITMENT_CONTACT_MAX,
  RECRUITMENT_CONTACT_MIN,
  RECRUITMENT_MOTIVATION_MAX,
  RECRUITMENT_MOTIVATION_MIN,
  RECRUITMENT_NOTE_MAX,
  RECRUITMENT_POSITION_MAX,
  RECRUITMENT_POSITION_MIN,
  RECRUITMENT_STATUSES,
  recruitmentStatusLabel,
  type RecruitmentStatus,
} from '@redcore/shared';
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';

export interface RecruitmentFormState {
  candidateName: string;
  position: string;
  contact: string;
  motivation: string;
  internalNote: string;
  status: RecruitmentStatus;
}

export const EMPTY_RECRUITMENT_FORM: RecruitmentFormState = {
  candidateName: '',
  position: '',
  contact: '',
  motivation: '',
  internalNote: '',
  status: 'NEW',
};

export function RecruitmentFormModal({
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
  form: RecruitmentFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: RecruitmentFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedMotivation = form.motivation.trim();
  const trimmedNote = form.internalNote.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier la candidature' : 'Nouvelle candidature'}
      description="Suivi interne visible par les porteurs de recruitment.view ; chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Ajouter la candidature'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Candidat"
            required
            hint={`${RECRUITMENT_CANDIDATE_NAME_MIN} à ${RECRUITMENT_CANDIDATE_NAME_MAX} caractères.`}
          >
            <Input
              value={form.candidateName}
              maxLength={RECRUITMENT_CANDIDATE_NAME_MAX}
              onChange={(event) => onChange({ ...form, candidateName: event.target.value })}
              placeholder="Pseudo ou nom du candidat"
            />
          </Field>
          <Field
            label="Poste visé"
            required
            hint={`${RECRUITMENT_POSITION_MIN} à ${RECRUITMENT_POSITION_MAX} caractères.`}
          >
            <Input
              value={form.position}
              maxLength={RECRUITMENT_POSITION_MAX}
              onChange={(event) => onChange({ ...form, position: event.target.value })}
              placeholder="Modérateur, Support, Développeur…"
            />
          </Field>
        </div>
        <Field
          label="Contact"
          required
          hint={`${RECRUITMENT_CONTACT_MIN} à ${RECRUITMENT_CONTACT_MAX} caractères (Discord, Steam ou e-mail).`}
        >
          <Input
            value={form.contact}
            maxLength={RECRUITMENT_CONTACT_MAX}
            onChange={(event) => onChange({ ...form, contact: event.target.value })}
            placeholder="discord:pseudo#0001"
          />
        </Field>
        {editing ? (
          <Field label="Statut" required hint="Étape actuelle du traitement de la candidature.">
            <Select
              value={form.status}
              onChange={(event) => onChange({ ...form, status: event.target.value as RecruitmentStatus })}
            >
              {RECRUITMENT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {recruitmentStatusLabel(status)}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Statut initial" hint="Une nouvelle candidature commence au statut Nouvelle.">
            <Input value="Nouvelle" disabled readOnly />
          </Field>
        )}
        <Field
          label="Motivation"
          required
          hint={`${trimmedMotivation.length}/${RECRUITMENT_MOTIVATION_MAX} caractères (${RECRUITMENT_MOTIVATION_MIN} minimum).`}
        >
          <Textarea
            value={form.motivation}
            maxLength={RECRUITMENT_MOTIVATION_MAX}
            className="min-h-32"
            onChange={(event) => onChange({ ...form, motivation: event.target.value })}
            placeholder="Message de motivation, disponibilités et expérience…"
          />
        </Field>
        <Field
          label="Note interne"
          hint={`Facultative, ${trimmedNote.length}/${RECRUITMENT_NOTE_MAX} caractères. Visible par les porteurs de recruitment.view.`}
        >
          <Textarea
            value={form.internalNote}
            maxLength={RECRUITMENT_NOTE_MAX}
            className="min-h-24"
            onChange={(event) => onChange({ ...form, internalNote: event.target.value })}
            placeholder="Retour d’entretien, points à vérifier, décision…"
          />
        </Field>
      </div>
    </Modal>
  );
}
