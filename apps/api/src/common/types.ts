import type { Request } from 'express';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  roleKey: string;
  roleName: string;
  rolePriority: number;
  permissions: string[];
  sessionId: string | null;
  via: 'session' | 'api_key';
  totpEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
}

export interface AgentContext {
  id: string;
  name: string;
  slug: string;
  environment: string;
}

export interface RequestWithUser extends Request {
  user?: AuthUser;
  agentServer?: AgentContext;
}
