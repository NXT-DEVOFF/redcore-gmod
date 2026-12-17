import type { Server } from 'node:http';

/**
 * Le proxy nginx ferme les connexions inactives apres 60 s par defaut.
 * Node doit garder ses connexions un peu plus longtemps : sinon il peut fermer
 * une socket juste au moment ou nginx la reutilise, ce qui produit un 502
 * intermittent sur les routes appelees souvent (comme /api/agent/commands).
 */
export const HTTP_KEEP_ALIVE_TIMEOUT_MS = 65_000;
export const HTTP_HEADERS_TIMEOUT_MS = 66_000;
export const HTTP_REQUEST_TIMEOUT_MS = 120_000;

export function configureHttpServer(server: Server): void {
  server.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;
  server.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
  // Pas de coupure sur inactivite d'une requete en cours : requestTimeout
  // borne deja la reception, et les handlers longs (sauvegardes, exports)
  // doivent pouvoir terminer.
  server.timeout = 0;
}

interface ErrorLogger {
  error(message: string, stack?: string): void;
}

/**
 * Journalise les erreurs asynchrones isolees sans faire tomber l'API.
 * Une exception synchrone non geree est plus grave : apres trois occurrences
 * en une minute, on demande un arret propre pour que rc-boot redemarre sur un
 * processus sain plutot que de servir dans un etat incertain.
 */
export function installProcessErrorHandlers(
  logger: ErrorLogger,
  onFatal: (error: Error) => void,
  target: Pick<NodeJS.EventEmitter, 'on'> = process,
): void {
  target.on('unhandledRejection', (reason: unknown) => {
    logger.error(
      `Promesse rejetee non geree : ${reason instanceof Error ? reason.message : String(reason)}`,
      reason instanceof Error ? reason.stack : undefined,
    );
  });

  let windowStartedAt = Date.now();
  let recentUncaught = 0;
  target.on('uncaughtException', (error: Error) => {
    logger.error(`Exception non geree : ${error.message}`, error.stack);
    const now = Date.now();
    if (now - windowStartedAt > 60_000) {
      windowStartedAt = now;
      recentUncaught = 0;
    }
    recentUncaught += 1;
    if (recentUncaught >= 3) {
      logger.error("Trois exceptions non gerees en moins d'une minute : arret propre demande.");
      onFatal(error);
    }
  });
}
