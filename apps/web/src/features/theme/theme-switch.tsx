import { type LucideIcon, Monitor, Moon, Sun } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/utils';
import { useTheme } from './theme-context';
import { THEME_PREFERENCES, type ThemePreference } from './theme-storage';

const OPTIONS: Record<ThemePreference, { label: string; short: string; Icon: LucideIcon }> = {
  light: { label: 'Light theme', short: 'Light', Icon: Sun },
  dark: { label: 'Dark theme', short: 'Dark', Icon: Moon },
  system: { label: 'System theme', short: 'System', Icon: Monitor },
};

const SIZE = 'size-8 pointer-coarse:size-11';

interface ThemeSwitchProps {
  /** Fills the width and shows a word below each icon, for menus on phones. */
  hasLabels?: boolean;
}

/**
 * Radio buttons, so that the keyboard and screen readers work without extra code. For fingers,
 * the buttons are larger and the icons stay the same.
 */
export function ThemeSwitch({ hasLabels = false }: ThemeSwitchProps) {
  const { preference, setPreference } = useTheme();
  // Unique, because a menu may show a second switch.
  const name = useId();
  return (
    <fieldset className="relative flex rounded-lg border bg-background p-0.5">
      <legend className="sr-only">Theme</legend>
      {/* One surface that glides to the selected option. */}
      <span
        aria-hidden="true"
        className={cn(
          'absolute rounded-md bg-accent transition-[translate] duration-slow ease-out',
          hasLabels ? 'inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)]' : SIZE,
        )}
        style={{ translate: `${THEME_PREFERENCES.indexOf(preference) * 100}% 0` }}
      />
      {THEME_PREFERENCES.map((option) => {
        const { label, short, Icon } = OPTIONS[option];
        return (
          <label
            key={option}
            title={label}
            className={cn(
              'relative flex cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-[color,scale] ease-out hover:text-foreground active:scale-90 has-checked:text-accent-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring',
              hasLabels ? 'type-small h-14 min-w-0 flex-1 flex-col gap-1' : SIZE,
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={preference === option}
              onChange={() => setPreference(option)}
              className="sr-only"
            />
            <Icon aria-hidden="true" className="size-4" />
            {hasLabels && <span aria-hidden="true">{short}</span>}
            <span className="sr-only">{label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
