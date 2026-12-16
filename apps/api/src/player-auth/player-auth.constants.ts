import { PLAYER_STEAM_OPENID_ENDPOINT, PLAYER_STEAM_STATE_TTL_MS } from '@redcore/shared';

export const PLAYER_SESSION_COOKIE = 'rc_ps';
export const PLAYER_STEAM_STATE_COOKIE = 'rc_psteam';
export const PLAYER_AUTH_COOKIE_PATH = '/api/player-auth';
export const PLAYER_STEAM_STATE_COOKIE_PATH = '/api/player-auth/steam';
export const PLAYER_STATE_COOKIE_MAX_AGE_MS = PLAYER_STEAM_STATE_TTL_MS;
export const STEAM_OPENID_NS = 'http://specs.openid.net/auth/2.0';
export const STEAM_OPENID_IDENTIFIER_SELECT = 'http://specs.openid.net/auth/2.0/identifier_select';
export const STEAM_OPENID_OP_ENDPOINT = PLAYER_STEAM_OPENID_ENDPOINT;
