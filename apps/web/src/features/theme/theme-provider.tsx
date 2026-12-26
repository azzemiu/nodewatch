import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { ThemeContext } from './theme-context';
import {
  loadPreference,
  savePreference,
  THEME_STORAGE_KEY,
  type ThemePreference,
  toPreference,
} from './theme-storage';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribeToSystem(onChange: () => void): () => void {
  const query = matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(loadPreference);
  const isSystemDark = useSyncExternalStore(
    subscribeToSystem,
    () => matchMedia(DARK_QUERY).matches,
  );
  const isDark = preference === 'dark' || (preference === 'system' && isSystemDark);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Another tab changed the theme. The key is null when the storage was cleared.
  useEffect(() => {
    const onStorage = ({ key, newValue }: StorageEvent) => {
      if (key === THEME_STORAGE_KEY || key === null) setPreference(toPreference(newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({
      preference,
      setPreference: (next: ThemePreference) => {
        savePreference(next);
        setPreference(next);
      },
    }),
    [preference],
  );
  return <ThemeContext value={value}>{children}</ThemeContext>;
}
