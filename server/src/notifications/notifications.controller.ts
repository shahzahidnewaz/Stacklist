import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessService } from '../access/access.service';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { clampLimit } from '../common/transforms';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller()
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly access: AccessService,
  ) {}

  @Get('notifications')
  @ApiOperation({ summary: 'The caller notifications, newest first' })
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('project') project?: string,
    @Query('limit') limit = '50',
  ) {
    const projectId = project
      ? (await this.access.requireMember(project, actor)).id
      : undefined;

    const [items, unread] = await Promise.all([
      this.notifications.list(actor.id, clampLimit(limit), projectId),
      this.notifications.countUnread(actor.id, projectId),
    ]);

    return { items, unread };
  }

  @Get('notifications/count')
  @ApiOperation({ summary: 'Unread counts, overall and per project' })
  async count(@CurrentUser() actor: AuthenticatedUser) {
    const [unread, byProject] = await Promise.all([
      this.notifications.countUnread(actor.id),
      this.notifications.unreadByProject(actor.id),
    ]);
    return { unread, byProject };
  }

  @Post('notifications/read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark every notification as read' })
  async readAll(@CurrentUser() actor: AuthenticatedUser, @Query('project') project?: string) {
    const projectId = project
      ? (await this.access.requireMember(project, actor)).id
      : undefined;

    const count = await this.notifications.markAllRead(actor.id, projectId);
    return { count };
  }

  @Delete('notifications/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Dismiss one of the caller notifications' })
  async remove(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    await this.notifications.remove(actor.id, id);
  }

  @Get('projects/:key/chat/unread')
  @ApiOperation({ summary: 'Unread chat mentions and replies in one project' })
  async chatUnread(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    const project = await this.access.requireMember(key, actor);
    const unread = await this.notifications.countUnreadChat(actor.id, project.id);
    return { unread };
  }
}
