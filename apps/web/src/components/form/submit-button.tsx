import './form.css';
import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

interface SubmitButtonProps {
  state: 'ready' | 'blocked' | 'pending' | 'done';
  /** What the button says when it is ready or blocked, while it works, and at the end. */
  labels: readonly [ready: string, pending: string, done: string];
  /** Shown while the button is blocked, such as "Try again" with the seconds that remain. */
  wait?: { label: string; seconds: number };
  variant?: ComponentProps<typeof Button>['variant'];
}

const describeSeconds = (seconds: number) =>
  seconds > 90 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`;

/** The main action. Its size stays the same, and it keeps the focus in every state. */
export function SubmitButton({
  state,
  labels: [ready, pending, done],
  wait,
  variant = 'default',
}: SubmitButtonProps) {
  const isBusy = state === 'pending' || state === 'done';
  const isWaiting = state === 'blocked' && wait !== undefined && wait.seconds > 0;
  return (
    <Button
      type="submit"
      variant={variant}
      size="lg"
      aria-busy={state === 'pending'}
      {...(state !== 'ready' && { 'aria-disabled': true })}
      className={cn(
        // Grows when the label needs two lines, for example with large text.
        'grid h-auto min-h-11 w-full grid-cols-[minmax(0,1fr)] justify-items-center px-3 py-2 text-base whitespace-normal not-aria-disabled:active:scale-[0.985]',
        isBusy && 'aria-disabled:opacity-100',
        isBusy && variant === 'default' && 'hover:bg-primary',
      )}
    >
      <span className="form-label" aria-hidden={isBusy || isWaiting}>
        {ready}
      </span>
      {isWaiting && (
        <>
          {/* Screen readers would read every second. They hear that the button is inactive. */}
          <span className="sr-only">{ready}</span>
          <span aria-hidden="true" className="tabular-nums [grid-area:1/1]">
            {wait.label} in {describeSeconds(wait.seconds)}
          </span>
        </>
      )}
      <span className="form-label" aria-hidden={state !== 'pending'}>
        {/* Only while it is needed, so that nothing turns unseen. */}
        {state === 'pending' && <Spinner />}
        {pending}
      </span>
      <span className="form-label" aria-hidden={state !== 'done'}>
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="stroke-current">
          <path
            d="m3 8.5 3.25 3.25L13 5"
            pathLength={1}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="form-draw"
            style={{ strokeDashoffset: state === 'done' ? 0 : 1 }}
          />
        </svg>
        {done}
      </span>
    </Button>
  );
}
