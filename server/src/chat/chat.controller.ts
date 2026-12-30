import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AccessService } from '../access/access.service';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { clampLimit } from '../common/transforms';
import { ChatService } from './chat.service';

export class PostChatDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mentionIds?: string[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  parentId?: string;
}

export class EditChatDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}

@ApiTags('chat')
@ApiBearerAuth()
@Controller('projects/:key/chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Threads visible to the caller, newest first' })
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Query('limit') limit = '50',
  ) {
    const project = await this.access.requireMember(key, actor);
    const items = await this.chat.list(project.id, actor.id, clampLimit(limit));
    return { items };
  }

  @Post()
  @ApiOperation({ summary: 'Post a message or a reply; mentions and the thread author are told' })
  async post(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: PostChatDto,
  ) {
    const project = await this.access.requireMember(key, actor);
    return this.chat.post(
      { id: project.id, key: project.key },
      { id: actor.id },
      { body: dto.body, mentionIds: dto.mentionIds ?? [], parentId: dto.parentId },
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit your own message' })
  async edit(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('id') id: string,
    @Body() dto: EditChatDto,
  ) {
    const project = await this.access.requireMember(key, actor);
    return this.chat.edit(project.id, actor.id, id, dto.body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete your own message, or any message as project manager' })
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('id') id: string,
  ): Promise<void> {
    const project = await this.access.requireMember(key, actor);
    await this.chat.remove(project.id, actor.id, project.role === 'PM', id);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark this project chat notifications as read' })
  async read(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    const project = await this.access.requireMember(key, actor);
    const since = await this.chat.takeUnread(actor.id, project.id);
    return { since: since ? since.toISOString() : null };
  }
}
