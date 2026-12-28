import { useEffect, useState } from 'react';
import { useMedia } from '@/lib/use-media';

const KEY = 'nodewatch-sidebar';
type Size = 'narrow' | 'wide';

function read(): Partial<Record<Size, boolean>> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([size, isCompact]) =>
          (size === 'narrow' || size === 'wide') && typeof isCompact === 'boolean',
      ),
    );
  } catch {
    return {};
  }
}

/**
 * Small windows start with the compact sidebar. A choice counts more, for windows of its size,
 * and stays for the next visit.
 */
export function useSidebar() {
  const isPhone = useMedia('(max-width: 47.99rem)');
  const isNarrow = useMedia('(max-width: 79.99rem)');
  const [choices, setChoices] = useState(read);
  const size: Size = isNarrow ? 'narrow' : 'wide';
  const isCompact = choices[size] ?? isNarrow;

  const toggle = () => {
    const next = { ...choices, [size]: !isCompact };
    setChoices(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Without storage, the choice lasts until the page is closed.
    }
  };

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
