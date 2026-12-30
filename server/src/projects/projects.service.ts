import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';

const KEY_PATTERN = /^[A-Z]{2,10}$/;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(actor: AuthenticatedUser, includeArchived: boolean, page: number, size: number) {
    const where: Prisma.ProjectWhereInput = {
      ...(includeArchived ? {} : { isArchived: false }),
      members: { some: { userId: actor.id } },
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        orderBy: { key: 'asc' },
        skip: (page - 1) * size,
        take: size,
        include: this.includeMembers(),
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toResponse(row, actor)),
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
  }

  async findByKeyForActor(key: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(key, actor);

    const row = await this.prisma.project.findUniqueOrThrow({
      where: { id: project.id },
      include: this.includeMembers(),
    });

    return this.toResponse(row, actor);
  }

  async create(actor: AuthenticatedUser, dto: CreateProjectDto) {
    const key = dto.key.trim().toUpperCase();

    if (!KEY_PATTERN.test(key)) {
      throw problems.unprocessable('The key must be 2-10 uppercase letters.', {
        field: 'key',
        errors: { key: 'must be 2-10 letters, with no digits or punctuation' },
      });
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (endDate.getTime() < startDate.getTime()) {
      throw problems.unprocessable('The end date must not be before the start date.', {
        field: 'endDate',
      });
    }

    const existing = await this.prisma.project.findFirst({ where: { key } });
    if (existing) throw problems.projectKeyTaken(key);

    if (!dto.organizationId) {
      throw problems.unprocessable('Choose an organization to create the project in.', {
        field: 'organizationId',
      });
    }

    const organizationId = await this.resolveOrganization(dto.organizationId, actor);

    try {
      const project = await this.prisma.$transaction(async (tx) => {
        const created = await tx.project.create({
          data: {
            key,
            name: dto.name.trim(),
            description: dto.description?.trim() ?? '',
            objectives: dto.objectives?.trim() ?? '',
            startDate,
            endDate,
            organizationId,
            managerId: actor.id,
          },
        });

        await tx.projectMember.create({
          data: { projectId: created.id, userId: actor.id, role: 'PM' },
        });

        return tx.project.findUniqueOrThrow({
          where: { id: created.id },
          include: this.includeMembers(),
        });
      });

      return this.toResponse(project, actor);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw problems.projectKeyTaken(key);
      }
      throw error;
    }
  }

  async update(key: string, actor: AuthenticatedUser, dto: UpdateProjectDto) {
    const project = await this.access.requirePm(key, actor);

    if (dto.key !== undefined && dto.key.trim().toUpperCase() !== project.key) {
      throw problems.fieldImmutable('key');
    }

    const data: Prisma.ProjectUncheckedUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.objectives !== undefined) data.objectives = dto.objectives.trim();
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate);
    if (dto.timezone !== undefined) data.timezone = dto.timezone;
    if (dto.isArchived !== undefined) {
      data.isArchived = dto.isArchived;
      data.archivedAt = dto.isArchived ? new Date() : null;
    }

    const row = await this.prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    const start = dto.startDate ? new Date(dto.startDate) : row.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : row.endDate;
    if (end.getTime() < start.getTime()) {
      throw problems.unprocessable('The end date must not be before the start date.', {
        field: 'endDate',
      });
    }

    const updated = await this.prisma.project.update({
      where: { id: project.id },
      data,
      include: this.includeMembers(),
    });

    return this.toResponse(updated, actor);
  }

  async remove(key: string, actor: AuthenticatedUser) {
    const project = await this.access.requirePm(key, actor);

    await this.prisma.project.update({
      where: { id: project.id },
      data: { isArchived: true, archivedAt: new Date() },
    });
  }

  async listMembers(key: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(key, actor);

    const rows = await this.prisma.projectMember.findMany({
      where: { projectId: project.id },
      orderBy: { addedAt: 'asc' },
      include: { user: { select: { id: true, email: true, fullName: true, role: true } } },
    });

    return rows.map((row) => this.toMemberResponse(row));
  }

  async addMember(key: string, actor: AuthenticatedUser, userId: string, role: 'PM' | 'MEMBER') {
    const project = await this.access.requirePm(key, actor);

    const target = this.parseId(userId);
    const user = await this.prisma.user.findUnique({ where: { id: target } });
    if (!user || !user.isActive) throw problems.notFound('No active user with that id.');

    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: target } },
      select: { userId: true },
    });
    if (existing) throw problems.unprocessable('That person is already on this project.', { field: 'userId' });

    const created = await this.prisma.projectMember.create({
      data: { projectId: project.id, userId: target, role },
      include: { user: { select: { id: true, email: true, fullName: true, role: true } } },
    });

    const orgMember = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: project.organizationId, userId: target } },
      select: { userId: true },
    });
    if (!orgMember) {
      await this.prisma.organizationMember.create({
        data: { organizationId: project.organizationId, userId: target, role: 'MEMBER' },
      });
    }

    return this.toMemberResponse(created);
  }

  async updateMember(key: string, actor: AuthenticatedUser, userId: string, role: 'PM' | 'MEMBER') {
    const project = await this.access.requirePm(key, actor);

    const target = this.parseId(userId);
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: target } },
      select: { userId: true },
    });
    if (!membership) throw problems.notFound('That user is not a member of this project.');

    const updated = await this.prisma.projectMember.update({
      where: { projectId_userId: { projectId: project.id, userId: target } },
      data: { role },
      include: { user: { select: { id: true, email: true, fullName: true, role: true } } },
    });

    return this.toMemberResponse(updated);
  }

  async removeMember(key: string, actor: AuthenticatedUser, userId: string) {
    const project = await this.access.requirePm(key, actor);

    const target = this.parseId(userId);

    if (target === project.managerId) {
      throw problems.unprocessable('The project manager cannot be removed from the project.', {
        field: 'userId',
      });
    }

    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: target } },
      select: { userId: true },
    });
    if (!membership) throw problems.notFound('That user is not a member of this project.');

    await this.prisma.$transaction([
      this.prisma.issue.updateMany({
        where: { projectId: project.id, assigneeId: target },
        data: { assigneeId: null },
      }),
      this.prisma.projectMember.delete({
        where: { projectId_userId: { projectId: project.id, userId: target } },
      }),
    ]);
  }

  async board(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const row = await this.prisma.project.findUniqueOrThrow({
      where: { id: project.id },
      select: { boardConfig: true },
    });

    return {
      config: row.boardConfig,
      myRole: project.role,
      isArchived: project.isArchived,
    };
  }

  async saveBoard(projectKey: string, actor: AuthenticatedUser, config: unknown) {
    const project = await this.access.requireMember(projectKey, actor);

    const updated = await this.prisma.project.update({
      where: { id: project.id },
      data: { boardConfig: (config ?? {}) as Prisma.InputJsonValue },
      select: { boardConfig: true },
    });

    return { config: updated.boardConfig };
  }

  private async resolveOrganization(id: string, actor: AuthenticatedUser): Promise<bigint> {
    if (!/^\d+$/.test(id)) throw problems.notFound('No organization with that id.');
    const organizationId = BigInt(id);

    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: actor.id } },
      select: { role: true },
    });
    if (membership?.role !== 'OWNER') {
      throw problems.forbiddenRole('Only an owner of this organization can start a project in it.');
    }
    return organizationId;
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No user with that id.');
    return BigInt(raw);
  }

  private includeMembers() {
    return {
      manager: { select: { id: true, email: true, fullName: true, role: true } },
      organization: { select: { id: true, name: true } },
      members: {
        orderBy: { addedAt: 'asc' as const },
        include: { user: { select: { id: true, email: true, fullName: true, role: true } } },
      },
    };
  }

  private toMemberResponse(member: {
    user: { id: bigint; email: string; fullName: string; role: string };
    role: string;
    addedAt: Date;
  }) {
    return {
      id: member.user.id.toString(),
      email: member.user.email,
      fullName: member.user.fullName,
      role: member.user.role,
      projectRole: member.role,
      addedAt: member.addedAt.toISOString(),
    };
  }

  private toResponse(
    project: {
      id: bigint;
      key: string;
      name: string;
      description: string;
      objectives: string;
      startDate: Date;
      endDate: Date;
      timezone: string;
      isArchived: boolean;
      nextIssueNumber: number;
      createdAt: Date;
      managerId: bigint;
      manager: { id: bigint; email: string; fullName: string; role: string };
      organization: { id: bigint; name: string };
      members: {
        userId: bigint;
        role: string;
        user: { id: bigint; email: string; fullName: string; role: string };
        addedAt: Date;
      }[];
    },
    actor: AuthenticatedUser,
  ) {
    const mine = project.members.find((member) => member.userId === actor.id);

    return {
      id: project.id.toString(),
      key: project.key,
      name: project.name,
      description: project.description,
      objectives: project.objectives,
      startDate: project.startDate.toISOString().slice(0, 10),
      endDate: project.endDate.toISOString().slice(0, 10),
      timezone: project.timezone,
      isArchived: project.isArchived,
      nextIssueNumber: project.nextIssueNumber,
      organization: { id: project.organization.id.toString(), name: project.organization.name },
      manager: {
        id: project.manager.id.toString(),
        email: project.manager.email,
        fullName: project.manager.fullName,
        role: project.manager.role,
        addedAt: project.createdAt.toISOString(),
      },
      members: project.members.map((member) => this.toMemberResponse(member)),
      myRole: mine?.role ?? null,
      createdAt: project.createdAt.toISOString(),
    };
  }
}

