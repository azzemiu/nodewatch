/** Also used by public/theme.js. */
export const THEME_STORAGE_KEY = 'nodewatch-theme';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export function toPreference(value: string | null): ThemePreference {
  return THEME_PREFERENCES.find((preference) => preference === value) ?? 'system';
}

/** Browsers can block storage. The theme then follows the system and is not kept. */
export function loadPreference(): ThemePreference {
  try {
    return toPreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function savePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The choice still applies until the page is closed.
  }
}
