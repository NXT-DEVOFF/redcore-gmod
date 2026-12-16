/**
 * Client HTTP du frontend.
 *
 * - Toutes les requetes passent par l'origine Next.js (`/api` -> proxy NestJS) :
 *   les cookies httpOnly restent de premiere partie et aucun jeton n'est
 *   manipulable par le JavaScript du navigateur.
 * - En cas de 401, une tentative de refresh silencieuse est faite une fois.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorBody {
  statusCode?: number;
  code?: string;
  message?: string;
  details?: unknown;
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export function apiUrl(path: string): string {
  return `/api${path.startsWith('/') ? path : `/${path}`}`;
}

export async function api<T>(path: string, init: RequestInit = {}, allowRetry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('Accept', 'application/json');

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Serveur injoignable. Verifiez que l’API REDCORE est demarree.');
  }

  if (
    response.status === 401 &&
    allowRetry &&
    !path.startsWith('/auth/') &&
    !path.startsWith('/player-auth/')
  ) {
    const refreshed = await refreshSession();
    if (refreshed) return api<T>(path, init, false);
  }

  if (response.status === 204) return undefined as T;

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? ((await response.json().catch(() => null)) as unknown) : null;

  if (!response.ok) {
    const body = (payload ?? {}) as ErrorBody;
    throw new ApiError(
      response.status,
      body.code ?? `HTTP_${response.status}`,
      body.message ?? `La requete a echoue (HTTP ${response.status}).`,
      body.details,
    );
  }

  return payload as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Erreur inattendue.';
}
