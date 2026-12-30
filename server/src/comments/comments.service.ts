import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { ActivityService } from '../activity/activity.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { mentionedMessage, NotificationsService } from '../notifications/notifications.service';
import { findMentions } from '../chat/chat-text';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_BODY = 5000;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);

    const rows = await this.prisma.comment.findMany({
      where: { issueId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { author: { select: { id: true, fullName: true, email: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async create(issueKey: string, actor: AuthenticatedUser, body: string) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const text = this.requireBody(body);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      select: { id: true, key: true, title: true },
    });

    const members = await this.prisma.projectMember.findMany({
      where: { projectId: project.id },
      select: { userId: true, user: { select: { fullName: true } } },
    });

    const mentioned = findMentions(
      text,
      members.map((row) => ({ id: row.userId, name: row.user.fullName })),
    );

    const comment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.comment.create({
        data: { issueId: issue.id, authorId: actor.id, body: text },
        include: { author: { select: { id: true, fullName: true, email: true } } },
      });

      await tx.activity.create({
        data: ActivityService.entry({
          projectId: project.id,
          issueId: issue.id,
          entityType: 'ISSUE',
          entityId: issue.id,
          actorId: actor.id,
          action: 'COMMENTED',
          newValue: text,
        }),
      });

      if (mentioned.length > 0) {
        await this.notifications.notify(
          tx,
          ...mentioned.map((person) => ({
            userId: person.id,
            type: 'MENTIONED' as const,
            issueId: issue.id,
            actorId: actor.id,
            message: mentionedMessage(issue.key, issue.title),
          })),
        );
      }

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

    const text = this.requireBody(body);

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
        data: ActivityService.entry({
          projectId: comment.issue.projectId,
          issueId: comment.issueId,
          entityType: 'ISSUE',
          entityId: comment.issueId,
          actorId: actor.id,
          action: 'COMMENT_EDITED',
          field: 'body',
          oldValue: comment.body,
          newValue: text,
        }),
      });

      return result;
    });

    return this.toResponse(updated);
  }

  private requireBody(body: string): string {
    const text = body?.trim() ?? '';
    if (text.length === 0) {
      throw problems.unprocessable('The comment body is required.', { field: 'body' });
    }
    if (text.length > MAX_BODY) {
      throw problems.unprocessable(`A comment may be at most ${MAX_BODY} characters.`, {
        field: 'body',
      });
    }
    return text;
  }

  private async requireComment(commentId: string, actor: AuthenticatedUser) {
    if (!/^\d+$/.test(commentId)) throw problems.notFound('No comment with that id.');

    const comment = await this.prisma.comment.findUnique({
      where: { id: BigInt(commentId) },
      include: {
        issue: { select: { id: true, projectId: true, project: { select: { key: true } } } },
      },
    });
    if (!comment) throw problems.notFound('No comment with that id.');

    await this.access.requireMember(comment.issue.project.key, actor);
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
