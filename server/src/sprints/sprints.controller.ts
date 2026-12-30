import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CreateSprintDto, SprintResponse, UpdateSprintDto } from './dto/sprint.dto';
import { SprintsService } from './sprints.service';

@ApiTags('sprints')
@ApiBearerAuth()
@Controller()
export class SprintsController {
  constructor(private readonly sprints: SprintsService) {}

  @Get('projects/:key/sprints')
  @ApiOperation({ summary: 'Sprints with their figures, newest first' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') projectKey: string) {
    return this.sprints.list(projectKey, actor);
  }

  @Post('projects/:key/sprints')
  @ApiOperation({ summary: 'Create a planned sprint; project managers only' })
  @ApiResponse({ status: 201, type: SprintResponse })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when the caller is not a project manager' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Body() dto: CreateSprintDto,
  ) {
    return this.sprints.create(projectKey, actor, dto);
  }

  @Post('projects/:key/sprints/rollover')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete an overdue sprint and start the next one when it is due' })
  async rollover(@CurrentUser() actor: AuthenticatedUser, @Param('key') projectKey: string) {
    return this.sprints.rolloverIfDue(projectKey, actor);
  }

  @Get('sprints/:id')
  @ApiOperation({ summary: 'Sprint detail with its issues and membership history' })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.detail(id, actor);
  }

  @Patch('sprints/:id')
  @ApiOperation({ summary: 'Rename a sprint, move its dates, or write its retrospective' })
  @ApiResponse({ status: 409, description: 'SPRINT_COMPLETED when editing a finished sprint' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSprintDto,
  ) {
    return this.sprints.updateNotes(id, actor, dto);
  }

  @Post('sprints/:id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start the sprint, freezing the points it committed to' })
  @ApiResponse({ status: 200, type: SprintResponse })
  @ApiResponse({ status: 409, description: 'ACTIVE_SPRINT_EXISTS when the project already has one' })
  @ApiResponse({ status: 422, description: 'SPRINT_EMPTY when the sprint has no issues' })
  async start(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.start(id, actor);
  }

  @Post('sprints/:id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete the sprint; unfinished work moves to the next sprint' })
  @ApiResponse({ status: 422, description: 'SPRINT_NOT_ACTIVE' })
  async complete(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.sprints.complete(id, actor);
  }
}
