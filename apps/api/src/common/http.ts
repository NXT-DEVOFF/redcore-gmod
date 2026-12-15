const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_MAX_RESPONSE_BYTES = 2_000_000;

/**
 * Appel HTTP sortant maitrise :
 * - delai maximal ;
 * - pas de suivi automatique des redirections (evite un rebond vers une cible
 *   interne non validee) ;
 * - le corps est lu par `readTextLimited` avec une taille maximale.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  return fetch(url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function readTextLimited(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
): Promise<string> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error('Reponse distante trop volumineuse.');
  }

  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new Error('Reponse distante trop volumineuse.');
  }
  return text;
}

export async function readJsonLimited<T>(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
): Promise<T> {
  return JSON.parse(await readTextLimited(response, maxBytes)) as T;
}

/**
 * Valide et normalise une URL de base http(s) d'integration.
 * Refuse les identifiants dans l'URL, les fragments et les requetes : une URL
 * de panel ne doit contenir que l'origine et un eventuel chemin de base.
 */
export function normalizeHttpBaseUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error("L'URL doit etre une URL absolue http(s).");
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error("Seules les URL http(s) sont acceptees.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("L'URL ne doit pas contenir d'identifiants.");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("L'URL ne doit pas contenir de requete ni de fragment.");
  }
  const path = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${path}`;
}
