import { Link } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { START_LINKS } from './start-links';

/** The end of the start page. */
export function PublicFooter() {
  return (
    <footer className="bg-background">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-12 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div>
          <NodewatchLogo width={140} />
          <p className="type-small mt-3 text-muted-foreground">
            Your infrastructure. Your team. One platform.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="-mx-2 flex flex-wrap gap-y-1">
            {START_LINKS.map(({ to, label }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="type-small flex min-h-11 items-center rounded-md px-3 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
