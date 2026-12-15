import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'redcore:permissions';

/**
 * Exige une ou plusieurs permissions. Toutes sont requises.
 * Verification faite cote backend, jamais uniquement dans l'interface.
 */
export const RequirePermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS_KEY, permissions);
