import './form.css';
import type { ComponentProps, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { FormMessage } from './form-message';

export interface FormFieldProps extends Omit<ComponentProps<typeof Input>, 'id' | 'name'> {
  /** Also the ID, so that password managers recognize the field again. */
  name: string;
  label: string;
  error?: string | undefined;
  /** The result of the whole form, below its last field. An error of the field goes first. */
  formError?: string | undefined;
  /** Shown while there is no error. */
  hint?: string | undefined;
  /** Below the field while there is neither an error nor a hint. Belongs to the description. */
  requirement?: ReactNode;
  /** At the end of the row of the label, but after the field for the keyboard. */
  aside?: ReactNode;
  /** Inside the field, at its end. Give the input space for it. */
  control?: ReactNode;
  /** The last field has place for two lines, because errors of the form are longer. */
  isLast?: boolean;
}

/** A labeled text field with a place for its messages. */
export function FormField({
  name,
  label,
  error,
  formError,
  hint,
  requirement,
  aside,
  control,
  isLast = false,
  className,
  ...props
}: FormFieldProps) {
  const shownFormError = error === undefined ? formError : undefined;
  const isQuiet = error === undefined && shownFormError === undefined;
  const description =
    [
      requirement !== undefined && `${name}-requirement`,
      error !== undefined ? `${name}-error` : shownFormError && `${name}-form-error`,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className="relative">
      <Label htmlFor={name} className="h-5">
        {label}
      </Label>
      <div className="relative mt-2 pointer-coarse:mt-3">
        <Input
          id={name}
          name={name}
          aria-invalid={error !== undefined}
          aria-describedby={description}
          className={cn(
            // Scrolls the messages and the button into view too, above the keyboard of a phone.
            'form-input h-11 scroll-mb-28 bg-card px-3.5 hover:border-foreground/50 focus-visible:border-ring aria-invalid:hover:border-destructive md:text-base',
            className,
          )}
          {...props}
        />
        {control}
      </div>
      <div className={cn('grid', isLast ? 'min-h-14' : 'min-h-10')}>
        {requirement !== undefined && (
          <div id={`${name}-requirement`} className="[grid-area:1/1]">
            <div className="form-message" data-open={isQuiet && hint === undefined}>
              <div>{requirement}</div>
            </div>
          </div>
        )}
        <FormMessage id={`${name}-error`} isError text={error} />
        {isLast && (
          <FormMessage id={`${name}-form-error`} role="alert" isError text={shownFormError} />
        )}
        <FormMessage role="status" text={isQuiet ? hint : undefined} />
      </div>
      {aside && <div className="absolute top-0 right-0 flex h-5 items-center">{aside}</div>}
    </div>
  );
}
