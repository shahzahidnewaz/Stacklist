import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import {
  CreateIssueDto,
  CreateLinkDto,
  CreateTimeLogDto,
  IssueResponse,
  MoveIssueDto,
  RankIssueDto,
  SearchIssuesQueryDto,
  StartTimerDto,
  TransitionIssueDto,
  UpdateIssueDto,
} from './dto/issue.dto';
import { IssuesService } from './issues.service';
import { TimeService } from '../time/time.service';

@ApiTags('issues')
@ApiBearerAuth()
@Controller()
export class IssuesController {
  constructor(
    private readonly issues: IssuesService,
    private readonly time: TimeService,
  ) {}

  @Get('issues')
  @ApiOperation({ summary: 'Search issues across the projects the caller belongs to' })
  async search(@CurrentUser() actor: AuthenticatedUser, @Query() query: SearchIssuesQueryDto) {
    return this.issues.search(actor, query);
  }

  @Get('projects/:key/backlog')
  @ApiOperation({ summary: 'Issues of this project that are in no sprint, in rank order' })
  async backlog(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Query() query: SearchIssuesQueryDto,
  ) {
    return this.issues.backlog(key, actor, query);
  }

  @Post('projects/:key/issues')
  @ApiOperation({ summary: 'Create an issue; the number comes from the project counter' })
  @ApiResponse({ status: 201, type: IssueResponse })
  @ApiResponse({ status: 422, description: 'INVALID_POINTS or ASSIGNEE_NOT_MEMBER' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateIssueDto,
  ) {
    return this.issues.create(key, actor, dto);
  }

  @Get('issues/:key')
  @ApiOperation({ summary: 'Issue detail' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 404, description: 'NOT_FOUND, also when the caller is not a member' })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.issues.detail(key, actor);
  }

  @Patch('issues/:key')
  @ApiOperation({ summary: 'Edit an issue; If-Match carries the version' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 428, description: 'PRECONDITION_REQUIRED when If-Match is missing' })
  @ApiResponse({ status: 409, description: 'VERSION_CONFLICT when the issue moved on' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: UpdateIssueDto,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.issues.update(key, actor, dto, ifMatch);
  }

  @Post('issues/:key/transition')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move an issue to another status' })
  @ApiResponse({ status: 200, type: IssueResponse })
  async transition(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: TransitionIssueDto,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.issues.transition(key, actor, dto, ifMatch);
  }

  @Post('issues/:key/timer/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start the work timer on an issue' })
  @ApiResponse({ status: 409, description: 'TIMER_RUNNING when it is already running' })
  async startTimer(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: StartTimerDto,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.issues.startTimer(key, actor, dto, ifMatch);
  }

  @Post('issues/:key/timer/stop')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop the work timer and save the elapsed time' })
  @ApiResponse({ status: 409, description: 'TIMER_NOT_RUNNING when no timer is running' })
  async stopTimer(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.issues.stopTimer(key, actor, ifMatch);
  }

  @Post('issues/:key/sprint')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move an issue into a sprint, or back to the backlog' })
  async moveToSprint(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: MoveIssueDto,
  ) {
    return this.issues.moveToSprint(key, actor, dto);
  }

  @Delete('issues/:key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an issue; project managers only' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when the caller is not a project manager' })
  async remove(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string): Promise<void> {
    await this.issues.remove(key, actor);
  }

  @Get('issues/:key/links')
  @ApiOperation({ summary: 'Issues linked to or from this one' })
  async links(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.issues.listLinks(key, actor);
  }

  @Post('issues/:key/links')
  @ApiOperation({ summary: 'Link this issue to another in the same project' })
  async createLink(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateLinkDto,
  ) {
    return this.issues.createLink(key, actor, dto);
  }

  @Delete('issues/:key/links/:linkId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a link' })
  async removeLink(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('linkId') linkId: string,
  ): Promise<void> {
    await this.issues.removeLink(key, actor, linkId);
  }

  @Get('issues/:key/time-logs')
  @ApiOperation({ summary: 'Time logged against this issue' })
  async timeLogs(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    const { issueId } = await this.issues.resolveIssueId(key, actor);
    return this.time.listLogs(issueId);
  }

  @Post('issues/:key/time-logs')
  @ApiOperation({ summary: 'Log time against this issue' })
  async addTimeLog(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateTimeLogDto,
  ) {
    const { issueId } = await this.issues.resolveIssueId(key, actor);
    return this.time.addLog(issueId, actor.id, dto);
  }

  @Delete('issues/:key/time-logs/:logId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a time log you own, or any log as project manager' })
  async removeTimeLog(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('logId') logId: string,
  ): Promise<void> {
    const { project, issueId } = await this.issues.resolveIssueId(key, actor);
    await this.time.removeLog(issueId, logId, actor.id, project.role === 'PM');
  }

  @Post('projects/:key/backlog/rank')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move one issue before or after another; project managers only' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when the caller is not a project manager' })
  async rank(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: RankIssueDto,
  ) {
    return this.issues.rank(key, actor, dto);
  }
}
