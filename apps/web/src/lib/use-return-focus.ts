import { useCallback, useRef } from 'react';

/**
 * Gives the focus back when a dialog closes that no button of its own opens, for example one that
 * a menu opens. Without this, a person with a keyboard starts at the top of the page again.
 */
export function useReturnFocus() {
  const origin = useRef<HTMLElement | null>(null);
  /** For `onOpenAutoFocus`, before the dialog takes the focus. */
  const remember = useCallback(() => {
    const element = document.activeElement as HTMLElement | null;
    // An item of a menu disappears with it, and the button of the menu stays.
    const trigger = element?.closest('[role=menu]')?.getAttribute('aria-labelledby');
    origin.current = trigger ? document.getElementById(trigger) : element;
  }, []);
  /** For `onCloseAutoFocus`. The page gets the focus when the button is gone. */
  const restore = useCallback((event: Event) => {
    event.preventDefault();
    const element = origin.current;
    const target =
      element?.isConnected && element !== document.body
        ? element
        : document.querySelector<HTMLElement>('main');
    target?.focus({ preventScroll: true });
  }, []);
  return { onOpenAutoFocus: remember, onCloseAutoFocus: restore };
}
