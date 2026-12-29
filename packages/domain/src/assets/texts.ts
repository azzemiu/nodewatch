/** Either a value that can be stored, or what is wrong with the input, for example "is too long". */
export type Checked<Value> =
  { value: Value; problem?: undefined } | { value?: undefined; problem: string };

/** Counted in characters as PostgreSQL does, and not in the units of JavaScript. */
const lengthOf = (text: string) => Array.from(text).length;

// Also separators of lines and paragraphs, which PostgreSQL counts as control characters, and halves
// of a pair of surrogates, which it refuses in JSON and replaces in a text.
const CONTROL = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u;
const CONTROL_EXCEPT_LINES = /[^\P{Cc}\n\t]|[\p{Cs}\p{Zl}\p{Zp}]/u;

/** Finds "https://user:password@host" and similar, also inside of a longer text. */
const CREDENTIALS = /[a-z][a-z0-9+.-]*:\/\/[^\s/?#@]*:[^\s/?#@]*@/iu;

export interface TextRules {
  maxLength: number;
  hasLines?: boolean;
}

/**
 * Prepares a text for storage. An empty one becomes null. The check for credentials finds only an
 * obvious mistake. It cannot know whether a text contains another secret.
 */
export function checkText(
  text: string,
  { maxLength, hasLines = false }: TextRules,
): Checked<string | null> {
  const normalized = text.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  if (normalized === '') return { value: null };
  if (lengthOf(normalized) > maxLength) {
    return { problem: `must have at most ${maxLength} characters` };
  }
  if ((hasLines ? CONTROL_EXCEPT_LINES : CONTROL).test(normalized)) {
    return { problem: 'must not contain control characters' };
  }
  if (CREDENTIALS.test(normalized)) {
    return { problem: 'must not contain an address with a password' };
  }
  return { value: normalized };
}

/** For names, which must be visible and must not disguise themselves by reversing their text. */
export function checkName(text: string, maxLength: number): Checked<string> {
  const { value, problem } = checkText(text, { maxLength });
  if (problem !== undefined) return { problem };
  if (!value || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(value)) return { problem: 'must not be empty' };
  if (/\p{Bidi_Control}/u.test(value)) return { problem: 'must not contain control characters' };
  return { value };
}

/**
 * The form of a name that decides whether two are the same: without regard to case, to the number of
 * spaces, and to different ways to write one character. Give it a checked name.
 */
export function nameKey(name: string): string {
  // Lowercase letters can have a compatible form again, so it takes place on both sides.
  return name.normalize('NFKC').toLowerCase().normalize('NFKC').replace(/\s+/gu, ' ').trim();
}
