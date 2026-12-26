import './showcase.css';
import { Link } from 'react-router';
import { PageHeader } from '@/components/shared/headers';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { Badge } from '@/components/ui/badge';
import { Toaster } from '@/components/ui/sonner';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { Branding } from './branding';
import { Content, Feedback, States, Statuses, Tables } from './content';
import { Buttons, Forms } from './controls';
import { Colors, Shapes, Typography } from './foundations';
import { Navigation, Overlays } from './overlays';

const SECTIONS = [
  ['branding', 'Branding'],
  ['colors', 'Colors'],
  ['typography', 'Typography'],
  ['shapes', 'Radius and shadow'],
  ['buttons', 'Buttons'],
  ['forms', 'Form controls'],
  ['statuses', 'Statuses'],
  ['content', 'Cards and badges'],
  ['tables', 'Tables'],
  ['feedback', 'Alerts and progress'],
  ['states', 'States'],
  ['navigation', 'Navigation'],
  ['overlays', 'Overlays'],
];

/** All components on one page. Only for development, and it sends no requests. */
export function UiShowcase() {
  return (
    <>
      <header className="sticky top-0 z-sticky border-b bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="rounded-sm">
              <NodewatchLogo width={152} />
            </Link>
            <Badge variant="secondary" className="max-sm:hidden">
              Development only
            </Badge>
          </div>
          <ThemeSwitch />
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label="Sections" className="lg:sticky lg:top-22 lg:self-start">
          <ul className="flex flex-wrap gap-1 lg:flex-col">
            {SECTIONS.map(([id, title]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="type-small block rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="flex min-w-0 flex-col gap-10">
          <PageHeader
            title="UI components"
            description="The design system of Nodewatch. All content on this page is sample content."
          />
          <Branding />
          <Colors />
          <Typography />
          <Shapes />
          <Buttons />
          <Forms />
          <Statuses />
          <Content />
          <Tables />
          <Feedback />
          <States />
          <Navigation />
          <Overlays />
        </main>
      </div>
      <Toaster />
    </>
  );
}
