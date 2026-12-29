import { ASSET_LIMITS } from './limits.js';
import { type Checked, checkText, nameKey } from './texts.js';

const PREFIX = 'A-';
/** The largest value of the column. */
const MAX = 2_147_483_647;

/** For people. Only the number is stored, so the prefix could change without touching rows. */
export function formatInventoryNumber(number: number): string {
  return `${PREFIX}${number}`;
}

/** Reads "A-142", "a142" and "142". Returns null for everything else. */
export function parseInventoryNumber(text: string): number | null {
  const digits = /^(?:a-?)?0*([1-9]\d{0,9})$/i.exec(text.trim())?.[1];
  const number = Number(digits);
  return digits && number <= MAX ? number : null;
}

/** Offered for every type, because licenses and services can be registered elsewhere as well. */
export const EXTERNAL_INVENTORY_NUMBER_LABEL = 'External inventory number';

export interface ExternalInventoryNumber {
  /** As the organization writes it. Always a text, so leading zeros stay. */
  number: string;
  /** Decides whether two numbers are the same. Store it in `externalInventoryKey`. */
  key: string;
}

/** Marks for the direction of text, soft hyphens and other characters that nobody can see. */
const INVISIBLE = /\p{Cf}/u;
/** Hyphens, dashes and the minus sign. Office programs replace one with another while typing. */
const DASHES = /[\p{Pd}\u2212]/gu;

/**
 * The form of an external number for comparisons and for searching. Case, kinds of dashes, widths and
 * repeated spaces make no difference. Zeros and separators do: "007", "7", "A-1" and "A1" are four
 * numbers, because only the organization knows whether they mean the same.
 */
export const externalInventoryKey = (number: string): string =>
  nameKey(number).replace(DASHES, '-');

/** Checks the number that an organization uses itself. An empty one becomes null. */
export function checkExternalInventoryNumber(
  text: string,
): Checked<ExternalInventoryNumber | null> {
  const { value: number, problem } = checkText(text, { maxLength: ASSET_LIMITS.identification });
  if (problem !== undefined) return { problem };
  if (number === null) return { value: null };
  // Two numbers would look the same and still be different.
  if (INVISIBLE.test(number)) return { problem: 'must not contain invisible characters' };
  return { value: { number, key: externalInventoryKey(number) } };
}
