import { Injectable } from '@nestjs/common';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async listForUser(actor: AuthenticatedUser) {
    const rows = await this.prisma.organization.findMany({
      where: { members: { some: { userId: actor.id } } },
      orderBy: { name: 'asc' },
      include: {
        members: { select: { userId: true } },
        projects: {
          where: { members: { some: { userId: actor.id } } },
          orderBy: { key: 'asc' },
          select: {
            id: true,
            key: true,
            name: true,
            description: true,
            isArchived: true,
            managerId: true,
            members: { where: { userId: actor.id }, select: { role: true } },
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      name: row.name,
      memberCount: row.members.length,
      createdAt: row.createdAt.toISOString(),
      projects: row.projects.map((project) => ({
        id: project.id.toString(),
        key: project.key,
        name: project.name,
        description: project.description,
        isArchived: project.isArchived,
        myRole: project.members[0]?.role ?? 'MEMBER',
        isManager: project.managerId === actor.id,
      })),
    }));
  }

  async create(actor: AuthenticatedUser, name: string) {
    const trimmed = name?.trim() ?? '';
    if (!trimmed) throw problems.unprocessable('The name is required.', { field: 'name' });
    if (trimmed.length > 120) {
      throw problems.unprocessable('The name may be at most 120 characters.', { field: 'name' });
    }

    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({ data: { name: trimmed } });
      await tx.organizationMember.create({
        data: { organizationId: org.id, userId: actor.id, role: 'OWNER' },
      });
      return {
        id: org.id.toString(),
        name: org.name,
        memberCount: 1,
        createdAt: org.createdAt.toISOString(),
        projects: [],
      };
    });
  }

  async detail(id: string, actor: AuthenticatedUser) {
    const orgId = this.parseId(id);

    const org = await this.prisma.organization.findFirst({
      where: { id: orgId, members: { some: { userId: actor.id } } },
      include: {
        members: {
          orderBy: { joinedAt: 'asc' },
          include: { user: { select: { id: true, email: true, fullName: true, role: true } } },
        },
        projects: {
          where: { members: { some: { userId: actor.id } } },
          orderBy: { key: 'asc' },
          select: {
            id: true,
            key: true,
            name: true,
            description: true,
            isArchived: true,
            managerId: true,
            members: { where: { userId: actor.id }, select: { role: true } },
          },
        },
      },
    });
    if (!org) throw problems.notFound('No organization with that id.');

    const invitations = await this.prisma.invitation.findMany({
      where: { organizationId: org.id, status: 'PENDING' },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
        project: { select: { key: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      id: org.id.toString(),
      name: org.name,
      createdAt: org.createdAt.toISOString(),
      people: org.members.map((member) => ({
        id: member.user.id.toString(),
        email: member.user.email,
        fullName: member.user.fullName,
        systemRole: member.user.role,
        orgRole: member.role,
        joinedAt: member.joinedAt.toISOString(),
      })),
      projects: org.projects.map((project) => ({
        id: project.id.toString(),
        key: project.key,
        name: project.name,
        description: project.description,
        isArchived: project.isArchived,
        myRole: project.members[0]?.role ?? 'MEMBER',
        isManager: project.managerId === actor.id,
      })),
      invitations: invitations.map((row) => ({
        id: row.id.toString(),
        projectKey: row.project.key,
        projectName: row.project.name,
        role: row.role,
        needsApproval: row.needsApproval,
        createdAt: row.createdAt.toISOString(),
        person: {
          id: row.user.id.toString(),
          email: row.user.email,
          fullName: row.user.fullName,
        },
      })),
    };
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No organization with that id.');
    return BigInt(raw);
  }
}
