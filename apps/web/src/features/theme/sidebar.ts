import { useSyncExternalStore } from 'react';
import { useMedia } from '@/lib/use-media';

const KEY = 'nodewatch-sidebar';
type Size = 'narrow' | 'wide';
/** Whether the sidebar shows icons only, for both kinds of windows. Empty without a choice. */
type Choices = Partial<Record<Size, boolean>>;

function parse(stored: string | null): Choices {
  try {
    const value: unknown = JSON.parse(stored ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([size, isCompact]) =>
          (size === 'narrow' || size === 'wide') && typeof isCompact === 'boolean',
      ),
    );
  } catch {
    return {};
  }
}

function load(): Choices {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
let current: Choices | undefined;

function change(next: Choices): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Another tab changed it. The key is null when the storage was cleared. */
function onStorage({ key, newValue }: StorageEvent): void {
  if (key === KEY || key === null) change(parse(newValue));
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

/**
 * Small windows start with the compact sidebar. A choice counts more, for windows of its size,
 * and stays for the next visit. The sidebar and the settings share it.
 */
export function useSidebarSize() {
  const isPhone = useMedia('(max-width: 47.99rem)');
  const isNarrow = useMedia('(max-width: 79.99rem)');
  const choices = useSyncExternalStore(subscribe, () => (current ??= load()));
  const size: Size = isNarrow ? 'narrow' : 'wide';

  const setCompact = (isCompact: boolean) => {
    const next = { ...choices, [size]: isCompact };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Without storage, the choice lasts until the page is closed.
    }
    change(next);
  };
  return { isPhone, isCompact: choices[size] ?? isNarrow, setCompact };
}
