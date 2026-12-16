import type { Request } from 'express';

export interface PlayerAuthContext {
  sessionId: string;
  accountId: string;
  steamId32: string;
}

export interface AuthenticatedPlayerRequest extends Request {
  playerAuth?: PlayerAuthContext;
}
