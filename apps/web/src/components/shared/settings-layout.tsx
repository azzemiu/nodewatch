import { type ReactNode, useId } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

export interface SettingsLink {
  label: string;
  path: string;
  /** Another area, apart from the pages of these settings. */
  isElsewhere?: boolean;
}

interface SettingsLayoutProps {
  title: string;
  description: ReactNode;
  /** Names the links for screen readers. */
  label: string;
  links: readonly SettingsLink[];
  children: ReactNode;
}

/**
 * Several pages with one header and their links beside them, or above them where there is no
 * room. All links are visible, because a row that scrolls would hide the last ones.
 */
export function SettingsLayout({
  title,
  description,
  label,
  links,
  children,
}: SettingsLayoutProps) {
  return (
    <div className="@container">
      <header className="border-b px-4 py-4 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          <h1 className="type-page wrap-anywhere">{title}</h1>
          <p className="type-small mt-0.5 wrap-anywhere text-muted-foreground">{description}</p>
        </div>
      </header>
      <div className="px-4 pb-12 sm:px-8">
        <div className="mx-auto w-full max-w-5xl @3xl:grid @3xl:grid-cols-[11.5rem_minmax(0,1fr)] @3xl:gap-10">
          <nav
            aria-label={label}
            className="-mx-2 border-b py-2 @3xl:mx-0 @3xl:-ml-3 @3xl:border-b-0 @3xl:pt-(--density-gap)"
          >
            <ul className="flex flex-wrap gap-0.5 @3xl:flex-col">
              {links.map(({ label, path, isElsewhere }) => (
                <li key={path} className={cn(isElsewhere && '@3xl:mt-3')}>
                  <NavLink
                    to={path}
                    end
                    className="type-small flex min-h-(--density-nav) items-center rounded-md px-3 text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground pointer-coarse:min-h-11"
                  >
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex min-w-0 flex-col gap-10 pt-(--density-gap)">{children}</div>
        </div>
      </div>
    </div>
  );
}

interface SettingsSectionProps {
  title: string;
  text?: ReactNode;
  children?: ReactNode;
}

export function SettingsSection({ title, text, children }: SettingsSectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="type-h3">
        {title}
      </h2>
      {text && (
        <p className="type-small mt-0.5 max-w-[64ch] text-pretty wrap-anywhere text-muted-foreground">
          {text}
        </p>
      )}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

interface SettingsRowProps {
  title: string;
  text: ReactNode;
  /** One button. Without it, the text says why there is none. */
  action?: ReactNode;
}

/** One thing that can be done, and what it means. Put several into a list inside a `Panel`. */
export function SettingsRow({ title, text, action }: SettingsRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="type-h4">{title}</h3>
        <p className="type-small mt-0.5 max-w-[60ch] text-pretty wrap-anywhere text-muted-foreground">
          {text}
        </p>
      </div>
      {action}
    </li>
  );
}
