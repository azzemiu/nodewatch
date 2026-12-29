import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A button whose label wraps instead of leaving a narrow page, for example with large text. */
export const RoomyButton = ({ className, ...props }: ComponentProps<typeof Button>) => (
  <Button
    className={cn('h-auto min-h-9 max-w-full whitespace-normal pointer-coarse:min-h-11', className)}
    {...props}
  />
);
