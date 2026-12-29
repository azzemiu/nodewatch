import {
  type LucideIcon,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftDashed,
  Rows3,
  Rows4,
  Sun,
} from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/utils';
import { DENSITIES, setDensity, useDensity } from './density';
import { useSidebarSize } from './sidebar';
import { useTheme } from './theme-context';
import { THEME_PREFERENCES } from './theme-storage';

const LOOKS: Record<string, { label: string; Icon: LucideIcon }> = {
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
  system: { label: 'System', Icon: Monitor },
  comfortable: { label: 'Comfortable', Icon: Rows3 },
  compact: { label: 'Compact', Icon: Rows4 },
  labels: { label: 'Labels', Icon: PanelLeft },
  icons: { label: 'Icons only', Icon: PanelLeftDashed },
};

/** Radio buttons, so that the keyboard and screen readers work without extra code. */
function Choice<Option extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  options: readonly Option[];
  value: Option;
  onChange: (option: Option) => void;
}) {
  // Unique, because the settings can be visible twice.
  const id = useId();
  return (
    <fieldset aria-describedby={`${id}-hint`} className="min-w-0">
      <legend className="type-label">{label}</legend>
      <p id={`${id}-hint`} className="type-caption mt-0.5 mb-2 text-muted-foreground">
        {hint}
      </p>
      <div className="flex rounded-md bg-muted p-0.5">
        {options.map((option) => {
          const { label: name, Icon } = LOOKS[option]!;
          return (
            <label
              key={option}
              className={cn(
                'type-small flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-transparent px-2 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-11',
                'has-checked:border-border has-checked:bg-background has-checked:font-medium has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring',
              )}
            >
              <input
                type="radio"
                name={id}
                value={option}
                checked={value === option}
                onChange={() => onChange(option)}
                className="sr-only"
              />
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">{name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** How the application looks for this person in this browser. */
export function Appearance() {
  const { preference, setPreference } = useTheme();
  const density = useDensity();
  return (
    <div className="flex w-full max-w-sm flex-col gap-5">
      <Choice
        label="Theme"
        hint={preference === 'system' ? 'Follows your device' : 'The same on every page'}
        options={THEME_PREFERENCES}
        value={preference}
        onChange={setPreference}
      />
      <Choice
        label="Density"
        hint={density === 'compact' ? 'More rows at once' : 'More space and larger details'}
        options={DENSITIES}
        value={density}
        onChange={setDensity}
      />
    </div>
  );
}

/** The same choice as the button of the sidebar. Phones have none. */
export function SidebarAppearance() {
  const { isPhone, isCompact, setCompact } = useSidebarSize();
  if (isPhone) return null;
  return (
    <div className="w-full max-w-sm">
      <Choice
        label="Sidebar"
        hint="For windows about as wide as this one"
        options={['labels', 'icons']}
        value={isCompact ? 'icons' : 'labels'}
        onChange={(option) => setCompact(option === 'icons')}
      />
    </div>
  );
}
