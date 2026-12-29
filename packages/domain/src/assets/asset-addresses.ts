import type { AddressKind, AssetAddress, FieldError } from '@nodewatch/shared';
import { ASSET_LIMITS } from './limits.js';
import { type Checked, checkText } from './texts.js';

export const ADDRESS_KINDS = {
  HOSTNAME: 'Host name',
  IP: 'IP address',
  MAC: 'MAC address',
  URL: 'URL',
} as const satisfies Record<AddressKind, string>;

const MAX_URL_LENGTH = 2000;
const HOST_LABEL = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/;

function checkIpv4(text: string): string | null {
  const parts = text.split('.');
  // Leading zeros are refused, because some programs read them as octal numbers.
  const isValid =
    parts.length === 4 && parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && +part <= 255);
  return isValid ? text : null;
}

/** The short form of RFC 5952, in which PostgreSQL also prints addresses. */
function checkIpv6(text: string): string | null {
  if (!/^[0-9a-f:.]+$/i.test(text) || !URL.canParse(`http://[${text}]/`)) return null;
  const short = new URL(`http://[${text}]/`).hostname.slice(1, -1);
  // PostgreSQL writes the end like an IPv4 address when the rest is empty or the mark for IPv4.
  const [start = '', end = ''] = short.split('::');
  const [mark, high, low] = [...Array<string>(3).fill('0'), ...end.split(':')].slice(-3);
  const isEmptyBefore = start === '' && end.split(':').length <= (mark === 'ffff' ? 3 : 2);
  if (!short.includes('::') || !isEmptyBefore || (mark !== 'ffff' && high === '0')) return short;
  const [first, last] = [Number.parseInt(high ?? '', 16), Number.parseInt(low ?? '', 16)];
  const ipv4 = [first >> 8, first & 255, last >> 8, last & 255].join('.');
  return mark === 'ffff' ? `::ffff:${ipv4}` : `::${ipv4}`;
}

function checkIp(text: string): Checked<string> {
  const value = text.includes(':') ? checkIpv6(text) : checkIpv4(text);
  if (value) return { value };
  return { problem: 'must be an IPv4 or IPv6 address without a network or zone' };
}

function checkMac(text: string): Checked<string> {
  const isKnownForm =
    /^[0-9a-f]{2}(?:([:-])[0-9a-f]{2}(?:\1[0-9a-f]{2}){4})$/i.test(text) ||
    /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(text) ||
    /^[0-9a-f]{12}$/i.test(text);
  if (!isKnownForm) return { problem: 'must be a MAC address, such as 08:00:2b:01:02:03' };
  const digits = text.replace(/[^0-9a-f]/gi, '').toLowerCase();
  return { value: digits.replace(/..(?!$)/g, '$&:') };
}

function checkHostname(text: string): Checked<string> {
  const problem = 'must be a host name, such as server.example.com';
  if (/[\s/?#@:%\\[\]<>^|]/.test(text) || !URL.canParse(`http://${text}/`)) return { problem };
  // Converts international names to the form that DNS uses.
  const value = new URL(`http://${text}/`).hostname.replace(/\.$/, '');
  const labels = value.split('.');
  // The parser also turns numbers into IPv4 addresses, which have a kind of their own.
  const isValid =
    value.length <= 253 &&
    labels.every((label) => HOST_LABEL.test(label)) &&
    !/^\d+$/.test(labels.at(-1) ?? '');
  return isValid ? { value } : { problem };
}

function checkUrl(text: string): Checked<string> {
  if (/\s/u.test(text) || !/^https?:\/\//i.test(text) || !URL.canParse(text)) {
    return { problem: 'must be a complete URL that begins with http:// or https://' };
  }
  const url = new URL(text);
  if (url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(text)) {
    return { problem: 'must not contain a user name or a password' };
  }
  if (url.href.length > MAX_URL_LENGTH) {
    return { problem: `must have at most ${MAX_URL_LENGTH} characters` };
  }
  return { value: url.href };
}

const CHECKS: Record<AddressKind, (text: string) => Checked<string>> = {
  HOSTNAME: checkHostname,
  IP: checkIp,
  MAC: checkMac,
  URL: checkUrl,
};

/**
 * Converts an address to its only stored form, or says what is wrong with it. It only looks at the
 * text: nothing is resolved, requested or tested. It says nothing about whether a monitor may ever
 * open the address, which needs rules of its own.
 */
export function checkAddress(kind: AddressKind, text: string): Checked<string> {
  return CHECKS[kind](text.trim());
}

export interface CheckedAddresses {
  addresses: AssetAddress[];
  /** With names such as `addresses.2.value`. Nothing may be stored when there are any. */
  errors: FieldError[];
}

/** Checks the complete list of an asset. The first one is the primary address. */
export function checkAddresses(input: readonly AssetAddress[]): CheckedAddresses {
  if (input.length > ASSET_LIMITS.addresses) {
    const messages = [`must contain at most ${ASSET_LIMITS.addresses} addresses`];
    return { addresses: [], errors: [{ field: 'addresses', messages }] };
  }
  const addresses: AssetAddress[] = [];
  const errors: FieldError[] = [];
  const known = new Set<string>();
  for (const [index, { kind, value: entered, port, label: note }] of input.entries()) {
    const reject = (field: keyof AssetAddress, problem: string) =>
      errors.push({ field: `addresses.${index}.${field}`, messages: [problem] });

    const { value, problem } = checkAddress(kind, entered);
    const label = checkText(note ?? '', { maxLength: ASSET_LIMITS.addressLabel });
    if (problem !== undefined) reject('value', problem);
    if (label.problem !== undefined) reject('label', label.problem);
    if (port !== null && kind !== 'HOSTNAME' && kind !== 'IP') {
      reject('port', 'is only possible for host names and IP addresses');
    } else if (port !== null && !(Number.isInteger(port) && port >= 1 && port <= 65_535)) {
      reject('port', 'must be a whole number between 1 and 65535');
    }
    if (value === undefined || label.value === undefined) continue;

    const key = `${value} ${port ?? ''}`;
    if (known.has(key)) reject('value', 'is already in the list');
    known.add(key);
    addresses.push({ kind, value, port, label: label.value });
  }
  return { addresses, errors };
}
