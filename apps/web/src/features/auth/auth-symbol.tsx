import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SymbolProps {
  /** The mark at the corner. The page says the same in words. */
  mark?: 'done' | 'problem' | undefined;
}

/** A letter that gets a mark when the fate of the link is known. */
export function MailSymbol({ mark }: SymbolProps) {
  return (
    <Symbol mark={mark}>
      <rect x="6" y="8" width="48" height="36" rx="5" className="fill-card" />
      <path d="m7.5 11 19.2 15.4a5.3 5.3 0 0 0 6.6 0L52.5 11" />
    </Symbol>
  );
}

/** For a password that was changed. */
export function LockSymbol({ mark }: SymbolProps) {
  return (
    <Symbol mark={mark}>
      <path d="M22 22v-7a10 10 0 0 1 20 0v7" />
      <rect x="14" y="22" width="36" height="26" rx="5" className="fill-card" />
      <path d="M32 32v6" />
    </Symbol>
  );
}

function Symbol({ mark, children }: SymbolProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 64 56"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(
        'mx-auto mt-8 h-14 w-16 stroke-muted-foreground',
        // With a mark, the symbol was already there, and only the mark appears.
        mark === undefined && 'auth-enter',
      )}
    >
      {children}
      {mark && (
        <g className="auth-mark stroke-background">
          <circle
            cx="52"
            cy="42"
            r="10"
            strokeWidth={3}
            className={mark === 'problem' ? 'fill-muted-foreground' : 'fill-status-operational'}
          />
          {mark === 'problem' ? (
            <path d="M52 37.4v5.4M52 46.6v.1" />
          ) : (
            <path d="m47.8 42.3 2.9 2.9 5.4-6" pathLength={1} className="auth-mark-check" />
          )}
        </g>
      )}
    </svg>
  );
}
