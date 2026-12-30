import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import {
  DEFAULT_MEMBER_ROLE,
  DEFAULT_ROLE_KEYS,
  isPermission,
  type Permission,
} from './permissions.constants';

export interface ResolvedRole {
  key: string;
  name: string;
  permissions: Permission[];
  customized: boolean;
}

export interface PermissionScheme {
  roles: ResolvedRole[];
}

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async effectivePermissions(projectId: bigint, userId: bigint): Promise<Permission[]> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { roleId: true },
    });
    if (!membership) return [];

    const role = await this.prisma.role.findUnique({
      where: { id: membership.roleId },
      select: { id: true, permissions: true },
    });
    if (!role) return [];

    const grant = await this.prisma.projectRoleGrant.findUnique({
      where: { projectId_roleId: { projectId, roleId: role.id } },
      select: { permissions: true },
    });

    return this.normalize(grant ? grant.permissions : role.permissions);
  }

  async hasPermission(projectId: bigint, userId: bigint, permission: Permission): Promise<boolean> {
    const permissions = await this.effectivePermissions(projectId, userId);
    return permissions.includes(permission);
  }

  async assertPermission(
    projectId: bigint,
    actor: AuthenticatedUser,
    permission: Permission,
    detail: string,
  ): Promise<void> {
    if (actor.role === 'ADMIN') return;

    const allowed = await this.hasPermission(projectId, actor.id, permission);
    if (!allowed) throw problems.forbiddenRole(detail);
  }

  async scheme(projectId: bigint): Promise<PermissionScheme> {
    const [roles, grants] = await this.prisma.$transaction([
      this.prisma.role.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.projectRoleGrant.findMany({ where: { projectId } }),
    ]);

    const byRole = new Map(grants.map((grant) => [grant.roleId.toString(), grant.permissions]));

    return {
      roles: roles.map((role) => {
        const override = byRole.get(role.id.toString());
        return {
          key: role.key,
          name: role.name,
          permissions: this.normalize(override ?? role.permissions),
          customized: override !== undefined,
        };
      }),
    };
  }

  async setScheme(projectId: bigint, entries: { roleKey: string; permissions: string[] }[]) {
    const roles = await this.prisma.role.findMany({ select: { id: true, key: true, permissions: true } });
    const byKey = new Map(roles.map((role) => [role.key, role]));

    for (const entry of entries) {
      const role = byKey.get(entry.roleKey);
      if (!role) throw problems.unprocessable(`No role with the key ${entry.roleKey}.`, { field: 'roleKey' });

      const permissions = this.normalize(entry.permissions);
      const matchesDefault = this.sameSet(permissions, this.normalize(role.permissions));

      if (matchesDefault) {
        await this.prisma.projectRoleGrant.deleteMany({ where: { projectId, roleId: role.id } });
      } else {
        await this.prisma.projectRoleGrant.upsert({
          where: { projectId_roleId: { projectId, roleId: role.id } },
          create: { projectId, roleId: role.id, permissions },
          update: { permissions, updatedAt: new Date() },
        });
      }
    }

    return this.scheme(projectId);
  }

  async resetScheme(projectId: bigint) {
    await this.prisma.projectRoleGrant.deleteMany({ where: { projectId } });
    return this.scheme(projectId);
  }

  async requireRoleByKey(key: string) {
    const role = await this.prisma.role.findUnique({ where: { key } });
    if (!role) throw problems.notFound(`No role with the key ${key}.`);
    return role;
  }

  async defaultMemberRoleId(): Promise<bigint> {
    const role = await this.prisma.role.findUnique({
      where: { key: DEFAULT_MEMBER_ROLE },
      select: { id: true },
    });
    if (!role) throw problems.notFound('The default member role is missing.');
    return role.id;
  }

  async roleIdForGlobalRole(systemRole: string): Promise<bigint> {
    const key =
      systemRole === 'ADMIN'
        ? DEFAULT_ROLE_KEYS.administrator
        : systemRole === 'PROJECT_MANAGER'
          ? DEFAULT_ROLE_KEYS.projectManager
          : DEFAULT_MEMBER_ROLE;

    const role = await this.prisma.role.findUnique({ where: { key }, select: { id: true } });
    if (!role) throw problems.notFound('The default member role is missing.');
    return role.id;
  }

  async memberCountForRole(roleId: bigint): Promise<number> {
    return this.prisma.projectMember.count({ where: { roleId } });
  }

  normalize(values: string[]): Permission[] {
    const seen = new Set<Permission>();
    for (const value of values) {
      if (isPermission(value)) seen.add(value);
    }
    return [...seen];
  }

  private sameSet(left: Permission[], right: Permission[]): boolean {
    if (left.length !== right.length) return false;
    const set = new Set(right);
    return left.every((permission) => set.has(permission));
  }

  static isPrismaKnownError(error: unknown, code: string): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
  }
}
