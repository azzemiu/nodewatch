import { describe, expect, test } from 'vitest';
import { STATUSES } from '@/components/shared/status';
import css from './tokens.css?raw';

function readTokens(selector: string): Record<string, string> {
  const block = css.split(`${selector} {`)[1]?.split('\n}')[0] ?? '';
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name = '', value = '']) => [name, value]),
  );
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const SURFACES = ['background', 'surface', 'card', 'popover'];

// Text, WCAG 1.4.3.
const TEXT: [string, string][] = [
  ...['foreground', 'muted-foreground', 'brand', 'destructive'].flatMap((text) =>
    SURFACES.map((surface): [string, string] => [text, surface]),
  ),
  ['foreground', 'muted'],
  ['muted-foreground', 'muted'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['primary-foreground', 'primary-hover'],
  ['destructive-foreground', 'destructive-hover'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive-fill'],
  ['destructive', 'status-critical-background'],
  ['background', 'foreground'],
  ['field-foreground', 'field'],
  ['field-muted', 'field'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-foreground', 'sidebar-accent'],
  ['muted-foreground', 'sidebar'],
  ['muted-foreground', 'accent'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ['sidebar-primary-foreground', 'sidebar-primary'],
  ...STATUSES.map((status): [string, string] => [
    `status-${status}-foreground`,
    `status-${status}-background`,
  ]),
];

// Edges of controls, focus outlines, icons and charts, WCAG 1.4.11.
const GRAPHICS: [string, string][] = [
  ...['input', 'ring', 'logo-signal', ...STATUSES.map((status) => `status-${status}`)].flatMap(
    (color) => SURFACES.map((surface): [string, string] => [color, surface]),
  ),
  ...STATUSES.map((status): [string, string] => [
    `status-${status}`,
    `status-${status}-background`,
  ]),
  ...[1, 2, 3, 4, 5].map((chart): [string, string] => [`chart-${chart}`, 'card']),
  ['sidebar-ring', 'sidebar'],
  ['brand', 'sidebar'],
  ['brand', 'sidebar-accent'],
];

const APP = ":root[data-frame='app']";
const THEMES = {
  light: readTokens(':root'),
  dark: readTokens('.dark'),
  // The application replaces some of the values.
  'light application': { ...readTokens(':root'), ...readTokens(APP) },
  'dark application': { ...readTokens('.dark'), ...readTokens(`${APP}.dark`) },
};

describe.each(Object.entries(THEMES))('%s', (_name, tokens) => {
  const measure = ([color, surface]: [string, string]) =>
    contrast(tokens[color] ?? '', tokens[surface] ?? '');

  test.each(TEXT)('text %s on %s', (...pair) => {
    expect(measure(pair)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(GRAPHICS)('graphic %s on %s', (...pair) => {
    expect(measure(pair)).toBeGreaterThanOrEqual(3);
  });
});

test('both themes define the same tokens', () => {
  const names = Object.keys(readTokens(':root'));
  expect(names).toContain('background');
  expect(Object.keys(readTokens('.dark'))).toEqual(names);
});

test('the application only replaces existing tokens', () => {
  const names = Object.keys(readTokens(':root'));
  for (const selector of [APP, `${APP}.dark`]) {
    const replaced = Object.keys(readTokens(selector));
    expect(replaced).toContain('sidebar');
    expect(names).toEqual(expect.arrayContaining(replaced));
  }
});
