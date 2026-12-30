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

  @Post()
  @ApiOperation({ summary: 'Create an epic' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateEpicDto,
  ) {
    return this.epics.create(key, actor, dto);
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

  @Patch(':epicNumber')
  @ApiOperation({ summary: 'Rename an epic or change its description' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicNumber') epicNumber: string,
    @Body() dto: UpdateEpicDto,
  ) {
    return this.epics.update(key, Number(epicNumber), actor, dto);
  }

  @Delete(':epicNumber')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an epic; its issues return to no epic; managers only' })
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicNumber') epicNumber: string,
  ): Promise<void> {
    await this.epics.remove(key, Number(epicNumber), actor);
  }

  @Post(':epicNumber/issues')
  @ApiOperation({ summary: 'Put an issue in this epic' })
  async assign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicNumber') epicNumber: string,
    @Body() dto: AssignIssueDto,
  ) {
    return this.epics.assignIssue(key, Number(epicNumber), dto.issueKey, actor);
  }

  @Delete(':epicNumber/issues/:issueKey')
  @ApiOperation({ summary: 'Take an issue out of this epic' })
  async unassign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('epicNumber') epicNumber: string,
    @Param('issueKey') issueKey: string,
  ) {
    return this.epics.unassignIssue(key, Number(epicNumber), issueKey, actor);
  }
}
