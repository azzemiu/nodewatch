import { AuthHeading } from './auth-heading';
import { AuthResult } from './auth-result';
import { MailSymbol } from './auth-symbol';

export const NO_LINK_TITLES = {
  invalid: 'This link doesn’t work',
  missing: 'Open the link in your email',
};

/** The start of a page whose link was rejected, or that was opened without one. */
export function NoLinkHeading({ status }: { status: 'invalid' | 'missing' }) {
  return status === 'invalid' ? (
    <>
      <AuthResult
        title={NO_LINK_TITLES.invalid}
        description="It has expired, was replaced by a newer one, or was used before."
      />
      <MailSymbol mark="problem" />
    </>
  ) : (
    // Not the answer to something the visitor did, so the focus stays.
    <>
      <AuthHeading
        title={NO_LINK_TITLES.missing}
        description="Reloading this page removes the link. Open it again, or request a new one."
      />
      <MailSymbol />
    </>
  );
}
