import type { WorkspacePermission, WorkspaceResponse } from '@nodewatch/shared';
import { Check } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { Panel } from '@/components/shared/app-page';
import { ROLE_NAMES } from '@/lib/workspaces/describe-workspace';
import { formatDay } from '@/lib/format-day';

/** Words for what the API reports. Which role has what is decided there. */
const ABILITIES: Record<WorkspacePermission, string> = {
  'workspace:view': 'See assets, incidents, tasks and members',
  'workspace:manage': 'Change the settings of the workspace',
  'members:manage': 'Invite, change and remove members',
  'members:view-emails': 'See the email addresses of members',
  'admins:manage': 'Appoint and remove admins',
  'assets:manage': 'Manage assets',
  'monitors:manage': 'Manage monitoring',
  'incidents:respond': 'Respond to incidents',
  'tasks:write': 'Create and change tasks',
  'comments:write': 'Write comments',
  'comments:moderate': 'Delete comments of others',
  'work:receive': 'Be responsible for tasks and assets',
  'ownership:transfer': 'Transfer the ownership',
  'workspace:delete': 'Delete the workspace',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="type-h3 mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-0.5 px-4 py-(--density-row) sm:grid-cols-[10rem_1fr] sm:gap-4">
    <dt className="type-small text-muted-foreground">{label}</dt>
    <dd className="type-small min-w-0 wrap-anywhere">{children}</dd>
  </div>
);

/** Everything the API knows about a workspace today. Nothing here is measured or invented. */
export function WorkspaceFacts({
  workspace: { role, permissions, createdAt },
}: {
  workspace: WorkspaceResponse;
}) {
  const abilities = Object.entries(ABILITIES).filter(([permission]) =>
    permissions.some((entry) => entry === permission),
  );
  return (
    <>
      <Section title="Details">
        <Panel>
          <dl className="divide-y">
            <Fact label="Your role">{ROLE_NAMES[role]}</Fact>
            <Fact label="Created">{formatDay(createdAt)}</Fact>
          </dl>
        </Panel>
      </Section>
      <Section title="What your role allows">
        <Panel className="px-4 py-(--density-row)">
          <ul className="type-small grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {abilities.map(([permission, text]) => (
              <li key={permission} className="flex items-start gap-2.5">
                <Check
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
                {text}
              </li>
            ))}
          </ul>
        </Panel>
        <p className="type-caption mt-3 text-muted-foreground">
          The pages for most of this are still being built. The navigation marks them as planned.
        </p>
      </Section>
    </>
  );
}
