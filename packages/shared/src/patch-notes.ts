/**
 * REDCORE — generation de patch notes.
 *
 * Les URL des fournisseurs sont fixes : elles ne peuvent pas etre remplacees
 * par une valeur saisie dans le navigateur, ce qui evite les appels SSRF.
 * La cle API reste stockee chiffree cote API.
 */

export const PATCH_NOTE_AI_PROVIDERS = [
  {
    key: 'zai',
    label: 'Z.ai — GLM',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    defaultModel: 'glm-4-flash',
    hint: 'Fournisseur OpenAI-compatible a faible cout.',
  },
  {
    key: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    hint: 'Compte OpenAI avec acces API.',
  },
] as const;

export type PatchNoteAiProvider = (typeof PATCH_NOTE_AI_PROVIDERS)[number]['key'];

export const DEFAULT_PATCH_NOTE_AI_PROVIDER: PatchNoteAiProvider = 'zai';

export function patchNoteAiProvider(key: string) {
  return PATCH_NOTE_AI_PROVIDERS.find((provider) => provider.key === key) ?? null;
}

export const PATCH_NOTE_TONES = [
  {
    key: 'community',
    label: 'Communautaire',
    instruction:
      'Ton chaleureux et direct, adapte a une communaute de joueurs. Reste concis et evite le jargon inutile.',
  },
  {
    key: 'professional',
    label: 'Professionnel',
    instruction:
      'Ton pose et factuel, adapte a une annonce officielle. Va droit au but et reste neutre.',
  },
  {
    key: 'technical',
    label: 'Technique',
    instruction:
      'Ton precis pour un public de developpeurs et de staff technique. Conserve les details utiles sans noyer le lecteur.',
  },
] as const;

export type PatchNoteTone = (typeof PATCH_NOTE_TONES)[number]['key'];

export const DEFAULT_PATCH_NOTE_TONE: PatchNoteTone = 'community';

/** Limite Discord pour le contenu texte d'un webhook. */
export const PATCH_NOTE_CONTENT_MAX = 2000;
export const PATCH_NOTE_SOURCE_MAX = 8000;
export const PATCH_NOTE_TITLE_MAX = 190;
export const PATCH_NOTE_VERSION_MAX = 64;
