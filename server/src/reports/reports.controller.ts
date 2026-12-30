import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { ReportsService } from './reports.service';

class DashboardQueryDto {
  @ApiProperty({ required: false, description: 'Project key.' })
  @IsOptional()
  @IsString()
  project?: string;

  @ApiProperty({ required: false, description: 'Sprint id.' })
  @IsOptional()
  @IsString()
  sprint?: string;

  @ApiProperty({ required: false, description: 'User id, or "me".' })
  @IsOptional()
  @IsString()
  member?: string;

  @ApiProperty({ required: false, description: 'Issue type.' })
  @IsOptional()
  @IsString()
  type?: string;
}

@ApiTags('reports')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('projects/:key/summary')
  @ApiOperation({ summary: 'Stat tiles, status split, active sprint progress and review queue' })
  async summary(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.reports.summary(key, actor);
  }

  @Get('my-work')
  @ApiOperation({ summary: 'The caller open issues grouped into overdue, active and to do' })
  async myWork(@CurrentUser() actor: AuthenticatedUser) {
    return this.reports.myWork(actor);
  }

  @Get('projects/:key/team-report')
  @ApiOperation({ summary: 'Per-person workload across the project team' })
  async teamReport(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.reports.teamReport(key, actor);
  }

  @Get('sprints/:id/burndown')
  @ApiOperation({ summary: 'Remaining work per day against the ideal line' })
  async burndown(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.reports.burndown(id, actor);
  }

  @Get('sprints/:id/report')
  @ApiOperation({ summary: 'Agreed figures for a sprint review' })
  async sprintReport(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.reports.sprintReport(id, actor);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Cross-project dashboard; every widget honours the filters' })
  @ApiResponse({ status: 200, description: 'Totals, charts and the per-person overview.' })
  async dashboard(@CurrentUser() actor: AuthenticatedUser, @Query() query: DashboardQueryDto) {
    return this.reports.dashboard(actor, query);
  }
}
