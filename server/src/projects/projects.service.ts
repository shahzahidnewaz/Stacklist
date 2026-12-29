import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { AddMemberDto, CreateProjectDto, UpdateMemberDto, UpdateProjectDto } from './dto/project.dto';

const KEY_PATTERN = /^[A-Z]{2,10}$/;

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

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
      items: rows.map((row) => this.toResponse(row)),
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
  }

  async findByKeyForActor(key: string, actor: AuthenticatedUser) {
    const project = await this.requireMembership(key, actor);
    return this.toResponse(project);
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
            managerId: actor.id,
          },
        });

        await tx.projectMember.create({ data: { projectId: created.id, userId: actor.id } });

        return tx.project.findUniqueOrThrow({
          where: { id: created.id },
          include: this.includeMembers(),
        });
      });

      return this.toResponse(project);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw problems.projectKeyTaken(key);
      }
      throw error;
    }
  }

  async update(key: string, actor: AuthenticatedUser, dto: UpdateProjectDto) {
    const project = await this.requireMembership(key, actor);
    this.assertCanManage(actor);

    if (dto.key !== undefined && dto.key.trim().toUpperCase() !== project.key) {
      throw problems.fieldImmutable('key');
    }

    const data: Prisma.ProjectUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.objectives !== undefined) data.objectives = dto.objectives.trim();
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate);
    if (dto.isArchived !== undefined) data.isArchived = dto.isArchived;

    const start = dto.startDate ? new Date(dto.startDate) : project.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : project.endDate;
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

    return this.toResponse(updated);
  }

  async listMembers(key: string, actor: AuthenticatedUser) {
    const project = await this.requireMembership(key, actor);
    return project.members.map((member) => this.toMemberResponse(member));
  }

  async addMember(key: string, actor: AuthenticatedUser, dto: AddMemberDto) {
    const project = await this.requireMembership(key, actor);
    this.assertCanManage(actor);

    const user = await this.prisma.user.findUnique({ where: { id: this.parseId(dto.userId) } });
    if (!user || !user.isActive) throw problems.notFound('No active user with that id.');

    const memberFunction = dto.function ?? 'DEVELOPER';

    const already = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: user.id } },
    });

    if (already) {
      const updated = await this.prisma.projectMember.update({
        where: { projectId_userId: { projectId: project.id, userId: user.id } },
        data: { function: memberFunction },
        include: { user: true },
      });
      return this.toMemberResponse(updated);
    }

    const created = await this.prisma.projectMember.create({
      data: { projectId: project.id, userId: user.id, function: memberFunction },
      include: { user: true },
    });

    return this.toMemberResponse(created);
  }

  async updateMember(key: string, actor: AuthenticatedUser, targetUserId: string, dto: UpdateMemberDto) {
    const project = await this.requireMembership(key, actor);
    this.assertCanManage(actor);

    const userId = this.parseId(targetUserId);
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId } },
    });
    if (!membership) throw problems.notFound('That user is not a member of this project.');

    const updated = await this.prisma.projectMember.update({
      where: { projectId_userId: { projectId: project.id, userId } },
      data: { function: dto.function },
      include: { user: true },
    });

    return this.toMemberResponse(updated);
  }

  /** The caller's function in a project, used by workflow rules. */
  async memberFunction(projectId: bigint, userId: bigint): Promise<'DEVELOPER' | 'QA' | null> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { function: true },
    });
    return membership?.function ?? null;
  }

  async removeMember(key: string, actor: AuthenticatedUser, targetUserId: string) {
    const project = await this.requireMembership(key, actor);
    this.assertCanManage(actor);

    const userId = this.parseId(targetUserId);

    if (userId === project.managerId) {
      throw problems.unprocessable('The project manager cannot be removed from the project.', {
        field: 'userId',
      });
    }

    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId } },
    });
    if (!membership) throw problems.notFound('That user is not a member of this project.');

    await this.prisma.$transaction([
      this.prisma.issue.updateMany({
        where: { projectId: project.id, assigneeId: userId },
        data: { assigneeId: null },
      }),
      this.prisma.projectMember.delete({
        where: { projectId_userId: { projectId: project.id, userId } },
      }),
    ]);
  }

  async requireMembership(key: string, actor: AuthenticatedUser) {
    const normalized = key.trim().toUpperCase();

    const project = await this.prisma.project.findFirst({
      where: { key: normalized },
      include: this.includeMembers(),
    });

    if (!project || !project.members.some((member) => member.userId === actor.id)) {
      throw problems.notFound(`No project with the key ${normalized}.`);
    }

    return project;
  }

  async requireManager(key: string, actor: AuthenticatedUser) {
    const project = await this.requireMembership(key, actor);
    this.assertCanManage(actor);
    return project;
  }

  private assertCanManage(actor: AuthenticatedUser): void {
    if (actor.role !== 'ADMIN' && actor.role !== 'PROJECT_MANAGER') {
      throw problems.forbiddenRole('Only a project manager or an administrator may do this.');
    }
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No user with that id.');
    return BigInt(raw);
  }

  private includeMembers() {
    return {
      manager: { select: { id: true, email: true, fullName: true, role: true } },
      members: {
        orderBy: { addedAt: 'asc' as const },
        include: {
          user: { select: { id: true, email: true, fullName: true, role: true } },
        },
      },
    };
  }

  private toMemberResponse(member: {
    user: { id: bigint; email: string; fullName: string; role: string };
    function?: 'DEVELOPER' | 'QA';
    addedAt: Date;
  }) {
    return {
      id: member.user.id.toString(),
      email: member.user.email,
      fullName: member.user.fullName,
      role: member.user.role,
      function: member.function ?? 'DEVELOPER',
      addedAt: member.addedAt.toISOString(),
    };
  }

  private toResponse(project: {
    id: bigint;
    key: string;
    name: string;
    description: string;
    objectives: string;
    startDate: Date;
    endDate: Date;
    isArchived: boolean;
    nextIssueNumber: number;
    createdAt: Date;
    managerId: bigint;
    manager: { id: bigint; email: string; fullName: string; role: string };
    members: {
      user: { id: bigint; email: string; fullName: string; role: string };
      function?: 'DEVELOPER' | 'QA';
      addedAt: Date;
    }[];
  }) {
    return {
      id: project.id.toString(),
      key: project.key,
      name: project.name,
      description: project.description,
      objectives: project.objectives,
      startDate: project.startDate.toISOString().slice(0, 10),
      endDate: project.endDate.toISOString().slice(0, 10),
      isArchived: project.isArchived,
      nextIssueNumber: project.nextIssueNumber,
      manager: {
        id: project.manager.id.toString(),
        email: project.manager.email,
        fullName: project.manager.fullName,
        role: project.manager.role,
        addedAt: project.createdAt.toISOString(),
      },
      members: project.members.map((member) => this.toMemberResponse(member)),
      createdAt: project.createdAt.toISOString(),
    };
  }
}
