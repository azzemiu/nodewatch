import type { ReactNode } from 'react';

interface MessageScreenProps {
  title: string;
  children: ReactNode;
  /** Links or buttons that lead out of the situation. */
  actions: ReactNode;
}

/** Text in place of a page, for errors and missing pages. */
export function MessageScreen({ title, children, actions }: MessageScreenProps) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-start gap-4 px-4 py-16 sm:py-24">
      <h1 className="text-2xl">{title}</h1>
      <div className="text-muted-foreground">{children}</div>
      <div className="mt-2 flex flex-wrap gap-3">{actions}</div>
    </div>
  );
}
