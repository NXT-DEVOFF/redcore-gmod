import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

const DATABASE_UNAVAILABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  path: string;
  requestId: string | null;
  timestamp: string;
}

/**
 * Format d'erreur unique pour l'API. Le frontend peut donc toujours afficher un
 * message clair, et les 5xx sont journalises cote serveur.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request & { user?: { id: string } }>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Erreur interne du serveur.';
    let details: unknown;
    const requestPath = (request.path || request.originalUrl.split('?')[0] || '').slice(0, 512);

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const record = payload as Record<string, unknown>;
        message = typeof record.message === 'string' ? record.message : message;
        if (Array.isArray(record.message)) message = record.message.join(' ');
        code = typeof record.code === 'string' ? record.code : this.codeForStatus(status);
        details = record.details;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (DATABASE_UNAVAILABLE_CODES.has(exception.code)) {
        status = HttpStatus.SERVICE_UNAVAILABLE;
        code = 'DATABASE_UNAVAILABLE';
        message = 'Base de donnees temporairement indisponible.';
      } else if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'ALREADY_EXISTS';
        message = 'Cette ressource existe deja (valeur unique en conflit).';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'Ressource introuvable.';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.CONFLICT;
        code = 'DEPENDENCY_CONFLICT';
        message = 'Operation bloquee par une dependance existante.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        code = `PRISMA_${exception.code}`;
        message = 'La base de donnees a refuse cette operation.';
      }
    } else if (
      exception instanceof Prisma.PrismaClientInitializationError ||
      exception instanceof Prisma.PrismaClientRustPanicError ||
      (exception instanceof Prisma.PrismaClientUnknownRequestError &&
        /can't reach database|connection pool|timed out|server has closed/i.test(exception.message))
    ) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'DATABASE_UNAVAILABLE';
      message = 'Base de donnees temporairement indisponible.';
    }

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${requestPath} -> ${status} [${code}] ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const body: ErrorBody = {
      statusCode: status,
      code,
      message,
      details: status >= 500 ? undefined : details,
      path: requestPath,
      requestId: (request.headers['x-request-id'] as string | undefined) ?? null,
      timestamp: new Date().toISOString(),
    };

    if (response.headersSent) return;
    response.status(status).json(body);
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case 400:
        return 'BAD_REQUEST';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 429:
        return 'RATE_LIMITED';
      default:
        return 'ERROR';
    }
  }
}
