import { useEffect } from 'react';
import { useSidebarSize } from '@/features/theme/sidebar';

/** The size of the sidebar, and the keys that change it. */
export function useSidebar() {
  const { isPhone, isCompact, setCompact } = useSidebarSize();
  const toggle = () => setCompact(!isCompact);

  useEffect(() => {
    if (isPhone) return;
    // With a modifier, because single letters would get in the way of speech input.
    const onKeyDown = (event: KeyboardEvent) => {
      const { ctrlKey, metaKey, altKey, shiftKey, key, repeat, defaultPrevented } = event;
      if (!(ctrlKey || metaKey) || altKey || shiftKey || key.toLowerCase() !== 'b') return;
      if (defaultPrevented) return;
      event.preventDefault();
      if (!repeat) toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return { isPhone, isCompact, toggle };
}
