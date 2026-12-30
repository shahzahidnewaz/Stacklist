import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { UploadedFile as UploadedFileData } from '../common/uploaded-file';
import { AttachmentsService } from './attachments.service';

@ApiTags('attachments')
@ApiBearerAuth()
@Controller('issues/:key/attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  @ApiOperation({ summary: 'Attachments on this issue, without their bytes' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.attachments.list(key, actor);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({ summary: 'Upload a file of up to 5 MB' })
  async upload(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.attachments.upload(key, actor, file);
  }

  @Get(':attachmentId')
  @ApiOperation({ summary: 'Download one attachment' })
  async download(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.attachments.download(key, actor, attachmentId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`);
    res.send(Buffer.from(file.data));
  }

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete your own attachment' })
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<void> {
    await this.attachments.remove(key, actor, attachmentId);
  }
}
