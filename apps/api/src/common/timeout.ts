/**
 * Borne une operation asynchrone pour qu'un appel bloque (base de donnees,
 * Redis, service externe) ne fige jamais une requete HTTP ou le demarrage.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'operation',
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} : delai de ${timeoutMs} ms depasse.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
