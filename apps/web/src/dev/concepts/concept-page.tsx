import './concepts.css';
import { lazy, Suspense, useLayoutEffect } from 'react';
import { StepForward, X } from 'lucide-react';
import { Link } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { Spinner } from '@/components/ui/spinner';
import { usePageTitle } from '@/lib/use-page-title';
import { StoreProvider } from './shared/store';
import { CONCEPTS, useAddress, useApp } from './shared/use-app';

const VIEWS = {
  '1': lazy(async () => ({ default: (await import('./watchline')).Watchline })),
  '2': lazy(async () => ({ default: (await import('./caseload')).Caseload })),
  '3': lazy(async () => ({ default: (await import('./groundplan')).Groundplan })),
};

/** Has its own data, because it shows much more than the first three. */
const Unified = lazy(async () => ({ default: (await import('./unified/unified-page')).Unified }));

/** One concept in the whole window. The state stays when another concept is chosen. */
export function ConceptPage() {
  const { concept, scenario, isClean } = useAddress();
  const found = CONCEPTS.find(({ id }) => id === concept);
  const View = VIEWS[concept as keyof typeof VIEWS] ?? VIEWS['1'];
  usePageTitle(`${found?.name ?? 'Concept'} (prototype)`);
  // Menus and dialogs are outside of the page, so the root carries the style of the concept.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset['concept'] = concept;
    if (!isClean) root.dataset['conceptBar'] = '';
    return () => {
      delete root.dataset['concept'];
      delete root.dataset['conceptBar'];
    };
  }, [concept, isClean]);
  const fallback = (
    <div className="flex h-(--app-height) items-center justify-center">
      <Spinner />
    </div>
  );
  if (concept === '4') {
    return (
      <>
        <Suspense fallback={fallback}>
          <Unified />
        </Suspense>
        <Toaster position="bottom-right" />
      </>
    );
  }
  return (
    <StoreProvider key={scenario} scenario={scenario}>
      {!isClean && <PreviewBar />}
      <Suspense fallback={fallback}>
        <View />
      </Suspense>
      <Toaster position="bottom-right" />
    </StoreProvider>
  );
}

/** Not a part of the design. It looks different from all concepts on purpose. */
function PreviewBar() {
  const { concept, screen, item, scenario, go, dispatch, hasWorkspace } = useApp();
  const button =
    'inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 pointer-coarse:min-w-8 transition-colors hover:bg-background/15 aria-pressed:bg-background aria-pressed:text-foreground pointer-coarse:h-9';
  return (
    <div
      role="region"
      aria-label="Preview controls"
      className="preview-bar flex h-10 items-center gap-1 overflow-x-auto bg-foreground px-2 text-xs text-background"
    >
      <Link to="/dev/concepts" className={button}>
        Concepts
      </Link>
      <span className="flex" role="group" aria-label="Concept">
        {CONCEPTS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={concept === id}
            aria-label={name}
            onClick={() => go({ concept: id, screen, item, replace: true })}
            className={button}
          >
            {id}
            <span className="max-md:hidden">{name}</span>
          </button>
        ))}
      </span>
      <span className="ml-auto hidden px-2 opacity-80 lg:inline">
        Prototype with sample data. Nothing is saved.
      </span>
      <button
        type="button"
        aria-pressed={scenario === 'new'}
        onClick={() => go({ scenario: scenario === 'new' ? 'team' : 'new', replace: true })}
        className={`${button} max-lg:ml-auto`}
      >
        New user
      </button>
      {hasWorkspace && (
        <button
          type="button"
          onClick={() => dispatch({ type: 'next-check' })}
          title="Adds the results of one minute"
          className={button}
        >
          <StepForward aria-hidden="true" className="size-3.5" />
          <span>
            Next<span className="max-sm:sr-only"> check</span>
          </span>
        </button>
      )}
      <button
        type="button"
        aria-label="Hide the preview controls"
        title="Hide. The account menu brings them back"
        onClick={() => go({ screen, item, clean: true, replace: true })}
        className={button}
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  );
}
