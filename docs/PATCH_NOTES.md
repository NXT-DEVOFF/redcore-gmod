# Patch notes IA et publication Discord

Onglet **Paramètres → Patch notes** (permission `discord.manage`).

## Parcours

1. Renseigner un webhook Discord et une clé API de fournisseur IA.
2. Activer l'intégration.
3. Saisir une version, un titre optionnel et les changements réels.
4. Générer, relire et corriger le texte dans l'aperçu.
5. Enregistrer en brouillon ou publier directement sur Discord.
6. L'historique conserve les brouillons, les envois et les échecs (50 dernières notes).

## Fournisseurs

| Fournisseur | URL fixe | Modèle par défaut |
| --- | --- | --- |
| Z.ai | `https://api.z.ai/api/paas/v4` | `glm-4-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |

Les URL sont définies dans `packages/shared/src/patch-notes.ts` : aucune URL de fournisseur
n'est fournie par le navigateur, ce qui évite les appels SSRF arbitraires. Le modèle reste
configurable, mais l'appel suit l'API OpenAI-compatible `/chat/completions`.

## Sécurité

- Le webhook et la clé API sont chiffrés en AES-256-GCM avec `APP_ENCRYPTION_KEY`.
- Les réponses de configuration ne contiennent que des valeurs masquées.
- Le webhook doit pointer vers un hôte Discord officiel et suivre
  `/api/webhooks/{id}/{token}` ; les identifiants dans l'URL, les ports et les query strings
  sont refusés.
- Toutes les routes exigent `discord.manage` et sont limitées par le throttle NestJS.
- La génération est limitée à 5 appels par minute et par client ; les envois à 10.
- Le contenu Discord est limité à 2 000 caractères et `allowed_mentions.parse` est vide :
  une note ne peut pas mentionner `@everyone` ou un rôle via le webhook.
- Les erreurs Discord et fournisseur sont enregistrées sur la note (statut `FAILED`) sans
  exposer les secrets.

## API

| Méthode | Route | Rôle |
| --- | --- | --- |
| `GET` | `/api/patch-notes/config` | Configuration masquée |
| `PUT` | `/api/patch-notes/config` | Enregistrer/rotation des secrets |
| `GET` | `/api/patch-notes` | Historique (50 dernières) |
| `POST` | `/api/patch-notes/generate` | Générer une note avec l'IA |
| `POST` | `/api/patch-notes` | Enregistrer et éventuellement publier |
| `POST` | `/api/patch-notes/:id/send` | Publier un brouillon ou réessayer un échec |

## Limites

Un vrai appel IA et un vrai webhook Discord ne peuvent pas être validés sans les
identifiants du propriétaire. Sans configuration, les routes répondent explicitement
`PATCH_NOTES_NOT_CONFIGURED` ou `PATCH_NOTES_DISABLED`.
