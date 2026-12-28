import { cn } from '@/lib/utils';
import { PASSWORD_MIN_LENGTH } from './account-rules';

const TICKS = Array.from({ length: PASSWORD_MIN_LENGTH }, (_, index) => index);

/**
 * The only rule for passwords, with one tick for each character that it needs. It measures the
 * length and does not judge the password.
 */
export function PasswordRequirement({ length }: { length: number }) {
  const isMet = length >= PASSWORD_MIN_LENGTH;
  return (
    <div className="type-small flex items-center gap-1.5 pt-1.5 text-muted-foreground">
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 shrink-0">
        <circle
          cx="8"
          cy="8"
          r="6.25"
          strokeWidth={1.5}
          className={cn(
            'transition-[stroke] duration-base',
            isMet ? 'stroke-status-operational' : 'stroke-input',
          )}
        />
        <path
          d="m5.25 8.25 2 2 3.5-4"
          pathLength={1}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="form-draw stroke-status-operational-foreground"
          style={{ strokeDashoffset: isMet ? 0 : 1 }}
        />
      </svg>
      <span className={cn('transition-colors duration-base', isMet && 'text-foreground')}>
        {PASSWORD_MIN_LENGTH} or more characters
      </span>
      <span aria-hidden="true" className="ml-auto flex gap-[3px]">
        {TICKS.map((tick) => (
          <span
            key={tick}
            data-filled={tick < length}
            className={cn(
              'h-2.5 w-[3px] rounded-full transition-[background-color,scale] duration-base ease-out',
              tick < length ? 'bg-foreground' : 'scale-y-60 bg-input',
              isMet && 'bg-status-operational',
            )}
          />
        ))}
      </span>
      {/* Not each character, because this would talk over the keyboard. */}
      <span role="status" className="sr-only">
        {isMet ? 'The password is long enough.' : ''}
      </span>
    </div>
  );
}
