import { Injectable } from '@nestjs/common';
import type { ProjectRole } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async listForUser(actor: AuthenticatedUser) {
    const rows = await this.prisma.invitation.findMany({
      where: { userId: actor.id, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: {
        project: { select: { key: true, name: true } },
        organization: { select: { id: true, name: true } },
        invitedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      projectKey: row.project.key,
      projectName: row.project.name,
      organizationId: row.organization.id.toString(),
      organizationName: row.organization.name,
      invitedBy: row.invitedBy.fullName,
      role: row.role,
      needsApproval: row.needsApproval,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async listForProject(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const rows = await this.prisma.invitation.findMany({
      where: { projectId: project.id, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
        invitedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      role: row.role,
      needsApproval: row.needsApproval,
      createdAt: row.createdAt.toISOString(),
      invitedBy: row.invitedBy.fullName,
      person: {
        id: row.user.id.toString(),
        email: row.user.email,
        fullName: row.user.fullName,
      },
    }));
  }

  async invite(projectKey: string, actor: AuthenticatedUser, email: string, role: ProjectRole) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const normalized = email?.trim().toLowerCase() ?? '';
    if (!normalized) throw problems.unprocessable('An email address is required.', { field: 'email' });

    const person = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (!person) {
      throw problems.notFound('No account uses that email address. Ask them to register first.');
    }

    const already = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: person.id } },
      select: { userId: true },
    });
    if (already) throw problems.unprocessable('That person is already on this project.', { field: 'email' });

    const pending = await this.prisma.invitation.findFirst({
      where: { projectId: project.id, userId: person.id, status: 'PENDING' },
      select: { id: true },
    });
    if (pending) throw problems.invitationAlreadyPending();

    const needsApproval = project.role !== 'PM';

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.invitation.create({
        data: {
          organizationId: project.organizationId,
          projectId: project.id,
          userId: person.id,
          invitedById: actor.id,
          role,
          needsApproval,
        },
      });

      await this.notifications.notify(tx, {
        userId: person.id,
        type: 'INVITATION',
        issueId: null,
        projectId: project.id,
        actorId: actor.id,
        message: `invited you to ${project.name} as ${role === 'PM' ? 'project manager' : 'member'}`,
        link: '/projects',
      });

      return row;
    });

    return { id: created.id.toString(), needsApproval, role: created.role };
  }

  async respond(actor: AuthenticatedUser, id: string, accept: boolean) {
    const invitationId = this.parseId(id);

    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, userId: actor.id, status: 'PENDING' },
      include: { project: { select: { id: true, key: true, name: true } } },
    });
    if (!invitation) throw problems.notFound('No pending invitation with that id.');

    if (accept && invitation.needsApproval) {
      throw problems.needsApproval();
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      if (!accept) {
        await tx.invitation.update({
          where: { id: invitation.id },
          data: { status: 'DECLINED', respondedAt: now },
        });
        return { status: 'DECLINED' as const, projectKey: invitation.project.key };
      }

      const existing = await tx.projectMember.findUnique({
        where: {
          projectId_userId: { projectId: invitation.projectId, userId: actor.id },
        },
        select: { userId: true },
      });

      if (!existing) {
        await tx.projectMember.create({
          data: { projectId: invitation.projectId, userId: actor.id, role: invitation.role },
        });
      }

      const orgMember = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: actor.id,
          },
        },
        select: { userId: true },
      });
      if (!orgMember) {
        await tx.organizationMember.create({
          data: { organizationId: invitation.organizationId, userId: actor.id, role: 'MEMBER' },
        });
      }

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED', respondedAt: now },
      });

      return { status: 'ACCEPTED' as const, projectKey: invitation.project.key };
    });
  }

  async approve(projectKey: string, actor: AuthenticatedUser, id: string) {
    const project = await this.access.requirePm(projectKey, actor);

    const invitationId = this.parseId(id);
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, projectId: project.id, status: 'PENDING' },
      select: { id: true, needsApproval: true },
    });
    if (!invitation) throw problems.notFound('No pending invitation with that id.');

    await this.prisma.invitation.update({
      where: { id: invitation.id },
      data: { needsApproval: false },
    });

    return { id: invitation.id.toString(), needsApproval: false };
  }

  async revoke(projectKey: string, actor: AuthenticatedUser, id: string) {
    const project = await this.access.requirePm(projectKey, actor);

    const invitationId = this.parseId(id);
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, projectId: project.id, status: 'PENDING' },
      select: { id: true },
    });
    if (!invitation) throw problems.notFound('No pending invitation with that id.');

    await this.prisma.invitation.delete({ where: { id: invitation.id } });
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No invitation with that id.');
    return BigInt(raw);
  }
}
