import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class ChecklistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);

    const rows = await this.prisma.checklistItem.findMany({
      where: { issueId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => this.toResponse(row));
  }

  async create(issueKey: string, actor: AuthenticatedUser, text: string) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const trimmed = text?.trim() ?? '';
    if (!trimmed) throw problems.unprocessable('The item text is required.', { field: 'text' });
    if (trimmed.length > 255) {
      throw problems.unprocessable('An item may be at most 255 characters.', { field: 'text' });
    }

    const last = await this.prisma.checklistItem.findFirst({
      where: { issueId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const created = await this.prisma.checklistItem.create({
      data: { issueId, text: trimmed, position: (last?.position ?? -1) + 1 },
    });

    return this.toResponse(created);
  }

  async update(
    issueKey: string,
    actor: AuthenticatedUser,
    itemId: string,
    input: { text?: string; done?: boolean },
  ) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const item = await this.requireItem(issueId, itemId);

    const data: { text?: string; done?: boolean } = {};
    if (input.text !== undefined) {
      const trimmed = input.text.trim();
      if (!trimmed) throw problems.unprocessable('The item text is required.', { field: 'text' });
      if (trimmed.length > 255) {
        throw problems.unprocessable('An item may be at most 255 characters.', { field: 'text' });
      }
      data.text = trimmed;
    }
    if (input.done !== undefined) data.done = input.done;

    const updated = await this.prisma.checklistItem.update({ where: { id: item.id }, data });
    return this.toResponse(updated);
  }

  async remove(issueKey: string, actor: AuthenticatedUser, itemId: string) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const item = await this.requireItem(issueId, itemId);
    await this.prisma.checklistItem.delete({ where: { id: item.id } });
  }

  private async requireItem(issueId: bigint, itemId: string) {
    if (!/^\d+$/.test(itemId)) throw problems.notFound('No checklist item with that id.');

    const item = await this.prisma.checklistItem.findFirst({
      where: { id: BigInt(itemId), issueId },
    });
    if (!item) throw problems.notFound('No checklist item with that id.');
    return item;
  }

  private toResponse(item: {
    id: bigint;
    text: string;
    done: boolean;
    position: number;
    createdAt: Date;
  }) {
    return {
      id: item.id.toString(),
      text: item.text,
      done: item.done,
      position: item.position,
      createdAt: item.createdAt.toISOString(),
    };
  }
}
