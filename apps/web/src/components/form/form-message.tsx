import './form.css';
import { CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

interface FormMessageProps {
  id?: string | undefined;
  /** Without a text, the message fades out. */
  text: string | undefined;
  isError?: boolean;
  /** `alert` for the result of an action, `status` for a hint. */
  role?: 'alert' | 'status' | undefined;
}

/** Give its parent a minimum height, so that nothing moves when the message appears. */
export function FormMessage({ id, text, isError = false, role }: FormMessageProps) {
  // The old text stays until it has faded out.
  const [last, setLast] = useState(text);
  if (text !== undefined && text !== last) setLast(text);
  return (
    <div id={id} role={role} className="[grid-area:1/1]">
      <div className="form-message" data-open={text !== undefined}>
        <div>
          {last !== undefined && (
            <p
              className={cn(
                'type-small flex items-start gap-1.5 pt-1.5 wrap-anywhere',
                isError ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {isError && <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
              <span className="min-w-0">{last}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
