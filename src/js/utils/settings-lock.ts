/**
 * Deployments managed by an IT team (VITE_LOCK_SETTINGS=true at build time):
 * no settings menu, and settings saved on a workstation are ignored.
 */
export const settingsLocked = (): boolean =>
  import.meta.env.VITE_LOCK_SETTINGS === 'true';
