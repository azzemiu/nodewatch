import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import tokens from '@/styles/tokens.css?raw';
import indexHtml from '../../../index.html?raw';
import { NodewatchLogo } from './nodewatch-logo';

const publicFiles = Object.keys(import.meta.glob('../../../public/*', { query: '?url' })).map(
  (path) => path.replace('../../../public', ''),
);

/** Renders one logo and returns its element. */
function draw(logo: React.ReactElement): SVGSVGElement {
  const svg = render(logo).container.querySelector('svg');
  if (!svg) throw new Error('No logo');
  return svg;
}

const fills = (svg: SVGSVGElement) =>
  [...svg.querySelectorAll('[fill]')].map((element) => element.getAttribute('fill'));

describe('NodewatchLogo', () => {
  test.each([
    ['horizontal', 1120 / 184, 9],
    ['stacked', 800 / 632, 9],
    ['mark', 296 / 184, 0],
  ] as const)('%s keeps its proportions and its dot', (variant, ratio, letters) => {
    const svg = draw(<NodewatchLogo variant={variant} width={200} />);
    const [, , width = 0, height = 0] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
    expect(width / height).toBe(ratio);
    expect(Number(svg.getAttribute('width'))).toBe(200);
    expect(Number(svg.getAttribute('height'))).toBeCloseTo(200 / ratio);
    expect(svg.querySelectorAll('circle')).toHaveLength(1);
    // The signal is one path, and each letter another one.
    expect(svg.querySelectorAll('path')).toHaveLength(1 + letters);
    expect(svg.querySelector('text')).toBeNull();
  });

  test('a small mark has the simpler shape of the browser icon', () => {
    const viewBox = (width: number) =>
      draw(<NodewatchLogo variant="mark" width={width} />).getAttribute('viewBox');
    expect([16, 32, 39].map(viewBox)).toEqual(Array(3).fill('0 0 16 16'));
    expect([40, 128].map(viewBox)).toEqual(Array(2).fill('0 0 296 184'));
    // Other variants have no such shape.
    expect(draw(<NodewatchLogo width={32} />).getAttribute('viewBox')).toBe('0 0 1120 184');
  });

  test('has a name, unless a text next to it says the same', () => {
    render(<NodewatchLogo />);
    screen.getByRole('img', { name: 'Nodewatch' });

    const svg = draw(<NodewatchLogo decorative />);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.hasAttribute('role')).toBe(false);
    expect(svg.hasAttribute('aria-label')).toBe(false);
  });

  test('uses the colors of the theme, of a surface or of the text', () => {
    expect(fills(draw(<NodewatchLogo />))).toEqual(['var(--logo-signal)', 'currentColor']);
    expect(fills(draw(<NodewatchLogo tone="on-light" />))).toEqual(['#2563EB', '#09090B']);
    expect(fills(draw(<NodewatchLogo tone="on-dark" />))).toEqual(['#3B82F6', '#FAFAFA']);
    expect(fills(draw(<NodewatchLogo tone="mono" />))).toEqual(['currentColor', 'currentColor']);
  });

  test('both themes define the official colors', () => {
    const [light = '', dark = ''] = tokens.split('.dark {');
    expect(light).toContain('--logo-signal: #2563eb;');
    expect(light).toContain('--foreground: #09090b;');
    expect(dark).toContain('--logo-signal: #3b82f6;');
    expect(dark).toContain('--foreground: #fafafa;');
  });

  test('accepts additional classes', () => {
    const { classList } = draw(<NodewatchLogo className="mx-auto" />);
    expect(classList.contains('mx-auto')).toBe(true);
  });
});

test('the page refers to icons that exist, and to all of them', () => {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html');
  const icons = [...page.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map(
    (link) => link.getAttribute('href') ?? '',
  );
  expect(icons).toEqual(['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png']);
  expect(publicFiles.sort()).toEqual([...icons, '/theme.js'].sort());
});
