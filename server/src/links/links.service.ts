import { Injectable } from '@nestjs/common';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class LinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  async list(bugKey: string, actor: AuthenticatedUser) {
    const bug = await this.resolveIssue(bugKey, actor);

    const rows = await this.prisma.issueLink.findMany({
      where: { bugId: bug.id },
      include: {
        story: { select: { number: true, title: true, status: true, project: { select: { key: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row) => ({
      storyKey: `${row.story.project.key}-${row.story.number}`,
      title: row.story.title,
      status: row.story.status,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async link(bugKey: string, storyKey: string, actor: AuthenticatedUser) {
    const bug = await this.resolveIssue(bugKey, actor, 'ISSUE_LINK');

    if (bug.type !== 'BUG') {
      throw problems.linkInvalid('Only a Bug may link to a Story.');
    }

    const story = await this.resolveIssue(storyKey, actor);

    if (story.projectId !== bug.projectId) {
      throw problems.linkInvalid('A bug may only link to a Story in the same project.');
    }
    if (story.type !== 'STORY') {
      throw problems.linkInvalid('A bug may only link to a Story.');
    }
    if (story.id === bug.id) {
      throw problems.linkInvalid('An issue cannot link to itself.');
    }

    const existing = await this.prisma.issueLink.findUnique({
      where: { bugId_storyId: { bugId: bug.id, storyId: story.id } },
    });
    if (existing) {
      return { bugKey, storyKey, createdAt: existing.createdAt.toISOString() };
    }

    const created = await this.prisma.issueLink.create({
      data: { bugId: bug.id, storyId: story.id, createdBy: actor.id },
    });

    return { bugKey, storyKey, createdAt: created.createdAt.toISOString() };
  }

  async unlink(bugKey: string, storyKey: string, actor: AuthenticatedUser) {
    const bug = await this.resolveIssue(bugKey, actor, 'ISSUE_LINK');
    const story = await this.resolveIssue(storyKey, actor);

    const existing = await this.prisma.issueLink.findUnique({
      where: { bugId_storyId: { bugId: bug.id, storyId: story.id } },
    });
    if (!existing) throw problems.notFound('That link does not exist.');

    await this.prisma.issueLink.delete({
      where: { bugId_storyId: { bugId: bug.id, storyId: story.id } },
    });
  }

  private async resolveIssue(
    issueKey: string,
    actor: AuthenticatedUser,
    permission?: 'ISSUE_LINK',
  ) {
    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const projectKey = match[1].toUpperCase();
    const project = permission
      ? await this.projects.requirePermission(
          projectKey,
          actor,
          permission,
          'Your role does not allow linking issues.',
        )
      : await this.projects.requireMembership(projectKey, actor);

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number: Number(match[2]) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    return issue;
  }
}
