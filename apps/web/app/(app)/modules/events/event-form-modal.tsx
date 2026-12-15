'use client';

import * as React from 'react';
import {
  EVENT_CAPACITY_MAX,
  EVENT_CAPACITY_MIN,
  EVENT_CATEGORIES,
  EVENT_DESCRIPTION_MAX,
  EVENT_DESCRIPTION_MIN,
  EVENT_LOCATION_MAX,
  EVENT_STATUSES,
  EVENT_TITLE_MAX,
  EVENT_TITLE_MIN,
  eventStatusLabel,
  type EventCategory,
  type EventServerView,
  type EventStatus,
  type RpEventView,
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

export interface EventFormState {
  title: string;
  description: string;
  category: EventCategory;
  status: EventStatus;
  /** Valeurs datetime-local (heure locale). */
  startsAt: string;
  endsAt: string;
  location: string;
  /** Champ texte pour accepter une saisie vide = capacite illimitee. */
  capacity: string;
  serverId: string;
}

export const EMPTY_EVENT_FORM: EventFormState = {
  title: '',
  description: '',
  category: 'ANIMATION',
  status: 'PLANNED',
  startsAt: '',
  endsAt: '',
  location: '',
  capacity: '',
  serverId: '',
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

export function eventToForm(event: RpEventView): EventFormState {
  return {
    title: event.title,
    description: event.description,
    category: event.category,
    status: event.status,
    startsAt: toDateTimeLocal(event.startsAt),
    endsAt: toDateTimeLocal(event.endsAt),
    location: event.location ?? '',
    capacity: event.capacity === null ? '' : String(event.capacity),
    serverId: event.serverId ?? '',
  };
}

export function EventFormModal({
  open,
  editing,
  form,
  servers,
  canViewServers,
  saving,
  canSubmit,
  onChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: boolean;
  form: EventFormState;
  servers: EventServerView[];
  canViewServers: boolean;
  saving: boolean;
  canSubmit: boolean;
  onChange: (next: EventFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}): React.ReactElement {
  const trimmedDescription = form.description.trim();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Modifier l’événement' : 'Nouvel événement RP'}
      description="Les événements sont visibles par les porteurs de events.view ; chaque écriture est auditée."
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={onSubmit}>
            {editing ? 'Enregistrer' : 'Publier l’événement'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Titre" required hint={`${EVENT_TITLE_MIN} à ${EVENT_TITLE_MAX} caractères.`}>
          <Input
            value={form.title}
            maxLength={EVENT_TITLE_MAX}
            onChange={(event) => onChange({ ...form, title: event.target.value })}
            placeholder="Course de rue à Downtown"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Catégorie" required>
            <Select
              value={form.category}
              onChange={(event) =>
                onChange({ ...form, category: event.target.value as EventCategory })
              }
            >
              {EVENT_CATEGORIES.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </Select>
          </Field>
          {editing ? (
            <Field label="Statut" hint="Planifié et En cours comptent comme « À venir ».">
              <Select
                value={form.status}
                onChange={(event) => onChange({ ...form, status: event.target.value as EventStatus })}
              >
                {EVENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {eventStatusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Statut initial" hint="Un nouvel événement commence au statut Planifié.">
              <Input value="Planifié" disabled readOnly />
            </Field>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Début" required hint={editing ? 'Inchangé : la date d’origine est conservée.' : 'Doit être dans le futur.'}>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lieu" hint={`Facultatif, ${EVENT_LOCATION_MAX} caractères maximum.`}>
            <Input
              value={form.location}
              maxLength={EVENT_LOCATION_MAX}
              onChange={(event) => onChange({ ...form, location: event.target.value })}
              placeholder="Downtown, Casino, base militaire…"
            />
          </Field>
          <Field
            label="Capacité"
            hint={`Facultative, de ${EVENT_CAPACITY_MIN} à ${EVENT_CAPACITY_MAX} places. Vide = illimitée.`}
          >
            <Input
              type="number"
              min={EVENT_CAPACITY_MIN}
              max={EVENT_CAPACITY_MAX}
              step={1}
              value={form.capacity}
              onChange={(event) => onChange({ ...form, capacity: event.target.value })}
              placeholder="32"
            />
          </Field>
        </div>
        {servers.length > 0 ? (
          <Field label="Serveur" hint="Facultatif : l’événement concerne tout le réseau si vide.">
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
        ) : (
          <InlineNotice tone="info">
            {canViewServers
              ? 'Aucun serveur disponible : l’événement concernera tout le réseau.'
              : 'Rattachement à un serveur indisponible : la permission servers.view est requise pour lister les serveurs.'}
          </InlineNotice>
        )}
        <Field
          label="Description"
          required
          hint={`${trimmedDescription.length}/${EVENT_DESCRIPTION_MAX} caractères (${EVENT_DESCRIPTION_MIN} minimum).`}
        >
          <Textarea
            value={form.description}
            maxLength={EVENT_DESCRIPTION_MAX}
            className="min-h-36"
            onChange={(event) => onChange({ ...form, description: event.target.value })}
            placeholder="Règles, déroulement, récompenses et consignes pour l’équipe…"
          />
        </Field>
      </div>
    </Modal>
  );
}
