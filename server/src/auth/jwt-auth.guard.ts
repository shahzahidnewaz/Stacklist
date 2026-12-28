import { createParamDecorator, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { SystemRole } from '@prisma/client';
import type { Request } from 'express';
import { problems } from '../common/problem-details.exception';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/** The authenticated principal attached to every guarded request. */
export interface AuthenticatedUser {
  id: bigint;
  email: string;
  fullName: string;
  role: SystemRole;
  mustResetPw: boolean;
}

/**
 * Requires a valid access token. NFR-SEC-03: a deactivated user loses access at once,
 * so the user's active flag is re-read on every request rather than trusted from the
 * token.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  handleRequest<TUser = AuthenticatedUser>(err: unknown, user: unknown, info: unknown): TUser {
    if (err || !user) {
      // An expired token is still "not signed in" to the client.
      const reason = info instanceof Error ? info.message : 'Missing or invalid access token.';
      throw problems.unauthenticated(reason);
    }
    return user as TUser;
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }
}

/** Restricts a route to the listed system roles (NFR-SEC-04). */
@Injectable()
export class RolesGuard {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<SystemRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) throw problems.unauthenticated();

    if (!roles.includes(user.role)) {
      throw problems.forbiddenRole(`This action requires one of: ${roles.join(', ')}.`);
    }
    return true;
  }
}

/** Blocks normal use until a first-login password change is done (FR-AUTH-02). */
@Injectable()
export class PasswordResetRequiredGuard {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (request.user?.mustResetPw) {
      throw problems.forbiddenRole('Set a new password before continuing.');
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<Request & { user: AuthenticatedUser }>();
    return request.user;
  },
);
