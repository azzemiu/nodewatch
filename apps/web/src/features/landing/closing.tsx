import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useIsVisible } from './demo/use-is-visible';
import { Trace } from './outage/trace';
import { OUTAGE_ID, RUN_OUTAGE } from './sections';

/** The whole outage again, now in one stroke. */
export function Closing() {
  const drawing = useRef<HTMLDivElement>(null);
  const isVisible = useIsVisible(drawing, 0.4);
  const [wasSeen, setWasSeen] = useState(false);
  if (isVisible && !wasSeen) setWasSeen(true);

  return (
    <section
      aria-labelledby="closing-title"
      className="landing-field overflow-hidden bg-field text-field-foreground"
    >
      <div className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 md:pt-28 lg:px-8">
        <h2 id="closing-title" className="landing-headline landing-headline-t max-w-[15ch]">
          Try an outage that hurts nobody.
        </h2>
        <p className="mt-5 max-w-[44ch] text-lg leading-7 text-pretty">
          Or create your account now. Workspaces and monitoring are still in development.
        </p>
        <div className="mt-8 flex flex-col gap-3 min-[30rem]:flex-row">
          <Button
            asChild
            size="lg"
            className="h-12 bg-field-foreground px-7 text-base landing-on-white hover:bg-field-muted"
          >
            <Link to="/register">Get started</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-12 border-field-muted bg-transparent px-7 text-base hover:bg-field-foreground/12 hover:text-field-foreground"
          >
            <Link to={`/#${OUTAGE_ID}`} state={RUN_OUTAGE}>
              Run the outage
            </Link>
          </Button>
        </div>
      </div>
      {/* The observer needs an element that is not clipped. */}
      <div ref={drawing} aria-hidden="true" data-closing className="mt-10 lg:mt-4">
        <div data-seen={wasSeen} className="landing-reveal">
          <Trace stage="resolved" isBare />
        </div>
      </div>
    </section>
  );
}
