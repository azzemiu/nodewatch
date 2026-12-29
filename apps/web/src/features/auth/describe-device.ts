/* In this order, because most browsers also contain the names of others. */
const BROWSERS: readonly [pattern: RegExp, name: string][] = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
];
const SYSTEMS: readonly [pattern: RegExp, name: string][] = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows\b/, 'Windows'],
  [/\bMacintosh\b/, 'Mac'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bLinux\b/, 'Linux'],
];

export type DeviceKind = 'computer' | 'phone' | 'tablet';

/**
 * Tablets with Android leave out "Mobile". An iPad can claim to be a Mac, which cannot be noticed
 * without asking for more than the browser says by itself.
 */
export function kindOfDevice(userAgent: string | null): DeviceKind | undefined {
  const text = userAgent ?? '';
  if (/\biPad\b/.test(text)) return 'tablet';
  if (/\biPhone\b/.test(text)) return 'phone';
  if (/\bAndroid\b/.test(text)) return /\bMobile\b/.test(text) ? 'phone' : 'tablet';
  return /\b(?:Windows|Macintosh|CrOS|Linux)\b/.test(text) ? 'computer' : undefined;
}

const find = (list: typeof BROWSERS, text: string) =>
  list.find(([pattern]) => pattern.test(text))?.[1];

/** What the browser said about itself at the sign-in. Nobody has checked it. */
export function describeDevice(userAgent: string | null): string {
  const browser = find(BROWSERS, userAgent ?? '');
  const system = find(SYSTEMS, userAgent ?? '');
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? 'Unknown browser';
}
