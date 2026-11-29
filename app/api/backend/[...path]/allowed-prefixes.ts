/**
 * Backend API prefixes the browser is allowed to reach through the same-origin
 * proxy. Keep in sync with services/*.ts (see route.test.ts).
 */
export const ALLOWED_API_PREFIXES = [
  'auth',
  'users',
  'workspaces',
  'invitations',
  'billing',
  'notifications',
  'integrations',
  'imports',
  'search',
  'ai',
  'analytics',
  'privacy-requests',
  'onboarding',
] as const;
