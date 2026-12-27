import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { ApiError } from '@/lib/api/api-error';
import { SignInForm } from './sign-in-form';

type Props = Partial<ComponentProps<typeof SignInForm>>;

const REJECTED = new ApiError('http', 'x', { status: 401, code: 'INVALID_CREDENTIALS' });
const email = () => screen.getByLabelText<HTMLInputElement>('Email address');
const password = () => screen.getByLabelText<HTMLInputElement>('Password');
const submit = () => document.querySelector<HTMLButtonElement>('[type=submit]')!;
/** The text stays while it fades out. */
const isShown = (message: Element) => message.querySelector('[data-open=true]') !== null;
const enter = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

function open(props: Props = {}) {
  const onSubmit = vi.fn();
  const form = (more: Props) => (
    <MemoryRouter>
      <SignInForm
        onSubmit={onSubmit}
        forgotPasswordPath="/forgot"
        createAccountPath="/create"
        {...more}
      />
    </MemoryRouter>
  );
  const { rerender } = render(form(props));
  return { onSubmit, update: (more: Props) => rerender(form(more)) };
}

test('password managers recognize the form', () => {
  render(
    <MemoryRouter>
      <SignInForm onSubmit={vi.fn()} forgotPasswordPath="/a" createAccountPath="/b" />
    </MemoryRouter>,
  );
  expect([email().type, email().name, email().autocomplete]).toEqual([
    'email',
    'email',
    'username',
  ]);
  expect([password().type, password().name, password().autocomplete]).toEqual([
    'password',
    'password',
    'current-password',
  ]);
  // A form that is sent before the code runs must not put the password into the address.
  expect(screen.getByRole<HTMLFormElement>('form').method).toBe('post');
});

test('sends the exact password once, and hides it first', () => {
  const { onSubmit } = open();
  enter(email(), 'sam@example.com');
  enter(password(), ' Ünicode password ');
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(password().type).toBe('text');
  fireEvent.click(submit());
  expect(password().type).toBe('password');
  expect(onSubmit.mock.calls).toEqual([
    [{ email: 'sam@example.com', password: ' Ünicode password ' }],
  ]);
});

test('names missing entries, leads to the first, and forgets solved problems', () => {
  const { onSubmit } = open();
  fireEvent.click(submit());
  expect(document.activeElement).toBe(email());
  expect(email().getAttribute('aria-invalid')).toBe('true');
  const describedBy = email().getAttribute('aria-describedby')!;
  expect(document.getElementById(describedBy)?.textContent).toBe('Enter your email address.');

  enter(email(), 'sam@example.com');
  expect(email().getAttribute('aria-invalid')).toBe('false');
  expect(email().getAttribute('aria-describedby')).toBeNull();
  expect(password().getAttribute('aria-invalid')).toBe('true');
  fireEvent.click(submit());
  expect(document.activeElement).toBe(password());

  enter(password(), 'x');
  enter(email(), 'sam@');
  // Nobody is corrected while still typing.
  expect(email().getAttribute('aria-invalid')).toBe('false');
  fireEvent.click(submit());
  expect(email().getAttribute('aria-invalid')).toBe('true');
  expect(onSubmit).not.toHaveBeenCalled();
});

test('reads fields that were filled in without an event', () => {
  const { onSubmit } = open();
  email().value = 'sam@example.com';
  password().value = 'secret';
  fireEvent.click(submit());
  expect(onSubmit).toHaveBeenCalledWith({ email: 'sam@example.com', password: 'secret' });
});

test('while it is sent, the fields are locked and nothing is sent again', () => {
  const { onSubmit, update } = open();
  enter(email(), 'sam@example.com');
  enter(password(), 'secret');
  update({ isPending: true });
  expect([email().readOnly, password().readOnly]).toEqual([true, true]);
  screen.getByRole('button', { name: 'Signing in…' });
  expect(submit().getAttribute('aria-busy')).toBe('true');
  fireEvent.click(submit());
  fireEvent.submit(screen.getByRole('form'));
  expect(onSubmit).not.toHaveBeenCalled();
});

test('a rejection is announced, does not blame one field, and disappears with a correction', () => {
  const { update } = open();
  enter(email(), 'sam@example.com');
  enter(password(), 'secret');
  update({ error: REJECTED });
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toBe('The email address or password is incorrect.');
  expect(document.activeElement).toBe(password());
  expect(password().getAttribute('aria-describedby')).toBe(alert.id);
  expect(password().selectionEnd).toBe(6);
  expect(document.querySelectorAll('[aria-invalid=true]')).toHaveLength(0);
  enter(password(), 'another');
  expect(password().getAttribute('aria-describedby')).toBeNull();
  expect(isShown(alert)).toBe(false);
});

test('waits as long as the API demands', () => {
  vi.useFakeTimers();
  const error = new ApiError('http', 'x', { status: 429, retryAfterSeconds: 90 });
  const { onSubmit } = open({ error });
  enter(email(), 'sam@example.com');
  enter(password(), 'secret');
  // Corrections do not shorten the wait, so the message stays.
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toContain('Try again in 2 minutes');
  expect(isShown(alert)).toBe(true);
  expect(submit().getAttribute('aria-disabled')).toBe('true');
  fireEvent.submit(screen.getByRole('form'));
  expect(onSubmit).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(90_000);
  });
  expect(submit().getAttribute('aria-disabled')).toBeNull();
  fireEvent.click(submit());
  expect(onSubmit).toHaveBeenCalledOnce();
});

test('warns about Caps Lock while the password has the focus', () => {
  open();
  fireEvent.keyDown(password(), { key: 'A', modifierCapsLock: true });
  screen.getByText('Caps Lock is on.');
  // Browsers send such events when they fill in a password.
  fireEvent(password(), new Event('keydown', { bubbles: true }));
  fireEvent.blur(password());
  expect(isShown(screen.getByText('Caps Lock is on.').closest('[role=status]')!)).toBe(false);
});

test('an error goes first in the one place that all messages share', () => {
  const { update } = open();
  update({ error: REJECTED });
  fireEvent.keyDown(password(), { key: 'A', modifierCapsLock: true });
  const shown = () => [...document.querySelectorAll('[data-open=true]')].map((e) => e.textContent);
  expect(shown()).toEqual(['The email address or password is incorrect.']);
  enter(email(), 'sam@example.com');
  expect(shown()).toEqual(['Caps Lock is on.']);
  fireEvent.click(submit());
  expect(shown()).toEqual(['Enter your password.']);
});

test('at the end, the button says so and sends nothing more', () => {
  const { onSubmit, update } = open();
  enter(email(), 'sam@example.com');
  enter(password(), 'secret');
  update({ isDone: true });
  fireEvent.click(screen.getByRole('button', { name: 'Signed in' }));
  expect(onSubmit).not.toHaveBeenCalled();
});
