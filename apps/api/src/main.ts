import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import type { Response } from 'express';
import helmet from 'helmet';
import type { Server } from 'node:http';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { configureHttpServer, installProcessErrorHandlers } from './common/runtime';
import { env } from './config/env';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
    bodyParser: false,
  });

  // Un logo de marque est envoye en data URL (max 256 Ko). La limite Nest
  // par defaut (100 Ko) rejetterait le formulaire de personnalisation.
  // Le corps brut de l'endpoint Discord est conserve : la verification Ed25519
  // porte sur les octets exacts recus, pas sur le JSON re-serialise.
  app.use(
    json({
      limit: '1mb',
      verify: (request, _response, buffer) => {
        if (
          request.url?.startsWith('/api/discord/interactions') ||
          request.url?.startsWith('/api/billing/webhook')
        ) {
          (request as typeof request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
        }
      },
    }),
  );
  app.use(urlencoded({ extended: false, limit: '100kb' }));

  app.set('trust proxy', env.trustProxy);
  app.setGlobalPrefix('api');
  app.disable('x-powered-by');
  app.disable('etag');
  app.use(cookieParser());
  app.use(
    helmet({
      // L'API ne sert que du JSON : une CSP verrouillee est sure. Swagger reste
      // accessible en developpement (CSP desactivee uniquement hors production).
      contentSecurityPolicy: env.isProd
        ? {
            directives: {
              defaultSrc: ["'none'"],
              baseUri: ["'none'"],
              formAction: ["'none'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: env.isProd ? { maxAge: 15_552_000, includeSubDomains: true } : false,
    }),
  );

  app.use(
    (
      request: { headers: Record<string, unknown>; path: string },
      response: { setHeader: (k: string, v: string) => void },
      next: () => void,
    ) => {
      const incoming = request.headers['x-request-id'];
      const requestId =
        typeof incoming === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(incoming)
          ? incoming
          : randomUUID();
      request.headers['x-request-id'] = requestId;
      response.setHeader('x-request-id', requestId);
      // Aucune reponse authentifiee ne doit etre mise en cache par un proxy ou
      // par le navigateur. L'OpenAPI public surcharge ceci plus bas.
      if (request.path.startsWith('/api')) {
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('Pragma', 'no-cache');
      }
      next();
    },
  );

  const allowedOrigins = new Set<string>([env.appOrigin]);
  if (!env.isProd) {
    for (let port = 3000; port <= 3005; port += 1) allowedOrigins.add(`http://localhost:${port}`);
    allowedOrigins.add(`http://127.0.0.1:3000`);
  }

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // requetes serveur / agents
      return callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-redcore-server', 'x-redcore-token', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
    maxAge: 600,
  });

  /**
   * Protection CSRF : toute ecriture portant un en-tete Origin inconnu est
   * refusee (403 explicite). Les clients serveur sans Origin (agents, CLI)
   * restent authentifies par jeton, et SameSite=Lax protege les cookies.
   * L'endpoint Discord est exempte : Discord n'envoie pas de cookie et
   * l'authenticite est assuree par la signature Ed25519 verifiee plus loin.
   */
  app.use(
    (
      request: { method: string; path: string; headers: Record<string, unknown> },
      response: { status: (code: number) => { json: (body: unknown) => void } },
      next: () => void,
    ) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
      if (request.path === '/api/discord/interactions') return next();
      const fetchSite = request.headers['sec-fetch-site'];
      if (fetchSite === 'cross-site') {
        return response.status(403).json({
          statusCode: 403,
          code: 'CROSS_SITE_WRITE',
          message: "Ecriture cross-site refusee.",
        });
      }
      const origin = request.headers.origin;
      if (typeof origin === 'string' && !allowedOrigins.has(origin)) {
        return response.status(403).json({
          statusCode: 403,
          code: 'INVALID_ORIGIN',
          message: "Origine non autorisee pour une operation d'ecriture.",
        });
      }
      return next();
    },
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('REDCORE API')
    .setDescription(
      "API de la plateforme REDCORE. Authentification par cookie httpOnly (rc_at) ou cle API `Authorization: Bearer rc_live_...`. Les routes agent utilisent x-redcore-server / x-redcore-token. Les cles TEST sont en lecture seule et chaque cle possede un quota horaire.",
    )
    .setVersion('0.1.0')
    .addCookieAuth('rc_at')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);

  // Documentation publique, disponible aussi en production. Elle ne contient
  // aucun secret : uniquement les chemins et les schemas de l'API.
  app.use('/api/openapi.json', (_request: unknown, response: Response) => {
    response.setHeader('Cache-Control', 'public, max-age=300');
    response.type('application/json').send(JSON.stringify(document));
  });

  if (!env.isProd) {
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const server = app.getHttpServer() as Server;
  configureHttpServer(server);
  server.on('error', (error) => {
    logger.error(`Erreur du serveur HTTP : ${error.message}`, error.stack);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log(`Signal ${signal} recu : arret propre de l'API.`);
    const forceExit = setTimeout(() => {
      logger.warn('Arret force apres 10 s.');
      process.exit(1);
    }, 10_000);
    forceExit.unref();
    try {
      await app.close();
      clearTimeout(forceExit);
      process.exit(0);
    } catch (error) {
      logger.error(
        `Erreur pendant l'arret : ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
  installProcessErrorHandlers(logger, () => void shutdown('uncaughtException'));

  await app.listen(env.port, env.host);
  logger.log(`API REDCORE disponible sur http://${env.host}:${env.port}/api`);
  if (!env.isProd) logger.log(`Documentation OpenAPI : http://localhost:${env.port}/api/docs`);
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    `Demarrage impossible : ${error instanceof Error ? error.message : String(error)}`,
    error instanceof Error ? error.stack : undefined,
  );
  process.exit(1);
});
