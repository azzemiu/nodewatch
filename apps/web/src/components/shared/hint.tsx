import { type ComponentProps, type ReactNode, useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * The name of a control that shows only its icon. The control still needs a name of its own.
 *
 * It must stand directly around the element, inside of other triggers, and it passes on what
 * they add. Around a component with a handler of its own, the handler of the hint would arrive
 * as a property and could replace the one that does the work.
 */
export function Hint({
  text,
  isOn = true,
  children,
  ...props
}: { text: ReactNode; isOn?: boolean } & ComponentProps<typeof TooltipTrigger>) {
  const [isOpen, setOpen] = useState(false);
  // A closed hint does not report that the pointer has left. Without this, all controls that were
  // touched before would show their hints together once they are switched on.
  if (isOpen && !isOn) setOpen(false);
  return (
    <Tooltip open={isOpen} onOpenChange={(next) => setOpen(isOn && next)}>
      <TooltipTrigger
        asChild
        // After a click, the focus returns from a menu. Only the keyboard needs the name then.
        onFocus={(event) => {
          if (!event.currentTarget.matches(':focus-visible')) event.preventDefault();
        }}
        {...props}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right" className="type-small px-2.5 py-1.5">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
