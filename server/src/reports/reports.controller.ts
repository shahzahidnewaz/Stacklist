import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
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

  @Get('sprints/:id/burndown')
  @ApiOperation({ summary: 'Remaining points per day against the ideal line' })
  async burndown(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.reports.burndown(id, actor);
  }

  @Get('sprints/:id/report')
  @ApiOperation({ summary: 'Agreed figures for a sprint review' })
  async sprintReport(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.reports.sprintReport(id, actor);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Management dashboard across the caller projects' })
  @ApiResponse({ status: 200, description: 'Every widget honours the filters.' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when no project grants the caller DASHBOARD_VIEW' })
  async dashboard(@CurrentUser() actor: AuthenticatedUser, @Query() query: DashboardQueryDto) {
    return this.reports.dashboard(actor, query);
  }
}
