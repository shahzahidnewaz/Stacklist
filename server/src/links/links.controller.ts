import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { LinksService } from './links.service';

@ApiTags('links')
@ApiBearerAuth()
@Controller('issues/:key/links')
export class LinksController {
  constructor(private readonly links: LinksService) {}

  @Get()
  @ApiOperation({ summary: 'List the Stories this bug links to' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.links.list(key, actor);
  }

  @Post(':storyKey')
  @ApiOperation({ summary: 'Link this bug to a Story in the same project' })
  @ApiResponse({ status: 422, description: 'LINK_INVALID when the target is not a Story in this project' })
  async link(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('storyKey') storyKey: string,
  ) {
    return this.links.link(key, storyKey, actor);
  }

  @Delete(':storyKey')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a link' })
  async unlink(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('storyKey') storyKey: string,
  ): Promise<void> {
    await this.links.unlink(key, storyKey, actor);
  }
}
