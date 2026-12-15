import { Transform, type TransformFnParams } from 'class-transformer';
import {
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { DASHBOARD_WIDGET_KEYS } from '@redcore/shared';

// Empeche la conversion implicite du pipe global et ne garde que la valeur
// brute fournie par le client (tableau attendu, cles texte).
function rawWidgets({ obj, key, value }: TransformFnParams): unknown {
  const raw = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
  if (!Array.isArray(raw)) return raw;
  return raw.map((item) => (typeof item === 'string' ? item.trim() : item));
}

// Un seul message explicite par premiere erreur rencontree, y compris quand
// la valeur n'est pas un tableau.
function widgetListError(value: unknown): string | null {
  if (!Array.isArray(value)) return 'La liste des widgets doit etre un tableau.';
  if (value.length > DASHBOARD_WIDGET_KEYS.length) return 'Trop de widgets pour le tableau de bord.';
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') return 'Chaque widget doit etre une cle texte.';
    const key = item.trim();
    if (!DASHBOARD_WIDGET_KEYS.includes(key)) return 'Widget inconnu.';
    if (seen.has(key)) return 'Un widget ne peut apparaitre qu une seule fois.';
    seen.add(key);
  }
  return null;
}

@ValidatorConstraint({ name: 'dashboardWidgetList', async: false })
class DashboardWidgetListConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return widgetListError(value) === null;
  }

  defaultMessage(args: ValidationArguments): string {
    return widgetListError(args.value) ?? 'Composition de widgets invalide.';
  }
}

export class UpdateWidgetsDto {
  @Transform(rawWidgets)
  @Validate(DashboardWidgetListConstraint)
  widgets!: string[];
}
