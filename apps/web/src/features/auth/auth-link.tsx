import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';

/** The last line of a page: the way for everybody who needs another one. */
export function AuthLink({
  question,
  to,
  children,
}: {
  question?: string | undefined;
  to: To;
  children: ReactNode;
}) {
  return (
    <p className="auth-enter mt-5 flex flex-wrap items-center justify-center gap-x-1.5 text-muted-foreground">
      {question}
      <Link
        to={to}
        className="flex h-7 items-center rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition-colors hover:decoration-foreground pointer-coarse:h-11"
      >
        {children}
      </Link>
    </p>
  );
}
