import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

type LogoProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'viewBox' | 'width' | 'height'> & {
  /** The mark alone is for places with less than 120 pixels. */
  variant?: 'horizontal' | 'stacked' | 'mark';
  /**
   * `auto` follows the theme and suits nearly all places. `on-light` and `on-dark` are for
   * surfaces that keep their color in both themes. `mono` has the color of the text.
   */
  tone?: 'on-light' | 'on-dark' | 'mono' | 'auto';
  /** In pixels. The height follows from it. */
  width?: number;
  /** Hides the logo from screen readers, if a text next to it already says the name. */
  decorative?: boolean;
};
const sizes = { horizontal: [1120, 184], stacked: [800, 632], mark: [296, 184] } as const;
// The official colors, which are part of the brand and not of the design tokens.
const colors = {
  'on-light': ['#2563EB', '#09090B'],
  'on-dark': ['#3B82F6', '#FAFAFA'],
  mono: ['currentColor', 'currentColor'],
  auto: ['var(--logo-signal)', 'currentColor'],
} as const;

/**
 * The approved Signal logo. Do not change its shapes. The dot belongs to the logo and never
 * shows a status. See docs/branding.md.
 */
export function NodewatchLogo({
  variant = 'horizontal',
  tone = 'auto',
  width,
  decorative = false,
  className,
  ...props
}: LogoProps) {
  const [w, h] = sizes[variant];
  const [signal, ink] = colors[tone];
  const displayWidth = width ?? (variant === 'mark' ? 32 : 160);
  // The browser icon has the same shape, which stays clear at small sizes.
  const compact = variant === 'mark' && displayWidth < 40;
  const stacked = variant === 'stacked';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={compact ? '0 0 16 16' : `0 0 ${w} ${h}`}
      width={displayWidth}
      height={compact ? displayWidth : (displayWidth * h) / w}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : 'Nodewatch'}
      focusable="false"
      className={cn('shrink-0', className)}
      {...props}
    >
      {compact ? (
        <g fill={signal}>
          <path d="M0 7H2.35L4.35 11.45L6.55 7H8.4L10.6 11.45L12.65 7H14.85L11.8 14H9.45L7.45 9.8L5.45 14H3.1Z" />
          <circle cx="14.35" cy="4.35" r="1.55" />
        </g>
      ) : (
        <g fill={signal} transform={stacked ? 'translate(108 4) scale(2)' : 'translate(0 2)'}>
          <path d="M2 56H43L80 135L121 56H156L198 135L239 56H278L219 180H177L139 103L101 180H60Z" />
          <circle cx="268" cy="24" r="24" />
        </g>
      )}
      {variant !== 'mark' && (
        <g
          fill={ink}
          fillRule="evenodd"
          transform={stacked ? 'translate(7.5 525)' : 'translate(331 55)'}
        >
          <path transform="translate(0 0)" d="M0 100V0H22L69 60V0H92V100H70L23 40V100Z" />
          <path
            transform="translate(100 0)"
            d="M41 22C65 22 82 39 82 62S65 102 41 102S0 85 0 62S17 22 41 22ZM41 42C30 42 23 50 23 62S30 82 41 82S59 74 59 62S52 42 41 42Z"
          />
          <path
            transform="translate(188 0)"
            d="M61 100V91Q53 102 36 102C15 102 0 85 0 62S15 22 36 22Q52 22 60 33V-3H83V100ZM42 42C31 42 23 50 23 62S31 82 42 82S61 74 61 62S53 42 42 42Z"
          />
          <path
            transform="translate(279 0)"
            d="M80 68H23Q25 84 42 84Q54 84 58 76H80Q73 102 41 102C16 102 0 85 0 62S17 22 41 22C67 22 83 40 80 68ZM23.5 54H58Q56 40 41 40Q27 40 23.5 54Z"
          />
          <path
            transform="translate(361 0)"
            d="M0 24H24L36 68L50 24H69L83 68L95 24H119L95 100H73L59.5 59L46 100H24Z"
          />
          <path
            transform="translate(482 0)"
            d="M3 48C5 31 18 22 40 22C62 22 75 32 75 52V100H53V91Q45 102 27 102C10 102 0 93 0 79C0 61 14 55 34 54L52 53V51Q52 39 39 39Q27 39 26 48ZM52 67L37 68Q23 69 23 77Q23 85 35 85Q52 85 52 69Z"
          />
          <path
            transform="translate(562 0)"
            d="M12 24V5H35V24H54V43H35V71Q35 81 45 81H54V100Q48 101 39 101Q12 101 12 74V43H0V24Z"
          />
          <path
            transform="translate(621 0)"
            d="M79 54H56Q53 42 41 42C30 42 23 50 23 62S30 82 41 82Q53 82 56 70H79C76 89 61 102 41 102C17 102 0 85 0 62S17 22 41 22C61 22 76 35 79 54Z"
          />
          <path
            transform="translate(708 0)"
            d="M0 100V-3H23V34Q31 22 48 22C66 22 77 34 77 54V100H54V59Q54 43 40 43Q23 43 23 62V100Z"
          />
        </g>
      )}
    </svg>
  );
}
