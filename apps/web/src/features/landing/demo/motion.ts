import type { CSSProperties } from 'react';

/** The curve of `index.css`, because the Web Animations API cannot read tokens. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Marks copies of content that is leaving. They exist for the eye only. */
export const GHOST = 'landing-ghost';

/** Milliseconds for styles in `landing.css`, which ignore it with reduced motion. */
export const later = (delay: number) => ({ '--delay': `${delay}ms` }) as CSSProperties;
