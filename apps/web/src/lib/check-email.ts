/** Like the API (`IsEmail` in its DTOs), as far as the browser can know it. The API decides. */

const EMAIL_MAX_LENGTH = 254;
const NO_EMAIL = 'Enter your email address.';
export const INVALID_EMAIL = 'Use the form name@example.com.';

/** Finds typing mistakes only. The API has the exact rule. */
const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** The address must already be trimmed. */
export function checkEmail(email: string): string | undefined {
  if (email === '') return NO_EMAIL;
  if (!isEmail(email)) return INVALID_EMAIL;
  if (email.length > EMAIL_MAX_LENGTH) return `Use up to ${EMAIL_MAX_LENGTH} characters.`;
  return /^[\x21-\x7e]*$/.test(email) ? undefined : 'Use an address without accents or symbols.';
}
