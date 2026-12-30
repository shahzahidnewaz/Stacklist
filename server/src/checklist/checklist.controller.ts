import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import { ChecklistService } from './checklist.service';

export class CreateChecklistItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  text!: string;
}

export class UpdateChecklistItemDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  text?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

@ApiTags('checklist')
@ApiBearerAuth()
@Controller('issues/:key/checklist')
export class ChecklistController {
  constructor(private readonly checklist: ChecklistService) {}

  @Get()
  @ApiOperation({ summary: 'Checklist items in display order' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.checklist.list(key, actor);
  }

  @Post()
  @ApiOperation({ summary: 'Add an item to the end of the checklist' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: CreateChecklistItemDto,
  ) {
    return this.checklist.create(key, actor, dto.text);
  }

  @Patch(':itemId')
  @ApiOperation({ summary: 'Rename an item or tick it off' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ) {
    return this.checklist.update(key, actor, itemId, dto);
  }

  @Delete(':itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an item' })
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    await this.checklist.remove(key, actor, itemId);
  }
}
