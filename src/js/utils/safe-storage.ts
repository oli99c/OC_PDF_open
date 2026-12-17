import { settingsLocked } from './settings-lock.js';

const USER_SETTINGS = new Set([
  'fullWidthMode',
  'compactMode',
  'bentopdf_shortcuts',
]);

export const getStoredItem = (key: string): string | null => {
  if (settingsLocked() && USER_SETTINGS.has(key)) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const setStoredItem = (key: string, value: string): boolean => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

export const removeStoredItem = (key: string): boolean => {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
};
