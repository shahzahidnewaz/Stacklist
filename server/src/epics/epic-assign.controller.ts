import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { AssignEpicDto } from './dto/epic.dto';
import { EpicsService } from './epics.service';

@ApiTags('epics')
@ApiBearerAuth()
@Controller('projects/:key/epic-assign')
export class EpicAssignController {
  constructor(private readonly epics: EpicsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put issues in an epic, or take them out when epicNumber is null' })
  async assign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: AssignEpicDto,
  ) {
    return this.epics.assignIssues(key, actor, dto.issueKeys, dto.epicNumber ?? null);
  }
}
