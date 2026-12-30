import { ApiProperty } from '@nestjs/swagger';
import { IssueType, SprintStatus } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToArray, ToBoolean, ToInt } from '../../common/transforms';

export class CreateSprintDto {
  @ApiProperty({ example: 'ECOM Sprint 1' })
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ required: false, example: '2026-11-08', description: 'Defaults to today.' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ required: false, example: '2026-11-21', description: 'Defaults to 14 days after the start.' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  goal?: string;

  @ApiProperty({ required: false, description: 'Epic number; its backlog work joins the new sprint.' })
  @IsOptional()
  @IsInt()
  epicNumber?: number;
}

export class UpdateSprintDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  goal?: string;

  @ApiProperty({ required: false, description: 'Retrospective: what went well.' })
  @IsOptional()
  @IsString()
  retroWell?: string;

  @ApiProperty({ required: false, description: 'Retrospective: what to improve.' })
  @IsOptional()
  @IsString()
  retroImprove?: string;
}

export class ListSprintsQueryDto {
  @ApiProperty({ enum: SprintStatus, required: false })
  @IsOptional()
  @IsEnum(SprintStatus)
  status?: SprintStatus;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, default: 50, maximum: 200 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(200)
  size = 50;
}

export class BoardQueryDto {
  @ApiProperty({ required: false, description: 'User id, or "me" for the caller.' })
  @IsOptional()
  @IsString()
  assignee?: string;

  @ApiProperty({ required: false, description: 'Comma-separated issue types.' })
  @IsOptional()
  @ToArray()
  @IsArray()
  @IsEnum(IssueType, { each: true })
  type?: IssueType[];

  @ApiProperty({ required: false, description: 'Only cards with no assignee.' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  unassigned?: boolean;
}

export class SprintResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SprintStatus }) status!: SprintStatus;
  @ApiProperty() goal!: string;
  @ApiProperty() retroWell!: string;
  @ApiProperty() retroImprove!: string;
  @ApiProperty() startDate!: string;
  @ApiProperty() endDate!: string;
  @ApiProperty() dayCount!: number;
  @ApiProperty({ nullable: true }) epicId!: string | null;
  @ApiProperty() issueCount!: number;
  @ApiProperty() doneCount!: number;
  @ApiProperty() totalPoints!: number;
  @ApiProperty() donePoints!: number;
  @ApiProperty() unestimatedCount!: number;
}

export class BoardCard {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'ECOM-101' }) key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() type!: string;
  @ApiProperty() priority!: string;
  @ApiProperty({ nullable: true }) storyPoints!: number | null;
  @ApiProperty({ nullable: true }) assignee!: { id: string; fullName: string } | null;
  @ApiProperty() version!: number;
}

export class BoardColumn {
  @ApiProperty({ example: 'TODO' }) status!: string;
  @ApiProperty({ example: 'To Do' }) label!: string;
  @ApiProperty({ type: [BoardCard] }) cards!: BoardCard[];
}

export class BoardResponse {
  @ApiProperty({ nullable: true }) sprint!: SprintResponse | null;
  @ApiProperty({ type: [BoardColumn] }) columns!: BoardColumn[];
}
