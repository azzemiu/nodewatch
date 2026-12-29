import type { RegisterRequest, UpdateProfileRequest } from '@nodewatch/shared';
import { checkEmail } from '@/lib/check-email';

/*
 * The rules of the API for accounts (`apps/api/src/modules/auth/dto/account.dto.ts`), as far as
 * the browser can know them. They help early. The API decides.
 */

export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;
/** The API sends one message of a kind to an account in this time (`EMAIL_RESEND_COOLDOWN`). */
export const EMAIL_PAUSE_SECONDS = 60;
const NAME_MAX_LENGTH = 100;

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

export interface ChangedPasswordEntries extends NewPasswordEntries {
  currentPassword: string;
}

/** One text for each entry that has to be corrected. */
export type Problems<Entries> = Partial<Record<keyof Entries, string>>;

function checkName(name: string, which: 'first' | 'last'): string | undefined {
  if (name === '') return `Enter your ${which} name.`;
  if (countCharacters(name) > NAME_MAX_LENGTH) return `Use up to ${NAME_MAX_LENGTH} characters.`;
  // Every script is allowed, but nothing invisible that comes with copied text.
  return /\p{Cc}/u.test(name) ? 'Remove hidden characters.' : undefined;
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

/** The current password can be older than today's rules, so only the API judges it. */
export const checkChangedPassword = (
  entries: ChangedPasswordEntries,
): Problems<ChangedPasswordEntries> =>
  onlyProblems<ChangedPasswordEntries>({
    currentPassword: entries.currentPassword === '' ? 'Enter your current password.' : undefined,
    ...readNewPasswordProblems(entries),
  });

/** The names must already be trimmed. */
export const checkNames = ({
  firstName,
  lastName,
}: UpdateProfileRequest): Problems<UpdateProfileRequest> =>
  onlyProblems<UpdateProfileRequest>({
    firstName: checkName(firstName, 'first'),
    lastName: checkName(lastName, 'last'),
  });

/** Names and the address must already be trimmed, as the API does. Passwords never are. */
export function checkRegistration(entries: RegistrationEntries): Problems<RegistrationEntries> {
  return onlyProblems<RegistrationEntries>({
    firstName: undefined,
    lastName: undefined,
    ...checkNames(entries),
    email: checkEmail(entries.email),
    ...readNewPasswordProblems(entries),
  });
}
