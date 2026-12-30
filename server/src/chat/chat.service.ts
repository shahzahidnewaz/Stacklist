import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';
import { cleanMentions, snippet, type Person } from './chat-text';

export interface ChatMessageJson {
  id: string;
  body: string;
  author: { id: string; name: string };
  mentionIds: string[];
  createdAt: string;
  edited: boolean;
}

export interface ChatThread extends ChatMessageJson {
  replies: ChatMessageJson[];
}

const AUTHOR = { select: { id: true, fullName: true } } as const;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(projectId: bigint, viewerId: bigint, limit = 50): Promise<ChatThread[]> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { projectId, parentId: null, ...this.visibleTo(viewerId) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit,
      include: {
        author: AUTHOR,
        replies: {
          where: this.visibleTo(viewerId),
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: { author: AUTHOR },
        },
      },
    });

    return rows.map((row) => ({
      ...this.toJson(row),
      replies: row.replies.map((reply) => this.toJson(reply)),
    }));
  }

  async post(
    project: { id: bigint; key: string },
    user: { id: bigint },
    input: { body: string; mentionIds: string[]; parentId?: string },
  ): Promise<ChatMessageJson> {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId: project.id },
      select: { userId: true, user: { select: { fullName: true } } },
    });

    const people: Person[] = members.map((row) => ({ id: row.userId, name: row.user.fullName }));
    let mentionIds = cleanMentions(people, input.mentionIds ?? []);

    return this.prisma.$transaction(async (tx) => {
      let parent: { id: bigint; authorId: bigint; mentionIds: bigint[] } | null = null;

      if (input.parentId) {
        const found = await tx.chatMessage.findFirst({
          where: {
            id: BigInt(input.parentId),
            projectId: project.id,
            ...this.visibleTo(user.id),
          },
          select: { id: true, authorId: true, parentId: true, mentionIds: true },
        });
        if (!found) throw problems.notFound('That message does not exist.');

        if (found.parentId) {
          parent = await tx.chatMessage.findUnique({
            where: { id: found.parentId },
            select: { id: true, authorId: true, mentionIds: true },
          });
        } else {
          parent = { id: found.id, authorId: found.authorId, mentionIds: found.mentionIds };
        }

        if (parent && parent.authorId !== user.id) mentionIds = [parent.authorId];
        else if (parent && mentionIds.length === 0) mentionIds = parent.mentionIds;
      }

      const message = await tx.chatMessage.create({
        data: {
          projectId: project.id,
          authorId: user.id,
          parentId: parent?.id ?? null,
          body: input.body,
          mentionIds,
        },
        include: { author: AUTHOR },
      });

      const link = `/projects/${project.key}/team`;
      const text = snippet(input.body, 300);
      const told = new Set<string>();
      const entries: Parameters<NotificationsService['notify']>[1][] = [];

      if (parent && parent.authorId !== user.id) {
        told.add(parent.authorId.toString());
        entries.push({
          userId: parent.authorId,
          type: 'CHAT_REPLY',
          issueId: null,
          projectId: project.id,
          actorId: user.id,
          message: `replied to your message in team chat: ${text}`,
          link,
        });
      }

      for (const id of mentionIds) {
        const key = id.toString();
        if (told.has(key)) continue;
        told.add(key);
        entries.push({
          userId: id,
          type: 'CHAT_MENTION',
          issueId: null,
          projectId: project.id,
          actorId: user.id,
          message: `mentioned you in team chat: ${text}`,
          link,
        });
      }

      if (!parent && mentionIds.length === 0) {
        for (const person of people) {
          if (person.id === user.id) continue;
          entries.push({
            userId: person.id,
            type: 'CHAT_MENTION',
            issueId: null,
            projectId: project.id,
            actorId: user.id,
            message: `wrote to everyone in team chat: ${text}`,
            link,
          });
        }
      }

      await this.notifications.notify(tx, ...entries);
      return this.toJson(message);
    });
  }

  async edit(projectId: bigint, userId: bigint, id: string, body: string) {
    const message = await this.findMessage(id, projectId);
    if (message.authorId !== userId) throw problems.notAuthor('Only the author can edit a message.');

    if (body !== message.body) {
      await this.prisma.chatMessage.update({
        where: { id: message.id },
        data: { body, editedAt: new Date() },
      });
    }
    return { id: message.id.toString() };
  }

  async remove(projectId: bigint, userId: bigint, isPm: boolean, id: string) {
    const message = await this.findMessage(id, projectId);
    if (message.authorId !== userId && !isPm) {
      throw problems.forbiddenRole('You can only delete your own message.');
    }

    await this.prisma.$transaction([
      this.prisma.chatMessage.deleteMany({ where: { parentId: message.id } }),
      this.prisma.chatMessage.delete({ where: { id: message.id } }),
    ]);
    return { id: message.id.toString() };
  }

  async takeUnread(userId: bigint, projectId: bigint): Promise<Date | null> {
    return this.notifications.takeUnreadChat(userId, projectId);
  }

  private visibleTo(userId: bigint): Prisma.ChatMessageWhereInput {
    return {
      OR: [
        { authorId: userId },
        { mentionIds: { has: userId } },
        { mentionIds: { isEmpty: true } },
      ],
    };
  }

  private async findMessage(id: string, projectId: bigint) {
    if (!/^\d+$/.test(id)) throw problems.notFound('That message does not exist.');

    const message = await this.prisma.chatMessage.findFirst({
      where: { id: BigInt(id), projectId },
      select: { id: true, authorId: true, body: true },
    });
    if (!message) throw problems.notFound('That message does not exist.');
    return message;
  }

  private toJson(row: {
    id: bigint;
    body: string;
    author: { id: bigint; fullName: string };
    mentionIds: bigint[];
    createdAt: Date;
    editedAt: Date | null;
  }): ChatMessageJson {
    return {
      id: row.id.toString(),
      body: row.body,
      author: { id: row.author.id.toString(), name: row.author.fullName },
      mentionIds: row.mentionIds.map((id) => id.toString()),
      createdAt: row.createdAt.toISOString(),
      edited: row.editedAt !== null,
    };
  }
}
