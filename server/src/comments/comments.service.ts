import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const EDIT_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  async list(issueKey: string, actor: AuthenticatedUser) {
    const issue = await this.resolveIssue(issueKey, actor);

    const rows = await this.prisma.comment.findMany({
      where: { issueId: issue.id },
      orderBy: { createdAt: 'asc' },
      include: { author: { select: { id: true, fullName: true, email: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async create(issueKey: string, actor: AuthenticatedUser, body: string) {
    const issue = await this.resolveIssue(issueKey, actor, 'COMMENT_CREATE');

    const text = body?.trim() ?? '';
    if (text.length === 0) {
      throw problems.unprocessable('The comment body is required.', { field: 'body' });
    }
    if (text.length > 5000) {
      throw problems.unprocessable('A comment may be at most 5000 characters.', { field: 'body' });
    }

    const comment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.comment.create({
        data: { issueId: issue.id, authorId: actor.id, body: text },
        include: { author: { select: { id: true, fullName: true, email: true } } },
      });

      await tx.activity.create({
        data: {
          projectId: issue.projectId,
          entityType: 'COMMENT',
          entityId: created.id,
          actorId: actor.id,
          action: 'COMMENTED',
          newValue: text,
        },
      });

      return created;
    });

    return this.toResponse(comment);
  }


  async update(commentId: string, actor: AuthenticatedUser, body: string) {
    const comment = await this.requireComment(commentId, actor);

    if (comment.authorId !== actor.id) {
      throw problems.notAuthor('Only the author may edit this comment.');
    }

    if (Date.now() - comment.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw problems.commentEditWindowExpired();
    }

    const text = body?.trim() ?? '';
    if (text.length === 0) {
      throw problems.unprocessable('The comment body is required.', { field: 'body' });
    }
    if (text.length > 5000) {
      throw problems.unprocessable('A comment may be at most 5000 characters.', { field: 'body' });
    }
    if (text === comment.body) {
      const unchanged = await this.prisma.comment.findUniqueOrThrow({
        where: { id: comment.id },
        include: { author: { select: { id: true, fullName: true, email: true } } },
      });
      return this.toResponse(unchanged);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.comment.update({
        where: { id: comment.id },
        data: { body: text, editedAt: new Date() },
        include: { author: { select: { id: true, fullName: true, email: true } } },
      });

      await tx.activity.create({
        data: {
          projectId: comment.issue.projectId,
          entityType: 'COMMENT',
          entityId: comment.id,
          actorId: actor.id,
          action: 'COMMENT_EDITED',
          field: 'body',
          oldValue: comment.body,
          newValue: text,
        },
      });

      return result;
    });

    return this.toResponse(updated);
  }

  private async resolveIssue(
    issueKey: string,
    actor: AuthenticatedUser,
    permission?: 'COMMENT_CREATE',
  ) {
    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const projectKey = match[1].toUpperCase();
    const project = permission
      ? await this.projects.requirePermission(
          projectKey,
          actor,
          permission,
          'Your role does not allow commenting on issues.',
        )
      : await this.projects.requireMembership(projectKey, actor);

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number: Number(match[2]) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    if (project.isArchived) throw problems.projectArchived();

    return issue;
  }

  private async requireComment(commentId: string, actor: AuthenticatedUser) {
    if (!/^\d+$/.test(commentId)) throw problems.notFound('No comment with that id.');
    const id = BigInt(commentId);

    const comment = await this.prisma.comment.findUnique({
      where: { id },
      include: { issue: { select: { projectId: true, project: { select: { key: true } } } } },
    });
    if (!comment) throw problems.notFound('No comment with that id.');

    await this.projects.requireMembership(comment.issue.project.key, actor);
    return comment;
  }

  private toResponse(comment: {
    id: bigint;
    body: string;
    createdAt: Date;
    editedAt: Date | null;
    author: { id: bigint; fullName: string; email: string };
  }) {
    return {
      id: comment.id.toString(),
      body: comment.body,
      author: {
        id: comment.author.id.toString(),
        fullName: comment.author.fullName,
        email: comment.author.email,
      },
      createdAt: comment.createdAt.toISOString(),
      editedAt: comment.editedAt ? comment.editedAt.toISOString() : null,
      isEdited: comment.editedAt !== null,
    };
  }
}

export type CommentWithAuthor = Prisma.CommentGetPayload<{
  include: { author: { select: { id: true; fullName: true; email: true } } };
}>;
