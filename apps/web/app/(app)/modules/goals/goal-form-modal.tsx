'use client';

import * as React from 'react';
import {
  GOAL_DESCRIPTION_MAX,
  GOAL_OWNER_MAX,
  GOAL_OWNER_MIN,
  GOAL_STATUSES,
  GOAL_TITLE_MAX,
  GOAL_TITLE_MIN,
  goalStatusLabel,
  type GoalStatus,
  type TeamGoalView,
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

export interface GoalFormState {
  title: string;
  description: string;
  owner: string;
  /** Date calendaire AAAA-MM-JJ ou chaine vide. */
  dueDate: string;
  /** Champ texte pour distinguer une saisie invalide d'un nombre. */
  progress: string;
  status: GoalStatus;
}

export const EMPTY_GOAL_FORM: GoalFormState = {
  title: '',
  description: '',
  owner: '',
  dueDate: '',
  progress: '0',
  status: 'ACTIVE',
};

export function goalToForm(goal: TeamGoalView): GoalFormState {
  return {
    title: goal.title,
    description: goal.description ?? '',
    owner: goal.owner,
    dueDate: goal.dueDate ?? '',
    progress: String(goal.progress),
    status: goal.status,
  };
}

export function GoalFormModal({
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
  form: GoalFormState;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: GoalFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedDescription = form.description.trim();
  const progressBeforeDone = React.useRef<string | null>(null);

  // Une nouvelle ouverture repart sans progression memorisee.
  React.useEffect(() => {
    progressBeforeDone.current = null;
  }, [open, editing]);

  // Passer a Atteint fixe la progression a 100 % ; quitter Atteint restaure la
  // progression d'avant la bascule pour ne pas la modifier a l'insu de l'utilisateur.
  const handleStatusChange = (nextStatus: GoalStatus) => {
    if (nextStatus === form.status) return;
    if (nextStatus === 'DONE') {
      progressBeforeDone.current = form.progress;
      onChange({ ...form, status: nextStatus, progress: '100' });
      return;
    }
    const restoredProgress =
      form.status === 'DONE' && progressBeforeDone.current !== null
        ? progressBeforeDone.current
        : form.progress;
    progressBeforeDone.current = null;
    onChange({ ...form, status: nextStatus, progress: restoredProgress });
  };

  const progressHint =
    form.status === 'DONE'
      ? 'Un objectif Atteint doit rester à 100 %.'
      : form.status === 'ACTIVE'
        ? editing
          ? 'De 0 à 99 % tant que l’objectif reste En cours : passez le statut à Atteint pour 100 %.'
          : 'De 0 à 99 % à la création : le statut initial est En cours.'
        : 'Objectif Abandonné : la progression est conservée en l’état.';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier l’objectif' : 'Nouvel objectif d’équipe'}
      description="Les objectifs sont visibles par les porteurs de goals.view ; chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Créer l’objectif'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Intitulé" required hint={`${GOAL_TITLE_MIN} à ${GOAL_TITLE_MAX} caractères.`}>
          <Input
            value={form.title}
            maxLength={GOAL_TITLE_MAX}
            onChange={(event) => onChange({ ...form, title: event.target.value })}
            placeholder="Former l’équipe modération aux nouvelles règles"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Responsable"
            required
            hint={`${GOAL_OWNER_MIN} à ${GOAL_OWNER_MAX} caractères (nom ou pseudo du membre staff).`}
          >
            <Input
              value={form.owner}
              maxLength={GOAL_OWNER_MAX}
              onChange={(event) => onChange({ ...form, owner: event.target.value })}
              placeholder="Nom du responsable"
            />
          </Field>
          <Field
            label="Échéance"
            hint="Facultative (AAAA-MM-JJ). À la création : aujourd’hui ou plus tard ; inchangée, une échéance passée est conservée."
          >
            <Input
              type="date"
              value={form.dueDate}
              onChange={(event) => onChange({ ...form, dueDate: event.target.value })}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {editing ? (
            <Field
              label="Statut"
              required
              hint="Atteint fixe la progression à 100 % ; Abandonné conserve la progression."
            >
              <Select
                value={form.status}
                onChange={(event) => handleStatusChange(event.target.value as GoalStatus)}
              >
                {GOAL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {goalStatusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Statut initial" hint="Un nouvel objectif commence au statut En cours.">
              <Input value="En cours" disabled readOnly />
            </Field>
          )}
          <Field label="Progression" required hint={progressHint}>
            <Input
              type="number"
              min={0}
              max={100}
              step={1}
              value={form.progress}
              onChange={(event) => onChange({ ...form, progress: event.target.value })}
              placeholder="0"
            />
          </Field>
        </div>
        <InlineNotice tone="info">
          Un objectif En cours reste entre 0 et 99 %. Pour le clôturer à 100 %, passez son statut à Atteint ; pour
          rouvrir un objectif Atteint, baissez sa progression en même temps que le statut repasse En cours.
        </InlineNotice>
        <Field
          label="Description"
          hint={`Facultative, ${trimmedDescription.length}/${GOAL_DESCRIPTION_MAX} caractères.`}
        >
          <Textarea
            value={form.description}
            maxLength={GOAL_DESCRIPTION_MAX}
            className="min-h-24"
            onChange={(event) => onChange({ ...form, description: event.target.value })}
            placeholder="Contexte, résultat attendu, étapes clés…"
          />
        </Field>
      </div>
    </Modal>
  );
}
