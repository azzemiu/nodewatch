import type { MemberResponse } from '@nodewatch/shared';
import { Ellipsis } from 'lucide-react';
import { Face } from '@/components/shared/face';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDay } from '@/lib/format-day';
import { cn } from '@/lib/utils';
import { fullName, ROLE_NAMES } from '@/lib/workspaces/describe-workspace';

/** What can be done with a member. The page opens the dialogs. */
export interface MemberActions {
  onOpen: (member: MemberResponse) => void;
  onChangeRole: (member: MemberResponse) => void;
  onRemove: (member: MemberResponse) => void;
  onLeave: () => void;
}

export interface MemberRights {
  isSelf: boolean;
  /** Whether the user may change the role of this member and remove them. */
  isManaged: boolean;
}

interface MemberTableProps extends MemberActions {
  members: MemberResponse[];
  rightsOf: (member: MemberResponse) => MemberRights;
  /** The user may see addresses. Without it, there is no column for them. */
  hasEmails: boolean;
  /** The rows belong to an earlier search. */
  isOutdated: boolean;
}

// What does not fit moves below the name, so that no table scrolls sideways.
const EMAIL = 'hidden @3xl:table-cell';
const ROLE = 'hidden @lg:table-cell';
const JOINED = 'hidden @xl:table-cell';

/** The members of a workspace. The name opens the details, and the menu has the actions. */
export function MemberTable({
  members,
  rightsOf,
  hasEmails,
  isOutdated,
  ...actions
}: MemberTableProps) {
  return (
    <div className="@container">
      <Table
        aria-label="Members"
        aria-busy={isOutdated}
        className={cn('table-fixed transition-opacity', isOutdated && 'opacity-60')}
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4">Name</TableHead>
            {hasEmails && <TableHead className={cn(EMAIL, 'w-[34%]')}>Email</TableHead>}
            <TableHead className={cn(ROLE, 'w-20')}>Role</TableHead>
            <TableHead className={cn(JOINED, 'w-38')}>Joined</TableHead>
            <TableHead className="w-14">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <Row
              key={member.userId}
              member={member}
              hasEmails={hasEmails}
              {...rightsOf(member)}
              {...actions}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Row({
  member,
  hasEmails,
  isSelf,
  isManaged,
  ...actions
}: { member: MemberResponse; hasEmails: boolean } & MemberRights & MemberActions) {
  const name = fullName(member);
  return (
    <TableRow>
      <TableCell className="py-(--density-row) pl-4 whitespace-normal">
        {/* With large text on a phone, the name moves below the face instead of vanishing. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          <Face person={member} />
          <div className="min-w-0 flex-1 basis-24">
            <button
              type="button"
              // The page returns the focus to this button when the details close.
              data-member={member.userId}
              onClick={() => actions.onOpen(member)}
              className="block max-w-full truncate rounded-sm text-left font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              {name}
              {isSelf && <span className="font-normal text-muted-foreground"> (you)</span>}
            </button>
            <p className="type-caption truncate text-muted-foreground @lg:hidden">
              {ROLE_NAMES[member.role]}
            </p>
            {hasEmails && member.email !== null && (
              <p className="type-caption truncate text-muted-foreground @3xl:hidden">
                {member.email}
              </p>
            )}
          </div>
        </div>
      </TableCell>
      {hasEmails && (
        <TableCell className={cn(EMAIL, 'truncate text-muted-foreground')}>
          {member.email}
        </TableCell>
      )}
      <TableCell className={ROLE}>{ROLE_NAMES[member.role]}</TableCell>
      <TableCell className={cn(JOINED, 'text-muted-foreground tabular-nums')}>
        {formatDay(member.joinedAt)}
      </TableCell>
      <TableCell className="px-1.5 text-right">
        <MemberMenu
          member={member}
          name={name}
          isSelf={isSelf}
          isManaged={isManaged}
          {...actions}
        />
      </TableCell>
    </TableRow>
  );
}

function MemberMenu({
  member,
  name,
  isSelf,
  isManaged,
  onOpen,
  onChangeRole,
  onRemove,
  onLeave,
}: { member: MemberResponse; name: string } & MemberRights & MemberActions) {
  // Without an action, the name is enough to open the details.
  if (!isSelf && !isManaged) return null;
  const item = 'pointer-coarse:min-h-11';
  return (
    // Not modal, so that one click outside is enough to go on.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={isSelf ? 'Actions for you' : `Actions for ${name}`}
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className={item} onSelect={() => onOpen(member)}>
          Open details
        </DropdownMenuItem>
        {isManaged && (
          <>
            <DropdownMenuItem className={item} onSelect={() => onChangeRole(member)}>
              Change role
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              className={item}
              onSelect={() => onRemove(member)}
            >
              Remove from workspace
            </DropdownMenuItem>
          </>
        )}
        {isSelf && (
          <DropdownMenuItem variant="destructive" className={item} onSelect={onLeave}>
            Leave workspace
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
