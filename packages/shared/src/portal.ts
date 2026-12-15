/**
 * REDCORE — portail joueur : limites partagees API / interface.
 */

export const PORTAL_POST_TITLE_MAX = 160;
export const PORTAL_POST_EXCERPT_MAX = 400;
export const PORTAL_POST_CONTENT_MAX = 8000;

export const PORTAL_POST_STATUSES = ['DRAFT', 'PUBLISHED'] as const;

export type PortalPostStatus = (typeof PORTAL_POST_STATUSES)[number];
