import { SetMetadata } from '@nestjs/common';
import type { SystemRole } from '@prisma/client';
import { ROLES_KEY } from './jwt-auth.guard';

export const Roles = (...roles: SystemRole[]) => SetMetadata(ROLES_KEY, roles);
