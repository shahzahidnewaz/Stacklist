import { Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { ToInt } from '../common/transforms';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityService } from './activity.service';

class ActivityQueryDto {
  @ApiProperty({ required: false, default: 100, maximum: 200 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 100;
}

@ApiTags('activity')
@ApiBearerAuth()
@Controller()
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get('issues/:key/activity')
  @ApiOperation({ summary: 'Change history for one issue, oldest first' })
  async forIssue(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.activity.forIssue(key, actor);
  }

  @Get('projects/:key/activity')
  @ApiOperation({ summary: 'Recent project activity, newest first' })
  async forProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Query() query: ActivityQueryDto,
  ) {
    return this.activity.forProject(key, actor, query.limit);
  }

  @Post('activity')
  @ApiOperation({ summary: 'Not allowed: history is append-only' })
  @ApiResponse({ status: 405, description: 'METHOD_NOT_ALLOWED' })
  create(): never {
    return this.activity.mutate();
  }

  @Patch('activity/:id')
  @ApiResponse({ status: 405, description: 'METHOD_NOT_ALLOWED' })
  patch(): never {
    return this.activity.mutate();
  }

  @Put('activity/:id')
  @ApiResponse({ status: 405, description: 'METHOD_NOT_ALLOWED' })
  put(): never {
    return this.activity.mutate();
  }

  @Delete('activity/:id')
  @ApiResponse({ status: 405, description: 'METHOD_NOT_ALLOWED' })
  remove(): never {
    return this.activity.mutate();
  }
}
