/**
 * Builds a link for an email from `AppConfig.appUrl`. Never use request headers, which could
 * point to another site.
 */
export function appLink(appUrl: string, path: string, token?: string): string {
  const url = new URL(path, appUrl);
  if (token) url.searchParams.set('token', token);
  return url.href;
}
