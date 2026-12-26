import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import earlyScript from '../../../public/theme.js?raw';
import { setSystemTheme } from '@/test/setup';
import { ThemeProvider } from './theme-provider';
import { THEME_STORAGE_KEY } from './theme-storage';
import { ThemeSwitch } from './theme-switch';

const isDark = () => document.documentElement.classList.contains('dark');
const option = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

function show() {
  return render(
    <ThemeProvider>
      <ThemeSwitch />
    </ThemeProvider>,
  );
}

test('follows the system until the user chooses', () => {
  show();
  expect(option('System theme').checked).toBe(true);
  expect(isDark()).toBe(false);
  act(() => setSystemTheme('dark'));
  expect(isDark()).toBe(true);

  fireEvent.click(option('Light theme'));
  expect(isDark()).toBe(false);
  act(() => setSystemTheme('light'));
  act(() => setSystemTheme('dark'));
  expect(isDark()).toBe(false);
});

test('keeps the choice', () => {
  const { unmount } = show();
  fireEvent.click(option('Dark theme'));
  expect(isDark()).toBe(true);
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  unmount();
  document.documentElement.className = '';

  show();
  expect(option('Dark theme').checked).toBe(true);
  expect(isDark()).toBe(true);
});

test('takes over a change from another tab', () => {
  show();
  const change = { key: THEME_STORAGE_KEY, newValue: 'dark' };
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', change));
  });
  expect(option('Dark theme').checked).toBe(true);
  expect(isDark()).toBe(true);
});

test('works with invalid and with blocked storage', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'pink');
  show().unmount();
  const blocked = () => {
    throw new DOMException('Blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  show();
  expect(option('System theme').checked).toBe(true);
  fireEvent.click(option('Dark theme'));
  expect(isDark()).toBe(true);
});

test.each([
  ['dark', 'light', true],
  ['light', 'dark', false],
  ['system', 'dark', true],
  [null, 'dark', true],
  [null, 'light', false],
] as const)('before the first paint, %s on a %s system is dark: %s', (stored, system, expected) => {
  if (stored) localStorage.setItem(THEME_STORAGE_KEY, stored);
  setSystemTheme(system);
  const script = document.createElement('script');
  script.textContent = earlyScript;
  document.head.append(script);
  script.remove();
  expect(isDark()).toBe(expected);
});
