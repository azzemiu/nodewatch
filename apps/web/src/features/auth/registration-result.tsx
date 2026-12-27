import { LogIn, MailCheck, MailQuestionMark } from 'lucide-react';
import { Address, RequestResult, type RequestResultProps } from './request-result';

type RegistrationResultProps = Omit<
  RequestResultProps,
  'description' | 'notes' | 'nextLabel' | 'resend'
>;

/**
 * What follows an accepted registration. The API gives the same answer for new and for known
 * addresses, so nothing here may say that an account was created or an email was sent.
 */
export function RegistrationResult(props: RegistrationResultProps) {
  return (
    <RequestResult
      {...props}
      description="Your request was received."
      nextLabel="Go to sign in"
      notes={[
        {
          key: 'link',
          Icon: MailCheck,
          text: (
            <>
              If <Address email={props.email} /> can be registered, we’ll send a link there. Open it
              to verify the address.
            </>
          ),
        },
        {
          key: 'nothing',
          Icon: MailQuestionMark,
          text: 'Nothing after a few minutes? Look in your spam folder. If you already have an account, you won’t get an email.',
        },
        {
          key: 'sign-in',
          Icon: LogIn,
          text: 'You can sign in before you verify your address.',
        },
      ]}
    />
  );
}
