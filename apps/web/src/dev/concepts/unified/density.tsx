import { createContext, type ReactNode, use, useLayoutEffect, useMemo, useState } from 'react';
import { useMedia } from '../shared/use-media';

export const DENSITIES = [
  { id: 'comfortable', label: 'Comfortable', text: 'More space and larger details' },
  { id: 'compact', label: 'Compact', text: 'More rows at once' },
] as const;
export type Density = (typeof DENSITIES)[number]['id'];

/** Heights of rows in pixels. The list needs them before it draws, so CSS cannot hold them. */
const ROWS = {
  comfortable: { incident: 68, asset: 64, table: 52, group: 48 },
  compact: { incident: 52, asset: 50, table: 40, group: 38 },
};
const KEY = 'nodewatch-density';
const isDensity = (value: unknown): value is Density =>
  DENSITIES.some((density) => density.id === value);

/** A link can ask for a density, which helps to compare both. Otherwise the last choice stays. */
function initial(): Density {
  const asked = new URLSearchParams(window.location.search).get('density');
  if (isDensity(asked)) return asked;
  try {
    const stored = localStorage.getItem(KEY);
    return isDensity(stored) ? stored : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

const DensityContext = createContext<{ density: Density; setDensity: (next: Density) => void }>({
  density: 'comfortable',
  setDensity: () => undefined,
});

/**
 * A preference of the person, like the theme. It only changes tokens and heights: every density
 * uses the same components, texts and permissions.
 */
export function DensityProvider({ children }: { children: ReactNode }) {
  const [density, setState] = useState(initial);
  // Menus and dialogs are outside of the page, so the root carries it.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset['density'] = density;
    return () => {
      delete root.dataset['density'];
    };
  }, [density]);
  const value = useMemo(
    () => ({
      density,
      setDensity: (next: Density) => {
        setState(next);
        try {
          localStorage.setItem(KEY, next);
        } catch {
          // The choice lasts until the page is closed.
        }
      },
    }),
    [density],
  );
  return <DensityContext value={value}>{children}</DensityContext>;
}

export const useDensity = () => use(DensityContext);

/** Fingers need 44 pixels, whatever the density is. */
export function useRows() {
  const { density } = useDensity();
  const isTouch = useMedia('(pointer: coarse)');
  const rows = ROWS[density];
  return useMemo(
    () => (isTouch ? { ...rows, table: Math.max(rows.table, 48) } : rows),
    [isTouch, rows],
  );
}
