import { SetMetadata } from '@nestjs/common';
import { ALLOW_PASSWORD_RESET_KEY } from './jwt-auth.guard';

export const AllowPasswordReset = () => SetMetadata(ALLOW_PASSWORD_RESET_KEY, true);
