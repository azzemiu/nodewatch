import { FAILURES_TO_CONFIRM, SUCCESSES_TO_RECOVER } from '../demo/scenario';

export interface Verdict {
  /** What Nodewatch thinks of the service after this check. */
  isDown: boolean;
  /** From the first confirmed outage on, because only a person can resolve an incident. */
  hasIncident: boolean;
}

/** Applies the rules for an outage and a recovery to a row of checks. */
export function judge(hasFailed: readonly boolean[]): Verdict[] {
  let isDown = false;
  let hasIncident = false;
  let inARow = 0;
  return hasFailed.map((failed, index) => {
    inARow = failed === hasFailed[index - 1] ? inARow + 1 : 1;
    if (failed && inARow >= FAILURES_TO_CONFIRM) isDown = true;
    if (!failed && inARow >= SUCCESSES_TO_RECOVER) isDown = false;
    hasIncident ||= isDown;
    return { isDown, hasIncident };
  });
}

/** The result in words. */
export function explain(hasFailed: readonly boolean[]): { title: string; text: string } {
  const verdicts = judge(hasFailed);
  const failures = hasFailed.filter(Boolean).length;
  const down = verdicts.findIndex((verdict) => verdict.isDown);
  if (failures === 0) {
    return { title: 'Healthy', text: 'Every check succeeded. Select one to let it fail.' };
  }
  if (down === -1) {
    return {
      title: 'Healthy, no incident',
      text: `${failures === 1 ? 'One check' : `${failures} checks`} failed, but never three in a row. No incident is opened.`,
    };
  }
  if (verdicts.at(-1)?.isDown) {
    return {
      title: 'Down, incident open',
      text: `Check ${down + 1} was the third failure in a row. Nodewatch opened an incident.`,
    };
  }
  return {
    title: 'Healthy again, incident still open',
    text: 'Two successes in a row confirmed the recovery. The incident waits until a person resolves it.',
  };
}
