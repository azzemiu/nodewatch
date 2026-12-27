import type { LucideIcon } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { AuthHeading } from './auth-heading';

/**
 * The start of a page that takes the place of a form. The button that had the focus is gone, so
 * the focus moves here, which also makes screen readers read the title and the content.
 */
export function AuthResult({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  /** What belongs to the message. Actions come after this component. */
  children?: ReactNode;
}) {
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => region.current?.focus({ preventScroll: true }), []);
  return (
    <div
      ref={region}
      role="group"
      aria-label={title}
      aria-describedby="auth-result"
      tabIndex={-1}
      className="outline-none"
    >
      <AuthHeading title={title} description={description} descriptionId="auth-result" />
      {children}
    </div>
  );
}

/** Short texts below each other, each with its icon. */
export function AuthNotes({
  notes,
}: {
  notes: readonly { Icon: LucideIcon; key: string; text: ReactNode }[];
}) {
  return (
    <ul className="auth-enter mt-8 divide-y border-y">
      {notes.map(({ Icon, key, text }) => (
        <li key={key} className="flex gap-3.5 py-4">
          <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <p className="min-w-0 wrap-anywhere">{text}</p>
        </li>
      ))}
    </ul>
  );
}
