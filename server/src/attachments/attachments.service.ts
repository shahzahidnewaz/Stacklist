import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { UploadedFile as UploadedFileData } from '../common/uploaded-file';

const MAX_BYTES = 5 * 1024 * 1024;

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);

    const rows = await this.prisma.attachment.findMany({
      where: { issueId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        mimeType: true,
        size: true,
        createdAt: true,
        uploader: { select: { id: true, fullName: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      name: row.name,
      mimeType: row.mimeType,
      size: row.size,
      createdAt: row.createdAt.toISOString(),
      uploader: { id: row.uploader.id.toString(), fullName: row.uploader.fullName },
    }));
  }

  async upload(
    issueKey: string,
    actor: AuthenticatedUser,
    file: UploadedFileData | undefined,
  ) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    if (!file) throw problems.unprocessable('A file is required.', { field: 'file' });
    if (file.size > MAX_BYTES) throw problems.attachmentTooLarge();
    if (file.buffer.byteLength > MAX_BYTES) throw problems.attachmentTooLarge();

    const created = await this.prisma.attachment.create({
      data: {
        issueId,
        uploaderId: actor.id,
        name: file.originalname.slice(0, 255),
        mimeType: file.mimetype.slice(0, 120) || 'application/octet-stream',
        size: file.buffer.byteLength,
        data: file.buffer,
      },
      select: {
        id: true,
        name: true,
        mimeType: true,
        size: true,
        createdAt: true,
        uploader: { select: { id: true, fullName: true } },
      },
    });

    return {
      id: created.id.toString(),
      name: created.name,
      mimeType: created.mimeType,
      size: created.size,
      createdAt: created.createdAt.toISOString(),
      uploader: { id: created.uploader.id.toString(), fullName: created.uploader.fullName },
    };
  }

  async download(issueKey: string, actor: AuthenticatedUser, attachmentId: string) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (!/^\d+$/.test(attachmentId)) throw problems.notFound('No attachment with that id.');

    const row = await this.prisma.attachment.findFirst({
      where: { id: BigInt(attachmentId), issueId },
      select: { name: true, mimeType: true, data: true },
    });
    if (!row) throw problems.notFound('No attachment with that id.');

    return { name: row.name, mimeType: row.mimeType, data: row.data };
  }

  async remove(issueKey: string, actor: AuthenticatedUser, attachmentId: string) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);
    if (!/^\d+$/.test(attachmentId)) throw problems.notFound('No attachment with that id.');

    const row = await this.prisma.attachment.findFirst({
      where: { id: BigInt(attachmentId), issueId },
      select: { id: true, uploaderId: true },
    });
    if (!row) throw problems.notFound('No attachment with that id.');
    if (row.uploaderId !== actor.id) {
      throw problems.forbiddenRole('You can only delete your own attachment.');
    }

    await this.prisma.attachment.delete({ where: { id: row.id } });
  }
}
