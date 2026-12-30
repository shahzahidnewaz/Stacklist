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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { Request, Response } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { ToInt } from '../common/transforms';
import {
  CreateIssueDto,
  IssueResponse,
  RankIssueDto,
  SearchIssuesQueryDto,
  TransitionIssueDto,
  UpdateIssueDto,
} from './dto/issue.dto';
import { IssuesService } from './issues.service';

class BacklogQueryDto {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, default: 50, maximum: 200 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(200)
  size = 50;
}

@ApiTags('issues')
@ApiBearerAuth()
@Controller()
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @Get('issues')
  @ApiOperation({ summary: 'Search and filter issues across the caller projects' })
  async search(@CurrentUser() actor: AuthenticatedUser, @Query() query: SearchIssuesQueryDto) {
    return this.issues.search(actor, query);
  }

  @Get('issues/:key')
  @ApiOperation({ summary: 'Issue detail' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 404, description: 'NOT_FOUND, also when the caller is not a project member' })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.issues.detail(key, actor);
  }

  @Patch('issues/:key')
  @ApiOperation({ summary: 'Update an issue, guarded by If-Match' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 409, description: 'VERSION_CONFLICT with the current issue' })
  @ApiResponse({ status: 428, description: 'PRECONDITION_REQUIRED when If-Match is missing' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: UpdateIssueDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issue = await this.issues.update(key, actor, dto, req.headers['if-match']);
    res.setHeader('ETag', `"${issue.version}"`);
    return issue;
  }

  @Post('issues/:key/transitions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change status, validated against the workflow' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 422, description: 'INVALID_TRANSITION' })
  async transition(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: TransitionIssueDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issue = await this.issues.transition(key, actor, dto.to, req.headers['if-match']);
    res.setHeader('ETag', `"${issue.version}"`);
    return issue;
  }

  @Post('projects/:key/issues')
  @ApiOperation({ summary: 'Create a Story, Task or Bug in a project' })
  @ApiResponse({ status: 201, type: IssueResponse })
  @ApiResponse({ status: 422, description: 'Missing title, invalid points, or bug fields absent' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Body() dto: CreateIssueDto,
  ) {
    return this.issues.create(projectKey, actor, dto);
  }

  @Get('projects/:key/backlog')
  @ApiOperation({ summary: 'Ranked backlog: issues not in an open sprint' })
  async backlog(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Query() query: BacklogQueryDto,
  ) {
    return this.issues.backlog(projectKey, actor, query.page, query.size);
  }

  @Post('projects/:key/backlog/rank')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move one issue before or after another' })
  @ApiResponse({ status: 200, type: IssueResponse })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when the caller lacks ISSUE_RANK' })
  async rank(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') projectKey: string,
    @Body() dto: RankIssueDto,
  ) {
    return this.issues.rank(projectKey, actor, dto);
  }
}
