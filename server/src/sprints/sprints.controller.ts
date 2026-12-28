import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import {
  BoardQueryDto,
  BoardResponse,
  CreateSprintDto,
  ListSprintsQueryDto,
  SprintResponse,
} from './dto/sprint.dto';
import { SprintsService } from './sprints.service';

@ApiTags('sprints')
@ApiBearerAuth()
@Controller()
export class SprintsController {
  constructor(private readonly sprints: SprintsService) {}

  @Get('projects/:key/sprints')
  @ApiOperation({ summary: 'List sprints, newest first' })
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Query() query: ListSprintsQueryDto,
  ) {
    return this.sprints.list(projectKey, actor, query.status, query.page, query.size);
  }

  @Roles('PROJECT_MANAGER', 'ADMIN')
  @Post('projects/:key/sprints')
  @ApiOperation({ summary: 'Create a planned sprint; the end date is start + 13 days' })
  @ApiResponse({ status: 201, type: SprintResponse })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Body() dto: CreateSprintDto,
  ) {
    return this.sprints.create(projectKey, actor, dto);
  }

  @Get('projects/:key/board')
  @ApiOperation({ summary: 'Active sprint board with four columns' })
  @ApiResponse({ status: 200, type: BoardResponse })
  async board(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Query() query: BoardQueryDto,
  ) {
    return this.sprints.board(projectKey, actor, query);
  }

  @Get('sprints/:id')
  @ApiOperation({ summary: 'Sprint detail with its issues and figures' })
  @ApiResponse({ status: 200, type: SprintResponse })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.detail(id, actor);
  }

  @Roles('PROJECT_MANAGER', 'ADMIN')
  @Post('sprints/:id/issues')
  @ApiOperation({ summary: 'Add an issue to the sprint' })
  @ApiResponse({ status: 201, type: SprintResponse })
  @ApiResponse({ status: 422, description: 'ISSUE_ALREADY_IN_SPRINT' })
  async addIssue(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { issueKey: string },
  ) {
    return this.sprints.addIssue(id, body.issueKey, actor);
  }

  @Roles('PROJECT_MANAGER', 'ADMIN')
  @Delete('sprints/:id/issues/:issueKey')
  @ApiOperation({ summary: 'Remove an issue from the sprint' })
  @ApiResponse({ status: 200, type: SprintResponse })
  async removeIssue(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('issueKey') issueKey: string,
  ) {
    return this.sprints.removeIssue(id, issueKey, actor);
  }

  @Roles('PROJECT_MANAGER', 'ADMIN')
  @Post('sprints/:id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start the sprint, freezing committed points' })
  @ApiResponse({ status: 200, type: SprintResponse })
  @ApiResponse({ status: 409, description: 'ACTIVE_SPRINT_EXISTS when the project already has one' })
  @ApiResponse({ status: 422, description: 'SPRINT_EMPTY when the sprint has no issues' })
  async start(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.start(id, actor);
  }

  @Roles('PROJECT_MANAGER', 'ADMIN')
  @Post('sprints/:id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close the sprint, returning unfinished work to the backlog' })
  @ApiResponse({ status: 200, type: SprintResponse })
  @ApiResponse({ status: 422, description: 'SPRINT_NOT_ACTIVE' })
  async close(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.close(id, actor);
  }
}
