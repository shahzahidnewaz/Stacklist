import {
  Body,
  Controller,
  Delete,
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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { problems } from '../common/problem-details.exception';
import { AuthService, type AuthResult } from './auth.service';
import { LoginRateLimitService } from './login-rate-limit.service';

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
  RegisterDto,
  UpdateProfileDto,
  UpdateUserDto,
  UserResponse,
} from './dto/auth.dto';
import { CurrentUser, IS_PUBLIC_KEY, type AuthenticatedUser } from './jwt-auth.guard';
import type { UploadedFile as UploadedFileData } from '../common/uploaded-file';
import { AllowPasswordReset } from './allow-password-reset.decorator';
import { Roles } from './roles.decorator';

const REFRESH_COOKIE = 'stacklist_refresh';
const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly rateLimit: LoginRateLimitService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiResponse({ status: 200, type: LoginResponse })
  @ApiResponse({ status: 401, description: 'INVALID_CREDENTIALS — same message for unknown email and wrong password' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED per IP, or TEMPORARILY_LOCKED per account' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<AuthResult, 'refreshToken'>> {
    const { allowed, retryAfterSeconds } = this.rateLimit.consume(clientIp(req));
    if (!allowed) throw problems.rateLimited(retryAfterSeconds);

    const result = await this.auth.login(dto);
    this.setRefreshCookie(res, result.refreshToken);
    return withoutRefreshToken(result);
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create an account and sign in' })
  @ApiResponse({ status: 200, type: LoginResponse })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED — email already registered or password too weak' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED per IP' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<AuthResult, 'refreshToken'>> {
    const { allowed, retryAfterSeconds } = this.rateLimit.consume(clientIp(req));
    if (!allowed) throw problems.rateLimited(retryAfterSeconds);

    const result = await this.auth.register(dto);
    this.setRefreshCookie(res, result.refreshToken);
    return withoutRefreshToken(result);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token' })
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
  @ApiOperation({ summary: 'Revoke the refresh token' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const presented = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.auth.logout(presented);
    this.clearRefreshCookie(res);
  }

  @ApiBearerAuth()
  @AllowPasswordReset()
  @Get('me')
  @ApiOperation({ summary: 'Current user profile' })
  @ApiResponse({ status: 200, type: UserResponse })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  @ApiOperation({ summary: 'Change display name' })
  @ApiResponse({ status: 200, type: UserResponse })
  async updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.id, dto);
  }

  @ApiBearerAuth()
  @AllowPasswordReset()
  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change own password' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, description: 'CURRENT_PASSWORD_WRONG' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(user.id, dto);
  }

  @ApiBearerAuth()
  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload a profile picture' })
  async uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.auth.saveAvatar(user.id, file);
  }

  @Public()
  @Get('users/:id/avatar')
  @ApiOperation({ summary: 'Profile picture of one user' })
  async avatar(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const avatar = await this.auth.readAvatar(parseUserId(id));
    if (!avatar) {
      res.status(HttpStatus.NOT_FOUND).end();
      return;
    }
    res.setHeader('Content-Type', avatar.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(Buffer.from(avatar.data));
  }

  @ApiBearerAuth()
  @Delete('me/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove your profile picture' })
  async removeAvatar(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.auth.clearAvatar(user.id);
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Get('admin/users')
  @ApiOperation({ summary: 'List users (admin only)' })
  async listUsers(@Query() query: ListUsersQueryDto) {
    return this.auth.listUsers(query.page, query.size);
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Get('admin/users/:id')
  @ApiOperation({ summary: 'Get one user (admin only)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async getUser(@Param('id') id: string) {
    return this.auth.getUser(parseUserId(id));
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Post('admin/users')
  @ApiOperation({ summary: 'Create a user with a temporary password (admin only)' })
  @ApiResponse({ status: 201, type: UserResponse })
  async createUser(@Body() dto: CreateUserDto) {
    return this.auth.createUser(dto);
  }

  @ApiBearerAuth()
  @Roles('ADMIN')
  @Patch('admin/users/:id')
  @ApiOperation({ summary: 'Set role, deactivate or reactivate (admin only)' })
  @ApiResponse({ status: 200, type: UserResponse })
  async updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.auth.updateUser(parseUserId(id), dto, actor.id);
  }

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

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }
}

function clientIp(req: Request): string {
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

function parseUserId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) throw problems.notFound('No user with that id.');
  return BigInt(raw);
}
