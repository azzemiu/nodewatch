import { Play, RotateCcw } from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { arrivalOf } from '../demo/pace';
import { Initials } from '../demo/parts';
import { NARRATION, SAM, type Stage } from '../demo/scenario';
import type { Phase, Simulation } from '../demo/simulation';
import { Swap } from '../demo/swap';

/**
 * One button leads through the whole outage, so it keeps its place and the focus. `said` is for
 * screen readers and tells what the automatic steps have changed.
 */
const PHASES: Record<Phase, { action: string; title?: string; note?: string; said: string }> = {
  ready: {
    action: 'Start the outage',
    title: 'The portal works. Let it fail.',
    note: 'Nodewatch detects the outage, and you respond to it as Sam.',
    said: '',
  },
  detecting: { action: 'Detecting', said: 'Checks of Customer portal fail.' },
  'awaiting-acknowledgement': {
    action: 'Acknowledge',
    title: 'The portal is down, and it’s yours',
    note: 'Acknowledge the incident, so the team knows.',
    said: 'After three failed checks, Customer portal is down. Nodewatch opened an incident and created a task for Sam. You can acknowledge the incident now.',
  },
  recovering: {
    action: 'Recovering',
    said: 'Incident acknowledged. Its task is in progress. Sam works on the service.',
  },
  'awaiting-resolution': {
    action: 'Resolve',
    title: 'It works again. Is it over?',
    note: 'Two checks confirmed the recovery. Closing the incident is your call.',
    said: 'Two successful checks confirm that Customer portal is healthy again. The incident is still open. You can resolve it now.',
  },
  resolved: {
    action: 'Run it again',
    title: 'Resolved, and the task is done',
    note: 'The incident keeps your note: “Restarted the web service after a failed update.”',
    said: 'Incident resolved. Its task is done. The simulation is complete.',
  },
};

/**
 * What the console says during the automatic steps, and how long it waits. A sentence never
 * comes before the check that it is about. The last step of each part keeps the sentence of the
 * one before, because the next decision follows at once.
 */
function captionOf(stage: Stage): { id: Stage; text: string; delay: number } {
  switch (stage) {
    case 'incident':
    case 'task':
      return {
        id: 'incident',
        text: 'Nodewatch opens an incident and gives its task to Sam.',
        delay: 200,
      };
    // The answer to a press.
    case 'acknowledged':
      return { id: stage, text: NARRATION[stage], delay: 0 };
    // It is about all checks on the way.
    case 'working':
      return { id: stage, text: NARRATION[stage], delay: 200 };
    case 'recovered':
      return { id: 'first-success', text: NARRATION['first-success'], delay: 0 };
    case 'successful-check':
      return { id: stage, text: NARRATION[stage], delay: 0 };
    default:
      return { id: stage, text: NARRATION[stage], delay: arrivalOf(stage) };
  }
}

interface ConsoleProps {
  simulation: Simulation & {
    start: () => void;
    acknowledge: () => void;
    resolve: () => void;
    reset: () => void;
  };
  className?: string;
}

export function Console({ simulation, className }: ConsoleProps) {
  const { phase, stage, start, acknowledge, resolve, reset } = simulation;
  const { action, title, note, said } = PHASES[phase];
  const isBusy = phase === 'detecting' || phase === 'recovering';
  const caption = captionOf(stage);
  const act = {
    ready: start,
    detecting: undefined,
    'awaiting-acknowledgement': acknowledge,
    recovering: undefined,
    'awaiting-resolution': resolve,
    resolved: start,
  }[phase];

  // One press is one step. A double click or a held key must not also confirm the next one.
  const onClick = (event: MouseEvent) => {
    if (event.detail <= 1) act?.();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat && event.key !== 'Tab') event.preventDefault();
  };

  return (
    <div
      className={cn(
        'landing-console rounded-xl bg-background p-4 text-foreground shadow-lg lg:p-5',
        className,
      )}
    >
      {/* Who the visitor is, at any time. The same initials are on the line of the task. */}
      <p className="flex items-center gap-2.5 text-[0.9375rem] leading-5 text-muted-foreground max-[22.4rem]:text-sm">
        <span aria-hidden="true" className="max-[22.4rem]:hidden">
          <Initials person={SAM} />
        </span>
        <span>
          You play <span className="font-medium text-foreground">Sam</span>, who owns this service.
        </span>
      </p>
      <div className="landing-told mt-3 h-[4.5rem] sm:max-md:h-24 lg:h-[4.75rem]">
        <Swap id={title ? phase : caption.id} from={[0, 6]} delay={title ? 0 : caption.delay}>
          {title ? (
            <>
              <span className="block text-lg leading-6 font-semibold sm:max-md:text-base sm:max-md:leading-6">
                {title}
              </span>
              <span
                data-detail
                className="mt-1 block text-[0.9375rem] leading-[1.375rem] text-pretty text-muted-foreground"
              >
                {note}
              </span>
            </>
          ) : (
            <span className="block text-lg leading-6 font-medium text-pretty sm:max-md:text-base sm:max-md:leading-6">
              {caption.text}
            </span>
          )}
        </Swap>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 lg:mt-4">
        <Button
          size="lg"
          className="h-auto min-h-11 max-w-full flex-1 text-[0.9375rem] max-[22.4rem]:px-3 max-[19rem]:basis-full max-[19rem]:whitespace-normal"
          aria-disabled={isBusy}
          onClick={onClick}
          onKeyDown={onKeyDown}
        >
          <Swap id={action} from={[0, 6]} contentClassName="flex items-center gap-2">
            {phase === 'ready' && <Play aria-hidden="true" />}
            {phase === 'resolved' && <RotateCcw aria-hidden="true" />}
            {action}
            {isBusy && '…'}
          </Swap>
        </Button>
        <Button
          size="lg"
          variant="secondary"
          className="h-auto min-h-11 max-[22.4rem]:px-3"
          aria-disabled={phase === 'ready'}
          onClick={reset}
        >
          Reset
        </Button>
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
