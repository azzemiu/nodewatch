import { useState } from 'react';
import { Swap } from '../demo/swap';
import { NARRATION, scenarioAt, type Stage, STAGES } from '../demo/scenario';
import { cn } from '@/lib/utils';
import { Section } from '../section';
import { OVERVIEW_ID } from '../sections';
import { DashboardPreview } from './dashboard-preview';

const LAST = STAGES.length - 1;
const share = (stage: Stage) => STAGES.indexOf(stage) / LAST;
const MILESTONES: readonly { stage: Stage; label: string }[] = [
  { stage: 'down', label: 'Down' },
  { stage: 'acknowledged', label: 'Acknowledged' },
  { stage: 'recovered', label: 'Recovered' },
  { stage: 'resolved', label: 'Resolved' },
];

/** The planned dashboard at any moment of the outage. The visitor moves the time. */
export function Overview() {
  const [index, setIndex] = useState(STAGES.indexOf('task'));
  const stage = STAGES[index] ?? 'task';
  const { clock } = scenarioAt(stage);

  return (
    <Section
      id={OVERVIEW_ID}
      className="bg-surface"
      title="The whole team sees the same picture."
      text="Health, incidents, tasks and activity on one page. This is the outage from above, now as the dashboard shows it. Drag the line to move through it."
    >
      <div className="mt-10 lg:mt-14">
        <div className="flex min-h-[4.5rem] items-start gap-4 sm:min-h-10 sm:items-baseline">
          <span className="font-mono text-lg font-medium tabular-nums">{clock}</span>
          <Swap id={stage} from={[0, 6]} className="flex-1">
            <span className="block text-lg leading-7 text-pretty">{NARRATION[stage]}</span>
          </Swap>
        </div>
        <div className="landing-track relative mt-2 h-11">
          <div
            aria-hidden="true"
            className="landing-rail absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full"
          >
            <span
              data-hollow
              className="landing-rail-core absolute inset-y-[3px] w-auto"
              style={{
                left: `calc(14px + (100% - 28px) * ${share('down')})`,
                right: `calc(14px + (100% - 28px) * ${1 - share('recovered')})`,
              }}
            />
          </div>
          <input
            type="range"
            aria-label="Moment of the outage"
            aria-valuetext={`${clock}. ${NARRATION[stage]}`}
            min={0}
            max={LAST}
            value={index}
            onChange={(event) => setIndex(event.target.valueAsNumber)}
            className="landing-range absolute inset-0 size-full"
          />
          <span
            aria-hidden="true"
            className="landing-handle"
            style={{ translate: `calc((100cqw - 28px) * ${share(stage)})` }}
          />
        </div>
        {/* At their places on the line where there is room for it, otherwise in a row. */}
        <div
          role="group"
          aria-label="Moments of the outage"
          className="relative flex min-h-11 flex-wrap justify-between gap-x-2 lg:block"
        >
          {MILESTONES.map(({ stage: milestone, label }, position) => (
            <button
              key={label}
              type="button"
              aria-pressed={milestone === stage}
              onClick={() => setIndex(STAGES.indexOf(milestone))}
              className={cn(
                'landing-moment type-small flex h-11 items-center rounded-md text-muted-foreground transition-colors hover:text-foreground aria-pressed:font-medium aria-pressed:text-foreground lg:absolute',
                // The last two are close together, so they end at their places.
                position < 2 ? 'lg:-translate-x-1/2' : 'lg:-translate-x-full',
              )}
              style={{
                left: `calc(14px + (100% - 28px) * ${share(milestone)} + ${position < 2 ? 0 : 14}px)`,
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="@container mt-3 overflow-hidden rounded-xl border bg-card shadow-lg"
          data-dashboard
        >
          <div aria-hidden="true" inert>
            <DashboardPreview stage={stage} />
          </div>
        </div>
        <p className="sr-only">
          A picture of the planned dashboard with sample data. It shows healthy services, open
          incidents, open tasks, response times and the latest activity at the chosen moment.
        </p>
        <p className="type-small mt-4 text-muted-foreground">
          Design of the planned dashboard with sample data.
        </p>
      </div>
    </Section>
  );
}
