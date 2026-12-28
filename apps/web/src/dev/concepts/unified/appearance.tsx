import { Monitor, Moon, Rows3, Rows4, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTheme } from '@/features/theme/theme-context';
import { DENSITIES, useDensity } from './density';
import { Segmented } from './parts';

const THEMES = [
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'system', label: 'System', Icon: Monitor },
] as const;
const SPACES = [
  { id: 'comfortable', label: 'Comfortable', Icon: Rows3 },
  { id: 'compact', label: 'Compact', Icon: Rows4 },
] as const;

/** Theme and density, the same beside the name of the account and on its page. */
export function Appearance() {
  const { preference, setPreference } = useTheme();
  const { density, setDensity } = useDensity();
  const row = (label: string, text: string, control: ReactNode) => (
    <div>
      <p className="type-label">{label}</p>
      <p className="type-caption mt-0.5 mb-2 text-muted-foreground">{text}</p>
      {control}
    </div>
  );
  const fill = 'w-full [&>button]:flex-1 [&>button]:justify-center';
  return (
    <div className="flex w-full max-w-sm flex-col gap-5">
      {row(
        'Theme',
        preference === 'system' ? 'Follows your device' : 'The same on every page',
        <Segmented
          label="Theme"
          value={preference}
          options={THEMES}
          onChange={setPreference}
          className={fill}
        />,
      )}
      {row(
        'Density',
        DENSITIES.find(({ id }) => id === density)!.text,
        <Segmented
          label="Density"
          value={density}
          options={SPACES}
          onChange={setDensity}
          className={fill}
        />,
      )}
    </div>
  );
}
