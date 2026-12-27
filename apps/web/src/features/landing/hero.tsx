import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useIsVisible } from './demo/use-is-visible';
import { useSimulation } from './demo/use-simulation';
import { Console } from './outage/console';
import { Trace } from './outage/trace';
import { OUTAGE_ID, RUN_OUTAGE } from './sections';

/** Long enough to read the headline first. */
const STARTS_AFTER = 2600;

const isRun = (state: unknown) =>
  typeof state === 'object' &&
  state !== null &&
  Object.keys(RUN_OUTAGE).every((key) => key in state);

/** The opening is the demonstration: an outage that the visitor ends. */
export function Hero() {
  const stage = useRef<HTMLDivElement>(null);
  // On phones, the drawing is higher than the free part of the screen.
  const simulation = useSimulation(useIsVisible(stage, 0.25), STARTS_AFTER);

  // Links such as "Run the outage" lead here and start it, also when it is already in sight.
  const location = useLocation();
  const { restart } = simulation;
  const isRequested = isRun(location.state);
  useEffect(() => {
    if (isRequested) restart();
  }, [location.key, isRequested, restart]);

  return (
    <section
      aria-label="Introduction"
      className="landing-field relative overflow-clip bg-field text-field-foreground"
    >
      <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-4 px-4 pt-8 sm:px-6 sm:pt-14 lg:grid-cols-[1fr_23rem] lg:items-end lg:px-8 lg:pt-16">
        <h1 className="landing-headline">
          Know it’s down. <span className="block">Know who’s on it.</span>
        </h1>
        <div className="max-w-xl lg:pb-2">
          <p className="text-[1.0625rem] leading-[1.6rem] text-pretty lg:text-lg lg:leading-7">
            Nodewatch checks your services every minute. After three failures in a row, it opens an
            incident and gives the work to the person who owns the service.
          </p>
          <p className="type-small mt-3 text-field-muted">
            In development. This outage runs on sample data.
          </p>
        </div>
      </div>
      <div
        id={OUTAGE_ID}
        ref={stage}
        role="region"
        aria-label="Sample outage"
        tabIndex={-1}
        data-phase={simulation.phase}
        data-stage={simulation.stage}
        className="landing-stage relative mt-6 scroll-mt-20 pb-4 outline-none lg:mt-12 lg:scroll-mt-28 lg:pb-14"
      >
        <p className="sr-only">
          A drawing of one outage. The line of the service is hollow while it is down. The incident
          and its task branch off after the third failed check and return when Sam resolves it.
        </p>
        <Trace stage={simulation.stage} />
        <div className="landing-dock">
          <Console simulation={simulation} />
        </div>
      </div>
    </section>
  );
}
