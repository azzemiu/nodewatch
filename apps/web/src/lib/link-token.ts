/*
 * Links in emails carry a secret token, such as `/verify-email?token=…`. It is taken
 * out of the address before anything else can read, store or send it: the router, the history,
 * error reports, or a person who shares the address. After that it exists only in this module,
 * until it is used or the tab is closed. Never copy it into the state of a component.
 */

/** Pages that emails link to. */
const PATHS: readonly string[] = ['/verify-email', '/reset-password', '/invite'];

let taken: { path: string; token: string } | undefined;

/** Call this before the router starts, because the router keeps the address. */
export function takeLinkToken(): void {
  const { pathname, search } = window.location;
  const path = pathname.replace(/\/+$/, '');
  if (!PATHS.includes(path) || search === '') return;
  const token = new URLSearchParams(search).get('token');
  window.history.replaceState(null, '', path);
  taken = token ? { path, token } : undefined;
}

export function readLinkToken(path: string): string | undefined {
  return taken?.path === path ? taken.token : undefined;
}

/** Once the token has been used, or the API has rejected it. With a path, only the one of it. */
export function forgetLinkToken(path?: string): void {
  if (path === undefined || taken?.path === path) taken = undefined;
}
