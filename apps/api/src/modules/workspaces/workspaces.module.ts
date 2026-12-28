import { Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module.js';
import { MailModule } from '../mail/mail.module.js';
import { WorkspaceAccessGuard } from './access/workspace-access.guard.js';
import { WorkspaceAccessService } from './access/workspace-access.service.js';
import { WorkspaceRoutesCheck } from './access/workspace-routes-check.js';
import { DeletedWorkspacesController } from './deleted-workspaces.controller.js';
import { InvitationCleanupService } from './invitations/invitation-cleanup.service.js';
import { InvitationDeliveryService } from './invitations/invitation-delivery.service.js';
import { InvitationsService } from './invitations/invitations.service.js';
import { ReceivedInvitationsController } from './invitations/received-invitations.controller.js';
import { ReceivedInvitationsService } from './invitations/received-invitations.service.js';
import { WorkspaceInvitationsController } from './invitations/workspace-invitations.controller.js';
import { MemberDirectoryService } from './members/member-directory.service.js';
import { MembersController } from './members/members.controller.js';
import { MembersService } from './members/members.service.js';
import { WorkspaceEventsService } from './workspace-events.service.js';
import { WorkspaceRecoveryService } from './workspace-recovery.service.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesService } from './workspaces.service.js';

/** Import it after `AuthModule`, whose guard has to run first. */
@Module({
  imports: [AuthModule, DiscoveryModule, MailModule],
  controllers: [
    WorkspacesController,
    MembersController,
    WorkspaceInvitationsController,
    ReceivedInvitationsController,
    DeletedWorkspacesController,
  ],
  providers: [
    WorkspacesService,
    WorkspaceRecoveryService,
    MemberDirectoryService,
    MembersService,
    InvitationsService,
    ReceivedInvitationsService,
    InvitationDeliveryService,
    InvitationCleanupService,
    WorkspaceEventsService,
    WorkspaceAccessService,
    WorkspaceRoutesCheck,
    // Applies to the whole application, so features cannot forget it.
    { provide: APP_GUARD, useClass: WorkspaceAccessGuard },
  ],
  exports: [WorkspaceAccessService, WorkspaceEventsService],
})
export class WorkspacesModule {}
