import './concepts.css';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { NodewatchLogo } from '@/components/shared/nodewatch-logo';
import { buttonVariants } from '@/components/ui/button';
import { ThemeSwitch } from '@/features/theme/theme-switch';
import { usePageTitle } from '@/lib/use-page-title';

const SCREENS = [
  ['overview', 'Overview'],
  ['incidents', 'Incidents'],
  ['tasks', 'Tasks'],
  ['assets', 'Assets'],
  ['members', 'Members'],
  ['new-workspace', 'New workspace'],
] as const;

const ROWS = [
  {
    id: '4',
    name: 'Watchroom',
    text: 'The other three in one. It starts with what is wrong, then says who has it and what comes next. One time strip runs through lists, details and the overview, and each kind of work has its own layout.',
    facts: ['Sidebar', 'Overview, list and record', 'Board, list and week', 'All of them'],
  },
  {
    id: '1',
    name: 'Watchline',
    text: 'Everything has a place in time. All services run beside each other as tracks, and one line moves through them. Drag it back to see what the team knew at that minute.',
    facts: ['Top bar', 'Tracks and a journal', 'Tasks as a week', 'Reviews and handovers'],
  },
  {
    id: '2',
    name: 'Caseload',
    text: 'The product decides what comes first. A queue holds what waits for you, and each case leads with its next step. When you take it, the next case follows.',
    facts: ['Sidebar', 'Queue and case', 'Tasks as a board', 'Responding all day'],
  },
  {
    id: '3',
    name: 'Groundplan',
    text: 'All assets stand on one plan. A lens arranges the same plan by health, speed, owner or kind, and every asset moves to its new room before your eyes.',
    facts: ['Rail', 'Plan and inspector', 'Tasks by place', 'Large screens and inventory'],
  },
];
const LABELS = ['Navigation', 'Main view', 'Work', 'Strongest for'];

const WIDTH = 1440;
/** The prototype itself, made smaller. It cannot be used here, so it is one link. */
function Preview({ id, name }: { id: string; name: string }) {
  const box = useRef<HTMLAnchorElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setScale(element.clientWidth / WIDTH));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <Link
      ref={box}
      to={`/dev/concepts/${id}/overview`}
      aria-label={`Open ${name}`}
      className="relative block aspect-[16/10] self-start overflow-hidden rounded-lg border"
    >
      {scale > 0 && (
        <iframe
          title={`Preview of ${name}`}
          src={`/dev/concepts/${id}/overview?preview=clean`}
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          style={{ width: WIDTH, height: WIDTH / 1.6, scale }}
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        />
      )}
    </Link>
  );
}

/** Where the concepts are compared and opened. */
export function ConceptsPage() {
  usePageTitle('Design concepts');
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <NodewatchLogo width={140} />
        <ThemeSwitch />
      </header>
      <h1 className="type-h1 mt-10 text-balance">Four ways to run the same infrastructure</h1>
      <p className="type-body mt-2 max-w-[64ch] text-pretty text-muted-foreground">
        Interactive prototypes with invented data. Watchroom has its own data, with workspaces from
        empty to 1,000 assets. The first three share theirs, and changes stay when you switch
        between them. A reload starts again. Nothing is sent or saved.
      </p>
      <ul className="mt-10">
        {ROWS.map(({ id, name, text, facts }) => (
          <li
            key={id}
            className="grid gap-x-12 gap-y-6 border-t py-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]"
          >
            <Preview id={id} name={name} />
            <div>
              <h2 className="type-h2">{name}</h2>
              <p className="type-body mt-2 max-w-[52ch] text-pretty text-muted-foreground">
                {text}
              </p>
              <Link
                to={`/dev/concepts/${id}/overview`}
                className={buttonVariants({ className: 'mt-5' })}
              >
                Open {name}
              </Link>
              <dl className="type-small mt-6 grid grid-cols-2 gap-x-6 gap-y-3">
                {facts.map((fact, index) => (
                  <div key={fact}>
                    <dt className="text-muted-foreground">{LABELS[index]}</dt>
                    <dd className="font-medium">{fact}</dd>
                  </div>
                ))}
              </dl>
              <nav aria-label={`Screens of ${name}`} className="mt-4">
                <ul className="type-small -ml-2 flex flex-wrap gap-x-1">
                  {SCREENS.filter(([screen]) => id !== '4' || screen !== 'new-workspace').map(
                    ([screen, label]) => (
                      <li key={screen}>
                        <Link
                          to={`/dev/concepts/${id}/${screen}`}
                          className="inline-flex h-8 items-center rounded-md px-2 text-brand underline-offset-4 hover:underline pointer-coarse:h-11"
                        >
                          {label}
                        </Link>
                      </li>
                    ),
                  )}
                  <li>
                    <Link
                      to={`/dev/concepts/${id}/overview?data=new`}
                      className="inline-flex h-8 items-center rounded-md px-2 text-brand underline-offset-4 hover:underline pointer-coarse:h-11"
                    >
                      As a new user
                    </Link>
                  </li>
                </ul>
              </nav>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
