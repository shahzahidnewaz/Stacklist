import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  PERMISSIONS,
} from './permissions.constants';
import { PermissionsService } from './permissions.service';
import { CreateRoleDto, UpdateRoleDto, UpdateSchemeDto } from './dto/permission.dto';

@ApiTags('roles')
@ApiBearerAuth()
@Controller('admin/roles')
export class RolesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List every project role with its default permissions' })
  async list() {
    const roles = await this.prisma.role.findMany({ orderBy: { name: 'asc' } });
    return {
      items: roles.map((role) => ({
        key: role.key,
        name: role.name,
        description: role.description,
        permissions: this.permissions.normalize(role.permissions),
        isSystem: role.isSystem,
        memberCount: 0,
      })),
      catalogue: PERMISSIONS.map((permission) => ({
        key: permission,
        label: PERMISSION_LABELS[permission],
      })),
      groups: PERMISSION_GROUPS.map((group) => ({
        label: group.label,
        permissions: group.permissions.map((permission) => ({
          key: permission,
          label: PERMISSION_LABELS[permission],
        })),
      })),
    };
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({ summary: 'Create a custom project role' })
  @ApiResponse({ status: 422, description: 'VALIDATION_FAILED when the key is taken or malformed' })
  async create(@Body() dto: CreateRoleDto) {
    const key = dto.key.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,49}$/.test(key)) {
      throw problems.unprocessable('The role key must start with a letter and use uppercase letters, digits or underscores.', {
        field: 'key',
      });
    }

    const existing = await this.prisma.role.findUnique({ where: { key } });
    if (existing) {
      throw problems.unprocessable(`A role with the key ${key} already exists.`, { field: 'key' });
    }

    const role = await this.prisma.role.create({
      data: {
        key,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        permissions: this.permissions.normalize(dto.permissions ?? []),
        isSystem: false,
      },
    });

    return {
      key: role.key,
      name: role.name,
      description: role.description,
      permissions: this.permissions.normalize(role.permissions),
      isSystem: role.isSystem,
      memberCount: 0,
    };
  }

  @Roles('ADMIN')
  @Patch(':key')
  @ApiOperation({ summary: 'Rename a role or change its default permissions' })
  async update(@Param('key') key: string, @Body() dto: UpdateRoleDto) {
    const role = await this.permissions.requireRoleByKey(key.trim().toUpperCase());

    const data: { name?: string; description?: string; permissions?: string[]; updatedAt: Date } = {
      updatedAt: new Date(),
    };
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.permissions !== undefined) data.permissions = this.permissions.normalize(dto.permissions);

    const updated = await this.prisma.role.update({ where: { id: role.id }, data });

    return {
      key: updated.key,
      name: updated.name,
      description: updated.description,
      permissions: this.permissions.normalize(updated.permissions),
      isSystem: updated.isSystem,
      memberCount: await this.permissions.memberCountForRole(updated.id),
    };
  }

  @Roles('ADMIN')
  @Delete(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a custom role that nobody holds' })
  async remove(@Param('key') key: string) {
    const role = await this.permissions.requireRoleByKey(key.trim().toUpperCase());

    if (role.isSystem) {
      throw problems.unprocessable('A built-in role cannot be deleted.', { field: 'key' });
    }

    const members = await this.permissions.memberCountForRole(role.id);
    if (members > 0) {
      throw problems.unprocessable(`${members} member(s) still hold this role. Reassign them first.`, {
        field: 'key',
        memberCount: members,
      });
    }

    await this.prisma.$transaction([
      this.prisma.projectRoleGrant.deleteMany({ where: { roleId: role.id } }),
      this.prisma.role.delete({ where: { id: role.id } }),
    ]);
  }
}

@ApiTags('permissions')
@ApiBearerAuth()
@Controller('projects/:key/permissions')
export class ProjectPermissionsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly permissions: PermissionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The permission scheme this project grants to each role' })
  async scheme(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    const project = await this.projects.requireMembership(key, actor);
    const scheme = await this.permissions.scheme(project.id);

    return {
      ...scheme,
      mine: this.projects.effectivePermissions(project, actor),
      catalogue: PERMISSIONS.map((permission) => ({
        key: permission,
        label: PERMISSION_LABELS[permission],
      })),
      groups: PERMISSION_GROUPS.map((group) => ({
        label: group.label,
        permissions: group.permissions.map((permission) => ({
          key: permission,
          label: PERMISSION_LABELS[permission],
        })),
      })),
    };
  }

  @Put()
  @ApiOperation({ summary: 'Override the permissions this project grants to some roles' })
  async updateScheme(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: UpdateSchemeDto,
  ) {
    const project = await this.projects.requireMembership(key, actor);
    this.projects.assertPermission(
      project,
      actor,
      'PERMISSION_MANAGE',
      'Only a project manager or an administrator may change the permission scheme.',
    );

    const scheme = await this.permissions.setScheme(
      project.id,
      dto.roles.map((entry) => ({
        roleKey: entry.roleKey.trim().toUpperCase(),
        permissions: entry.permissions,
      })),
    );

    return { ...scheme, mine: this.projects.effectivePermissions(project, actor) };
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Drop every override and return to the default role permissions' })
  async resetScheme(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    const project = await this.projects.requireMembership(key, actor);
    this.projects.assertPermission(
      project,
      actor,
      'PERMISSION_MANAGE',
      'Only a project manager or an administrator may change the permission scheme.',
    );

    const scheme = await this.permissions.resetScheme(project.id);
    return { ...scheme, mine: this.projects.effectivePermissions(project, actor) };
  }
}
