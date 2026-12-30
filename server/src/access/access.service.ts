import { Injectable } from '@nestjs/common';
import type { ProjectRole } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

export interface ProjectAccess {
  id: bigint;
  key: string;
  name: string;
  isArchived: boolean;
  timezone: string;
  organizationId: bigint;
  managerId: bigint;
  role: ProjectRole | null;
}

const PROJECT_SELECT = {
  id: true,
  key: true,
  name: true,
  isArchived: true,
  timezone: true,
  organizationId: true,
  managerId: true,
} as const;

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireProject(key: string, actor: AuthenticatedUser): Promise<ProjectAccess> {
    const normalized = key.trim().toUpperCase();

    const project = await this.prisma.project.findFirst({
      where: { key: normalized },
      select: PROJECT_SELECT,
    });
    if (!project || project.isArchived) {
      throw problems.notFound(`No project with the key ${normalized}.`);
    }

    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: actor.id } },
      select: { role: true },
    });

    return { ...project, role: membership?.role ?? null };
  }

  async requireMember(key: string, actor: AuthenticatedUser): Promise<ProjectAccess> {
    const project = await this.requireProject(key, actor);
    if (!project.role) throw problems.notMember();
    return project;
  }

  async requirePm(key: string, actor: AuthenticatedUser): Promise<ProjectAccess> {
    const project = await this.requireMember(key, actor);
    if (project.role !== 'PM') throw problems.notPm();
    return project;
  }

  async requireIssueProject(
    issueKey: string,
    actor: AuthenticatedUser,
    options: { pmOnly?: boolean } = {},
  ): Promise<{ project: ProjectAccess; issueId: bigint }> {
    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const project = options.pmOnly
      ? await this.requirePm(match[1].toUpperCase(), actor)
      : await this.requireMember(match[1].toUpperCase(), actor);

    const issue = await this.prisma.issue.findUnique({
      where: { key: `${project.key}-${Number(match[2])}` },
      select: { id: true, deletedAt: true },
    });
    if (!issue || issue.deletedAt) throw problems.notFound(`No issue with the key ${issueKey}.`);

    return { project, issueId: issue.id };
  }

  async isPm(projectId: bigint, userId: bigint): Promise<boolean> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true },
    });
    return membership?.role === 'PM';
  }

  async isMember(projectId: bigint, userId: bigint): Promise<boolean> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true },
    });
    return membership !== null;
  }

  async memberIds(projectId: bigint): Promise<bigint[]> {
    const rows = await this.prisma.projectMember.findMany({
      where: { projectId },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }
}
