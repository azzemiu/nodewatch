import { Injectable } from '@nestjs/common';
import type { DatabaseTransaction } from '@nodewatch/db';
import type { AssetEvent } from '@nodewatch/domain';
import type { UnassignedWork, WorkspaceRole } from '@nodewatch/shared';

interface EventContext {
  workspaceId: string;
  /** The account that caused the event. */
  actorId: string;
}

interface MemberEvent {
  /** The account whose membership has changed. */
  memberId: string;
}

interface InvitationEvent {
  invitationId: string;
}

interface AssetEventTarget {
  assetId: string;
}

export type RevocationReason = 'REQUESTED' | 'INVITER_LOST_PERMISSION' | 'WORKSPACE_DELETED';

/**
 * All events and what they record. Add only what explains the event later. Never add secrets,
 * email addresses, names of people or complete requests.
 */
type WorkspaceEvent = EventContext &
  (
    | { type: 'WORKSPACE_CREATED'; metadata: { name: string } }
    | { type: 'WORKSPACE_UPDATED'; metadata: { previousName: string; name: string } }
    | { type: 'WORKSPACE_DELETED'; metadata: Record<string, never> }
    /** The time of the deletion, which the workspace no longer knows. */
    | { type: 'WORKSPACE_RESTORED'; metadata: { deletedAt: string } }
    | (MemberEvent & {
        type: 'MEMBER_ROLE_CHANGED';
        metadata: { previousRole: WorkspaceRole; role: WorkspaceRole } & UnassignedWork;
      })
    | (MemberEvent & {
        type: 'MEMBER_REMOVED' | 'MEMBER_LEFT';
        metadata: { previousRole: WorkspaceRole } & UnassignedWork;
      })
    /** The actor is the previous owner and the member the new one. */
    | (MemberEvent & {
        type: 'OWNERSHIP_TRANSFERRED';
        metadata: { previousRole: WorkspaceRole; previousOwnerRole: WorkspaceRole };
      })
    /** The actor and the member are the same person, who accepted the invitation. */
    | (MemberEvent & {
        type: 'MEMBER_JOINED';
        metadata: { role: WorkspaceRole; invitationId: string };
      })
    /** The actor is the invited person for the last two. */
    | (InvitationEvent & {
        type:
          | 'INVITATION_CREATED'
          | 'INVITATION_RESENT'
          | 'INVITATION_ACCEPTED'
          | 'INVITATION_DECLINED';
        metadata: { role: WorkspaceRole };
      })
    /** Either by a person, or as a consequence of another change. */
    | (InvitationEvent & {
        type: 'INVITATION_REVOKED';
        metadata: { role: WorkspaceRole; reason: RevocationReason };
      })
    /** Defined together with the rules about who may see them. */
    | (AssetEventTarget & AssetEvent)
  );

function targetOf(event: WorkspaceEvent) {
  if ('memberId' in event) return { targetType: 'MEMBER', targetId: event.memberId } as const;
  if ('invitationId' in event) {
    return { targetType: 'INVITATION', targetId: event.invitationId } as const;
  }
  if ('assetId' in event) return { targetType: 'ASSET', targetId: event.assetId } as const;
  return { targetType: 'WORKSPACE', targetId: event.workspaceId } as const;
}

/** Writes the history of a workspace. It is part of the product, unlike the technical logs. */
@Injectable()
export class WorkspaceEventsService {
  /** Needs the transaction of the change, so that neither exists without the other. */
  async record(
    events: WorkspaceEvent | readonly WorkspaceEvent[],
    tx: DatabaseTransaction,
  ): Promise<void> {
    const data = [events].flat().map((event) => {
      const { workspaceId, actorId, type, metadata } = event;
      return { workspaceId, actorId, type, metadata: { ...metadata }, ...targetOf(event) };
    });
    if (data.length > 0) await tx.workspaceEvent.createMany({ data });
  }
}
