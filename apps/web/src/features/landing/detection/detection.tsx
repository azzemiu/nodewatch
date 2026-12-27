import { X } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Swap } from '../demo/swap';
import { Section } from '../section';
import { DETECTION_ID } from '../sections';
import { explain, judge } from './rules';

const COUNT = 12;
const row = (...failed: number[]) =>
  Array.from({ length: COUNT }, (_, index) => failed.includes(index + 1));

const EXAMPLES = [
  { label: 'One hiccup', checks: row(5) },
  { label: 'Unstable', checks: row(2, 3, 6, 7, 10) },
  { label: 'Outage', checks: row(4, 5, 6, 7, 8) },
];

/** Milliseconds between two checks, when a change runs along the line. */
const STEP = 45;

/** The visitor decides which checks fail, and the rules of Nodewatch decide what follows. */
export function Detection() {
  const [{ checks, changed }, setState] = useState({ checks: row(5), changed: 0 });
  const verdicts = judge(checks);
  const { title, text } = explain(checks);
  /** Everything after the first change can follow from it, so the line changes from there on. */
  const change = (next: readonly boolean[]) =>
    setState({
      checks: [...next],
      changed: Math.max(
        next.findIndex((failed, index) => failed !== checks[index]),
        0,
      ),
    });
  const toggle = (index: number) =>
    change(checks.map((failed, other) => (other === index ? !failed : failed)));

  return (
    <Section
      id={DETECTION_ID}
      title="One failed check proves nothing."
      text="Three in a row do, and two successes in a row confirm that the service is back. Press the checks to make them fail, and watch where the line breaks."
    >
      <div className="mt-12 lg:mt-16">
        <div
          role="group"
          aria-label="Twelve checks in a row"
          className="grid grid-cols-6 gap-y-10 sm:grid-cols-12"
        >
          {checks.map((failed, index) => {
            const { isDown, hasIncident } = verdicts[index]!;
            const wasDown = verdicts[index - 1]?.isDown ?? false;
            const hadIncident = verdicts[index - 1]?.hasIncident ?? false;
            return (
              <div
                key={index}
                data-down={isDown}
                data-incident={hasIncident}
                style={{ '--delay': `${Math.max(index - changed, 0) * STEP}ms` } as CSSProperties}
              >
                <button
                  type="button"
                  aria-pressed={failed}
                  aria-label={`Check ${index + 1} fails`}
                  onClick={() => toggle(index)}
                  className="landing-toggle flex h-24 w-full items-end justify-center pb-3 sm:h-32 lg:h-40"
                >
                  <span className="relative flex h-full w-full items-end justify-center">
                    <span
                      className="landing-toggle-bar w-2 rounded-full bg-brand lg:w-2.5"
                      // Small differences, as in real response times.
                      style={{ height: `${62 + ((index * 37) % 5) * 7}%` }}
                    />
                    <span className="landing-toggle-cross absolute bottom-0 flex size-7 items-center justify-center rounded-md bg-status-critical text-background lg:size-8">
                      <X aria-hidden="true" strokeWidth={3.5} className="size-4 lg:size-5" />
                    </span>
                  </span>
                </button>
                {/* The service, hollow while it is down. */}
                <div
                  aria-hidden="true"
                  className={cn(
                    'landing-rail',
                    index % 6 === 0 && 'max-sm:rounded-l-full',
                    index % 6 === 5 && 'max-sm:rounded-r-full',
                    index === 0 && 'rounded-l-full',
                    index === COUNT - 1 && 'rounded-r-full',
                  )}
                >
                  {/* It changes in the middle, where the check is. */}
                  <span data-hollow={wasDown} className="landing-rail-core right-1/2 left-0" />
                  <span
                    data-hollow={isDown}
                    className="landing-rail-core landing-rail-second right-0 left-1/2"
                  />
                </div>
                {/* The incident, which begins with the outage and does not end with it. */}
                <div aria-hidden="true" className="relative h-12">
                  <span
                    data-on={hasIncident}
                    className={cn(
                      'landing-branch',
                      hasIncident && !hadIncident && 'landing-branch-start',
                    )}
                  />
                  {isDown && !wasDown && !hadIncident && (
                    <span
                      className={cn(
                        'type-label landing-appear absolute top-[3.375rem] left-1/2 whitespace-nowrap',
                        index % 6 === 5 && 'max-sm:right-0 max-sm:left-auto',
                        index === COUNT - 1 && 'right-0 left-auto',
                      )}
                    >
                      Incident
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div role="status" className="min-h-[5.5rem] max-w-xl">
            <Swap id={title} from={[0, 6]}>
              <span className="block text-xl leading-7 font-semibold">{title}</span>
              <span className="mt-1 block leading-6 text-pretty text-muted-foreground">{text}</span>
            </Swap>
          </div>
          <div role="group" aria-label="Examples" className="flex flex-wrap gap-2">
            {EXAMPLES.map(({ label, checks: example }) => (
              <Button
                key={label}
                size="lg"
                variant="secondary"
                className="landing-choice h-11"
                aria-pressed={example.every((failed, index) => failed === checks[index])}
                onClick={() => change(example)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <p className="mt-8 max-w-3xl leading-7 text-pretty text-muted-foreground">
          By default, a check is one HTTP request a minute. It waits five seconds and expects status
          200. Two minutes without any result make the service <em>Unknown</em>, never healthy.
        </p>
      </div>
    </Section>
  );
}
