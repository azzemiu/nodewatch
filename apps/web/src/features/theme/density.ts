import { useLayoutEffect, useSyncExternalStore } from 'react';

/** Also used by public/theme.js. */
export const DENSITY_STORAGE_KEY = 'nodewatch-density';

export const DENSITIES = ['comfortable', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

const toDensity = (value: string | null | undefined): Density =>
  value === 'compact' ? 'compact' : 'comfortable';

/** Browsers can block storage. The choice then lasts until the page is closed. */
function load(): Density {
  try {
    return toDensity(localStorage.getItem(DENSITY_STORAGE_KEY));
  } catch {
    return toDensity(document.documentElement.dataset['density']);
  }
}

const listeners = new Set<() => void>();
let current: Density | undefined;

function change(next: Density): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Another tab changed the density. The key is null when the storage was cleared. */
function onStorage({ key, newValue }: StorageEvent): void {
  if (key === DENSITY_STORAGE_KEY || key === null) change(toDensity(newValue));
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener('storage', onStorage);
    // Changes are not noticed any more, so the next page reads the storage again.
    current = undefined;
  };
}

export function setDensity(next: Density): void {
  try {
    localStorage.setItem(DENSITY_STORAGE_KEY, next);
  } catch {
    // See above.
  }
  document.documentElement.dataset['density'] = next;
  change(next);
}

/** A preference of the person, like the theme. It changes sizes only, through tokens. */
export function useDensity(): Density {
  const density = useSyncExternalStore(subscribe, () => (current ??= load()));
  // Menus and dialogs are outside of the page, so the root carries it.
  useLayoutEffect(() => {
    document.documentElement.dataset['density'] = density;
  }, [density]);
  return density;
}
