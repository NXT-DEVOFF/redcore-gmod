/**
 * REDCORE — politique de mot de passe partagee.
 *
 * Une seule source de verite pour l'API, le seed et l'interface. Les controles
 * sont volontairement simples et verifiables cote serveur :
 * - 12 caracteres minimum ;
 * - au moins une minuscule, une majuscule, un chiffre et un caractere special ;
 * - pas de suite evidente (`password`, `123456`, `azerty`, nom du produit).
 */

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_FRAGMENTS = [
  'password',
  'motdepasse',
  '123456',
  'azerty',
  'qwerty',
  'admin',
  'redcore',
  'darkrp',
  'letmein',
  'welcome',
];

export interface PasswordCheck {
  valid: boolean;
  issues: string[];
}

export function checkPassword(password: string): PasswordCheck {
  const issues: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    issues.push(`Au moins ${PASSWORD_MIN_LENGTH} caracteres.`);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    issues.push(`Au plus ${PASSWORD_MAX_LENGTH} caracteres.`);
  }
  if (!/[a-z]/.test(password)) issues.push('Au moins une minuscule.');
  if (!/[A-Z]/.test(password)) issues.push('Au moins une majuscule.');
  if (!/[0-9]/.test(password)) issues.push('Au moins un chiffre.');
  if (!/[^A-Za-z0-9]/.test(password)) issues.push('Au moins un caractere special.');

  const lower = password.toLowerCase();
  for (const fragment of COMMON_FRAGMENTS) {
    if (lower.includes(fragment)) {
      issues.push(`Ne doit pas contenir « ${fragment} ».`);
      break;
    }
  }

  return { valid: issues.length === 0, issues };
}
