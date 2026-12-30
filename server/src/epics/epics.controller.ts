import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { AssignIssueDto, CreateEpicDto, UpdateEpicDto } from './dto/epic.dto';
import { EpicsService } from './epics.service';

@ApiTags('epics')
@ApiBearerAuth()
@Controller('projects/:key/epics')
export class EpicsController {
  constructor(private readonly epics: EpicsService) {}

  @Get()
  @ApiOperation({ summary: 'List epics with progress rollups' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.epics.list(key, actor);
  }

  @Get(':epicNumber')
  @ApiOperation({ summary: 'Epic detail with its issues' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND, also when the caller is not a member' })
  async detail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicNumber') epicNumber: string,
  ) {
    return this.epics.detail(key, Number(epicNumber), actor);
  }

  @Post()
  @ApiOperation({ summary: 'Create an epic' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateEpicDto,
  ) {
    return this.epics.create(key, actor, dto);
  }

  @Patch(':epicKey')
  @ApiOperation({ summary: 'Rename an epic or change its description' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicKey') epicKey: string,
    @Body() dto: UpdateEpicDto,
  ) {
    return this.epics.update(key, epicKey, actor, dto);
  }

  @Delete(':epicKey')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an epic; its issues return to no epic' })
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicKey') epicKey: string,
  ): Promise<void> {
    await this.epics.remove(key, epicKey, actor);
  }

  @Post(':epicKey/issues')
  @ApiOperation({ summary: 'Put an issue in this epic' })
  async assign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicKey') epicKey: string,
    @Body() dto: AssignIssueDto,
  ) {
    return this.epics.assignIssue(key, epicKey, dto.issueKey, actor);
  }

  @Delete(':epicKey/issues/:issueKey')
  @ApiOperation({ summary: 'Take an issue out of this epic' })
  async unassign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicKey') epicKey: string,
    @Param('issueKey') issueKey: string,
  ) {
    return this.epics.unassignIssue(key, issueKey, actor);
  }
}
