import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CommentsService } from './comments.service';

export class CommentBodyDto {
  @ApiProperty({ example: 'Repro steps updated' })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body!: string;
}

@ApiTags('comments')
@ApiBearerAuth()
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('issues/:key/comments')
  @ApiOperation({ summary: 'List comments on an issue, oldest first' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.comments.list(key, actor);
  }

  @Post('issues/:key/comments')
  @ApiOperation({ summary: 'Comment on an issue' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND when the caller is not a project member' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CommentBodyDto,
  ) {
    return this.comments.create(key, actor, dto.body);
  }

  @Patch('comments/:id')
  @ApiOperation({ summary: 'Edit your own comment within 15 minutes of posting' })
  @ApiResponse({ status: 403, description: 'NOT_AUTHOR or COMMENT_EDIT_WINDOW_EXPIRED' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CommentBodyDto,
  ) {
    return this.comments.update(id, actor, dto.body);
  }
}
