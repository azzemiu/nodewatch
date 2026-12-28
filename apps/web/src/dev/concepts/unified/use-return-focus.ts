import { useCallback, useRef } from 'react';

/**
 * Gives the focus back when a dialog closes that no button of its own opens. Without this, it goes
 * to the page, and a person with a keyboard starts at the top again.
 */
export function useReturnFocus() {
  const origin = useRef<HTMLElement | null>(null);
  /** Call this before the dialog takes the focus. */
  const remember = useCallback(() => {
    const element = document.activeElement as HTMLElement | null;
    // An item of a menu disappears with it, and the button of the menu stays.
    const trigger = element?.closest('[role=menu]')?.getAttribute('aria-labelledby');
    origin.current = trigger ? document.getElementById(trigger) : element;
  }, []);
  const restore = useCallback(() => {
    const element = origin.current;
    if (element?.isConnected && element !== document.body) element.focus();
    else document.querySelector<HTMLElement>('main')?.focus();
  }, []);
  return { remember, restore };
}
