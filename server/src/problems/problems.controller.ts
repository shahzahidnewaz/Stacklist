import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { ProblemsService } from './problems.service';

export class CreateProblemDto {
  @ApiProperty({ example: 'Search returns archived projects' })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  details?: string;

  @ApiProperty({ required: false, description: 'User id; defaults to the project manager.' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiProperty({ required: false, description: 'Issue key to attach this problem to.' })
  @IsOptional()
  @IsString()
  issueKey?: string;
}

export class ResolveProblemDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  resolution?: string;
}

@ApiTags('problems')
@ApiBearerAuth()
@Controller('projects/:key/problems')
export class ProblemsController {
  constructor(private readonly problems: ProblemsService) {}

  @Get()
  @ApiOperation({ summary: 'Problems raised on this project, open first' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.problems.list(key, actor);
  }

  @Post()
  @ApiOperation({ summary: 'Raise a problem for someone to look at' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateProblemDto,
  ) {
    return this.problems.create(key, actor, dto);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve a problem and tell the person who raised it' })
  async resolve(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('id') id: string,
    @Body() dto: ResolveProblemDto,
  ) {
    return this.problems.resolve(key, actor, id, dto.resolution ?? '');
  }
}
