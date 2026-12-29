import { Mail } from 'lucide-react';
import { Link } from 'react-router';
import { useReceivedInvitations } from '@/features/invitations/use-received-invitations';
import { WORKSPACES_PATH } from '@/lib/workspaces/describe-workspace';

/** For people who already have a workspace and were invited to another one. */
export function InvitationsLink(props: { className: string; onClick: () => void }) {
  const { data } = useReceivedInvitations();
  if (!data || data.length === 0) return null;
  return (
    <Link to={WORKSPACES_PATH} {...props}>
      <Mail aria-hidden="true" className="size-4 text-brand" />
      {data.length === 1 ? '1 invitation' : `${data.length} invitations`}
    </Link>
  );
}
