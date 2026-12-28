import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  SetMetadata,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { problems } from '../common/problem-details.exception';
import { AuthService, type AuthResult } from './auth.service';

/** Strips the refresh token: it is delivered only in the HttpOnly cookie. */
function withoutRefreshToken(result: AuthResult): Omit<AuthResult, 'refreshToken'> {
  const { refreshToken, ...body } = result;
  void refreshToken;
  return body;
}
import {
  ChangePasswordDto,
  CreateUserDto,
  ListUsersQueryDto,
  LoginDto,
  LoginResponse,
  RefreshDto,
  UpdateProfileDto,
  UpdateUserDto,
  UserResponse,
} from './dto/auth.dto';
import { CurrentUser, IS_PUBLIC_KEY, type AuthenticatedUser } from './jwt-auth.guard';
import { Roles } from './roles.decorator';

const REFRESH_COOKIE = 'stacklist_refresh';
const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password (FR-AUTH-01)' })
  @ApiResponse({ status: 200, type: LoginResponse })
  @ApiResponse({ status: 401, description: 'INVALID_CREDENTIALS — same message for unknown email and wrong password' })
  @ApiResponse({ status: 429, description: 'TEMPORARILY_LOCKED after 5 failures in 15 minutes (FR-AUTH-04)' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<AuthResult, 'refreshToken'>> {
    const result = await this.auth.login(dto);
    this.setRefreshCookie(res, result.refreshToken);
    return withoutRefreshToken(result);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token (NFR-SEC-02)' })
  @ApiResponse({ status: 200, type: LoginResponse })
  async refresh(
    @Req() req: Request,
    @Body() dto: RefreshDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<AuthResult, 'refreshToken'>> {
    const presented = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? dto.refreshToken;
    if (!presented) throw problems.unauthenticated('No refresh token was presented.');

    const result = await this.auth.refresh(presented);
    this.setRefreshCookie(res, result.refreshToken);
    return withoutRefreshToken(result);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh token (FR-AUTH-01)' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const presented = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.auth.logout(presented);
    this.clearRefreshCookie(res);
  }

  // --- FR-AUTH-03 ------------------------------------------------------------

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Current user profile (FR-AUTH-03)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  @ApiOperation({ summary: 'Change display name (FR-AUTH-03)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @ApiBearerAuth()
  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change own password (FR-AUTH-03)' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, description: 'CURRENT_PASSWORD_WRONG' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(user.id, dto);
  }

  // --- FR-AUTH-02 ------------------------------------------------------------

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Get('admin/users')
  @ApiOperation({ summary: 'List users (FR-AUTH-02, admin only)' })
  async listUsers(@Query() query: ListUsersQueryDto) {
    return this.auth.listUsers(query.page, query.size);
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Get('admin/users/:id')
  @ApiOperation({ summary: 'Get one user (FR-AUTH-02, admin only)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async getUser(@Param('id') id: string) {
    return this.auth.getUser(parseUserId(id));
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Post('admin/users')
  @ApiOperation({ summary: 'Create a user with a temporary password (FR-AUTH-02, admin only)' })
  @ApiResponse({ status: 201, type: UserResponse })
  async createUser(@Body() dto: CreateUserDto) {
    return this.auth.createUser(dto);
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Patch('admin/users/:id')
  @ApiOperation({ summary: 'Set role, deactivate or reactivate (FR-AUTH-02, admin only)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.auth.updateUser(parseUserId(id), dto, actor.id);
  }

  // --- Helpers ---------------------------------------------------------------

  /** NFR-SEC-05: HttpOnly, SameSite=Strict, Secure when served over TLS. */
  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'strict',
      secure:
        this.config.get<string | boolean>('COOKIE_SECURE', false) === true ||
        this.config.get<string | boolean>('COOKIE_SECURE', false) === 'true',
      path: '/api/v1/auth',
    };
  }

  private setRefreshCookie(res: Response, token: string): void {
    const ttlDays = Number(this.config.get<string | number>('JWT_REFRESH_TTL_DAYS', 7)) || 7;
    res.cookie(REFRESH_COOKIE, token, {
      ...this.cookieOptions(),
      maxAge: ttlDays * 24 * 60 * 60 * 1000,
    });
  }

  /** Express 5 deprecates maxAge on clearCookie: it always expires the cookie anyway. */
  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }
}

function parseUserId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) throw problems.notFound('No user with that id.');
  return BigInt(raw);
}
