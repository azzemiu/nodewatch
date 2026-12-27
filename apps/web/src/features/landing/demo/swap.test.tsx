import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import styles from '@/styles/index.css?raw';
import { setReducedMotion } from '@/test/setup';
import { EASE_OUT } from './motion';
import { Swap } from './swap';

// jsdom has no animations. These run until the test ends them.
const running = new Set<{ onfinish?: () => void }>();
beforeEach(() => {
  running.clear();
  Element.prototype.animate = vi.fn(() => {
    const animation = {};
    running.add(animation);
    return animation as Animation;
  });
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
});
const finish = () => act(() => running.forEach((animation) => animation.onfinish?.()));
const ghosts = () => [...document.querySelectorAll('.landing-ghost')];
const show = (id: string) => <Swap id={id}>{id}</Swap>;

test('keeps a copy of the old content until it has left', () => {
  const { container, rerender } = render(show('old'));
  expect(running.size).toBe(0);
  rerender(show('new'));
  // The new content is there at once, and only the copy is hidden from screen readers.
  expect(container.querySelector('span > span:not(.landing-ghost)')?.textContent).toBe('new');
  expect(ghosts().map((ghost) => ghost.textContent)).toEqual(['old']);
  expect(ghosts()[0]?.getAttribute('aria-hidden')).toBe('true');
  finish();
  expect(ghosts()).toHaveLength(0);
  expect(container.textContent).toBe('new');
});

test('fast changes leave one copy at most', () => {
  const { container, rerender } = render(show('0'));
  for (let count = 1; count <= 20; count++) rerender(show(String(count)));
  expect(ghosts().map((ghost) => ghost.textContent)).toEqual(['19']);
  finish();
  expect(container.textContent).toBe('20');
});

test('the same id updates without an animation, and so does reduced motion', () => {
  const { container, rerender } = render(<Swap id="same">1</Swap>);
  rerender(<Swap id="same">2</Swap>);
  expect(running.size).toBe(0);
  setReducedMotion(true);
  rerender(<Swap id="other">3</Swap>);
  expect(running.size).toBe(0);
  expect(container.textContent).toBe('3');
});

test('can be removed while the old content is leaving', () => {
  const { rerender, unmount } = render(show('old'));
  rerender(show('new'));
  unmount();
  finish();
  expect(document.body.textContent).toBe('');
});

test('scripts and style sheets use the same curve', () => {
  expect(styles).toContain(`--ease-out: ${EASE_OUT};`);
});
