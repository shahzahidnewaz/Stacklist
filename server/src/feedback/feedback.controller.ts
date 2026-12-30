import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { FeedbackKind } from '@prisma/client';
import { IsEnum, IsString, MaxLength } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { FeedbackService } from './feedback.service';

export class CreateFeedbackDto {
  @ApiProperty({ enum: FeedbackKind })
  @IsEnum(FeedbackKind)
  kind!: FeedbackKind;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  body!: string;
}

@ApiTags('feedback')
@ApiBearerAuth()
@Controller('projects/:key/feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  @ApiOperation({ summary: 'Feedback left on this project, newest first' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.feedback.list(key, actor);
  }

  @Post()
  @ApiOperation({ summary: 'Leave feedback; project managers are told' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateFeedbackDto,
  ) {
    return this.feedback.create(key, actor, dto);
  }
}
