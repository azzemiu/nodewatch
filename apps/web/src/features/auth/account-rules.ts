import type { RegisterRequest } from '@nodewatch/shared';

/*
 * The rules of the API for accounts (`apps/api/src/modules/auth/dto/account.dto.ts`), as far as
 * the browser can know them. They help early. The API decides.
 */

export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;
/** The API sends one message of a kind to an account in this time (`EMAIL_RESEND_COOLDOWN`). */
export const EMAIL_PAUSE_SECONDS = 60;
const NAME_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 254;

const NO_EMAIL = 'Enter your email address.';
export const INVALID_EMAIL = 'Use the form name@example.com.';

/** Finds typing mistakes only. The API has the exact rule. */
const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** Counts like the API: an emoji is one character, and signs that only change its look are none. */
export function countCharacters(text: string): number {
  const pairs = text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  const looks = text.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)?.length ?? 0;
  return text.length - pairs - looks;
}

export interface NewPasswordEntries {
  password: string;
  /** Compared here and never sent. */
  confirmation: string;
}
export type RegistrationEntries = RegisterRequest & NewPasswordEntries;

/** One text for each entry that has to be corrected. */
export type Problems<Entries> = Partial<Record<keyof Entries, string>>;

function checkName(name: string, which: 'first' | 'last'): string | undefined {
  if (name === '') return `Enter your ${which} name.`;
  if (countCharacters(name) > NAME_MAX_LENGTH) return `Use up to ${NAME_MAX_LENGTH} characters.`;
  // Every script is allowed, but nothing invisible that comes with copied text.
  return /\p{Cc}/u.test(name) ? 'Remove hidden characters.' : undefined;
}

/** The address must already be trimmed. */
export function checkEmail(email: string): string | undefined {
  if (email === '') return NO_EMAIL;
  if (!isEmail(email)) return INVALID_EMAIL;
  if (email.length > EMAIL_MAX_LENGTH) return `Use up to ${EMAIL_MAX_LENGTH} characters.`;
  return /^[\x21-\x7e]*$/.test(email) ? undefined : 'Use an address without accents or symbols.';
}

function checkPassword(password: string): string | undefined {
  if (password === '') return 'Enter a password.';
  const length = countCharacters(password);
  if (length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  return length > PASSWORD_MAX_LENGTH ? `Use up to ${PASSWORD_MAX_LENGTH} characters.` : undefined;
}

const onlyProblems = <Entries>(all: Record<keyof Entries, string | undefined>) =>
  Object.fromEntries(
    Object.entries(all).filter(([, text]) => text !== undefined),
  ) as Problems<Entries>;

const readNewPasswordProblems = ({ password, confirmation }: NewPasswordEntries) => ({
  password: checkPassword(password),
  confirmation:
    confirmation === ''
      ? 'Enter the password again.'
      : confirmation === password
        ? undefined
        : 'The passwords do not match.',
});

export const checkNewPassword = (entries: NewPasswordEntries): Problems<NewPasswordEntries> =>
  onlyProblems<NewPasswordEntries>(readNewPasswordProblems(entries));

/** Names and the address must already be trimmed, as the API does. Passwords never are. */
export function checkRegistration(entries: RegistrationEntries): Problems<RegistrationEntries> {
  return onlyProblems<RegistrationEntries>({
    firstName: checkName(entries.firstName, 'first'),
    lastName: checkName(entries.lastName, 'last'),
    email: checkEmail(entries.email),
    ...readNewPasswordProblems(entries),
  });
}
