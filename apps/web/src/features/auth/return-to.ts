const PARAMETER = 'returnTo';

interface Destination {
  pathname: string;
  search: string;
  hash: string;
}

/** Adds the page that the user wanted to open. `path` must not have a query. */
export function withReturnTo(path: string, { pathname, search, hash }: Destination): string {
  return `${path}?${new URLSearchParams({ [PARAMETER]: pathname + search + hash }).toString()}`;
}

/** Passes the destination on to a related page, for example from signing in to registering. */
export function keepReturnTo(path: string, search: string): string {
  const target = readReturnTo(search, '');
  return target === ''
    ? path
    : `${path}?${new URLSearchParams({ [PARAMETER]: target }).toString()}`;
}

/**
 * Reads the destination from the address, which anyone can write. Everything that could lead
 * to another site becomes the fallback.
 */
export function readReturnTo(search: string, fallback: string): string {
  const value = new URLSearchParams(search).get(PARAMETER);
  if (!value?.startsWith('/')) return fallback;
  let url: URL;
  try {
    url = new URL(value, window.location.origin);
  } catch {
    return fallback;
  }
  // "//example.com" is another site, also when it appears only after "/./" is resolved.
  if (url.origin !== window.location.origin || url.pathname.startsWith('//')) return fallback;
  return url.pathname + url.search + url.hash;
}
