import { type ComponentProps, useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  countCharacters,
  type NewPasswordEntries,
  PASSWORD_MAX_LENGTH,
  type Problems,
} from './account-rules';
import { useFailure } from '@/lib/use-failure';

interface NewPasswordFormOptions<Entries> {
  /** The names of the fields, in the order of the form. */
  names: readonly (keyof Entries & string)[];
  check: (entries: Entries) => Problems<Entries>;
  onSubmit: (entries: Entries) => void;
  isPending: boolean;
  /** What the action returns. */
  error: unknown;
  /** Texts for the entries that only the API rejects. */
  rejected: Problems<Entries>;
}

type FormProps = ComponentProps<'form'>;
type PasswordName = keyof NewPasswordEntries | 'currentPassword';
const isPassword = (name: string): name is PasswordName =>
  name === 'password' || name === 'confirmation' || name === 'currentPassword';
const HIDDEN = { password: false, confirmation: false, currentPassword: false };

/**
 * A form in which somebody chooses a password and repeats it. The entries stay in their fields
 * and are read when the form is sent. The state knows only how long the password is, and
 * whether both are the same. Use it with `NewPasswordFields`.
 */
export function useNewPasswordForm<Entries extends NewPasswordEntries>({
  names,
  check,
  onSubmit,
  isPending,
  error,
  rejected,
}: NewPasswordFormOptions<Entries>) {
  type Name = keyof Entries & string;
  const form = useRef<HTMLFormElement>(null);
  const [visible, setVisible] = useState(HIDDEN);
  const [problems, setProblems] = useState<Problems<Entries>>({});
  const [length, setLength] = useState(0);
  const [isConfirmed, setIsConfirmed] = useState(false);
  // An error of the API disappears as soon as the user corrects something.
  const [corrected, setCorrected] = useState<unknown>();
  const failure = useFailure(error);
  const isBlocked = failure.seconds > 0;
  const isOpen = !isPending && corrected !== error;
  const firstRejected = names.find((name) => rejected[name] !== undefined);

  const read = (): Entries => {
    const data = new FormData(form.current ?? undefined);
    const entries = names.map((name) => {
      const value = data.get(name);
      const text = typeof value === 'string' ? value : '';
      // Never change a password.
      return [name, isPassword(name) ? text : text.trim()];
    });
    return Object.fromEntries(entries) as Entries;
  };
  const focus = useCallback((name: string) => {
    form.current?.querySelector<HTMLInputElement>(`[name=${name}]`)?.focus();
  }, []);

  // Before the form can be used again, so that nobody is interrupted.
  useLayoutEffect(() => {
    if (firstRejected) focus(firstRejected);
  }, [firstRejected, error, focus]);

  const onChange: FormProps['onChange'] = () => {
    const entries = read();
    const now = check(entries);
    const count = countCharacters(entries.password);
    setLength(count);
    setIsConfirmed(!now.password && !now.confirmation);
    setProblems((before) => {
      // Solved problems disappear at once. New ones wait until the field is left.
      const next = { ...before };
      for (const name of names) if (now[name] !== before[name]) delete next[name];
      // Except for this one, because more typing does not help.
      if (count > PASSWORD_MAX_LENGTH && now.password) next.password = now.password;
      return next;
    });
    setCorrected(error);
  };

  const onBlur: FormProps['onBlur'] = ({ target }) => {
    const entries = read();
    const now = check(entries);
    const left = names.filter(
      (name) =>
        (name === target.name || (name === 'confirmation' && target.name === 'password')) &&
        // Somebody who only passes through has not made a mistake.
        entries[name] !== '',
    );
    if (left.some((name) => now[name])) {
      setProblems((before) => {
        const next = { ...before };
        for (const name of left) if (now[name]) next[name] = now[name];
        return next;
      });
    }
  };

  const onFormSubmit: FormProps['onSubmit'] = (event) => {
    event.preventDefault();
    if (isPending || isBlocked) return;
    const entries = read();
    const now = check(entries);
    setProblems(now);
    const first = names.find((name) => now[name]);
    if (first) {
      focus(first);
      return;
    }
    // Password managers only recognize a hidden password.
    setVisible(HIDDEN);
    onSubmit(entries);
  };

  const field = <N extends Name>(name: N) => ({
    name,
    required: true,
    readOnly: isPending,
    error: problems[name] ?? (isOpen ? rejected[name] : undefined),
  });
  const passwordField = <N extends Name & PasswordName>(name: N) => ({
    ...field(name),
    isVisible: visible[name],
    onVisibleChange: (isVisible: boolean) =>
      setVisible((before) => ({ ...before, [name]: isVisible })),
  });

  return {
    formProps: {
      ref: form,
      // The browser would show its own messages, in its own language.
      noValidate: true,
      method: 'post',
      onSubmit: onFormSubmit,
      onChange,
      onBlur,
    } satisfies FormProps,
    field,
    /** For the password that the user has now. */
    passwordField,
    passwords: {
      password: passwordField('password'),
      confirmation: passwordField('confirmation'),
      length,
      isConfirmed,
      formError: !isPending && (isOpen || isBlocked) ? failure.text : undefined,
    },
    submit: {
      state: isPending ? 'pending' : isBlocked ? 'blocked' : 'ready',
      wait: { label: 'Try again', seconds: failure.seconds },
    },
  } as const;
}
