import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ProjectRole } from '@prisma/client';
import { IsBoolean, IsEmail, IsEnum, IsString, MaxLength } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { InvitationsService } from '../invitations/invitations.service';
import { OrganizationsService } from './organizations.service';

export class CreateOrganizationDto {
  @ApiProperty({ example: 'Acme Digital' })
  @IsString()
  @MaxLength(120)
  name!: string;
}

export class InviteMemberDto {
  @ApiProperty({ example: 'karim@stacklist.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: ProjectRole, default: ProjectRole.MEMBER })
  @IsEnum(ProjectRole)
  role: ProjectRole = ProjectRole.MEMBER;
}

export class RespondInvitationDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;
}

@ApiTags('organizations')
@ApiBearerAuth()
@Controller()
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('organizations')
  @ApiOperation({ summary: 'Organizations the caller belongs to, with their projects' })
  async list(@CurrentUser() actor: AuthenticatedUser) {
    return this.organizations.listForUser(actor);
  }

  @Post('organizations')
  @ApiOperation({ summary: 'Create an organization; the caller becomes its owner' })
  async create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(actor, dto.name);
  }

  @Get('organizations/:id')
  @ApiOperation({ summary: 'Organization detail: people, projects and pending invitations' })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.organizations.detail(id, actor);
  }

  @Get('invitations')
  @ApiOperation({ summary: 'Pending invitations addressed to the caller' })
  async mine(@CurrentUser() actor: AuthenticatedUser) {
    return this.invitations.listForUser(actor);
  }

  @Get('projects/:key/invitations')
  @ApiOperation({ summary: 'Pending invitations for one project' })
  async forProject(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.invitations.listForProject(key, actor);
  }

  @Post('projects/:key/invitations')
  @ApiOperation({ summary: 'Invite someone by email; a member invitation needs manager approval' })
  async invite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: InviteMemberDto,
  ) {
    return this.invitations.invite(key, actor, dto.email, dto.role);
  }

  @Post('invitations/:id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept or decline an invitation' })
  async respond(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RespondInvitationDto,
  ) {
    return this.invitations.respond(actor, id, Boolean(dto.accept));
  }

  @Post('projects/:key/invitations/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a member invitation so it can be accepted; managers only' })
  async approve(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('id') id: string,
  ) {
    return this.invitations.approve(key, actor, id);
  }

  @Delete('projects/:key/invitations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Withdraw a pending invitation; managers only' })
  async revoke(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.invitations.revoke(key, actor, id);
  }
}
