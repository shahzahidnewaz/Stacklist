import { ApiProperty } from '@nestjs/swagger';
import { SprintStatus } from '@prisma/client';
import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ToArray, ToBoolean, ToInt } from '../../common/transforms';
import { IsArray, IsEnum } from 'class-validator';
import type { IssueType } from '@prisma/client';

export class CreateSprintDto {
  @ApiProperty({ example: 'ECOM Sprint 1' })
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  goal?: string;

  @ApiProperty({ example: '2026-11-08', description: 'The end date is derived as start + 13 days.' })
  @IsDateString()
  startDate!: string;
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
  @IsEnum(['STORY', 'TASK', 'BUG'], { each: true })
  type?: IssueType[];

  @ApiProperty({ required: false, description: 'Only cards with no assignee.' })
  @IsOptional()
  @ToBoolean()
  unassigned?: boolean;
}

export class SprintIssueRef {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true }) storyPoints!: number | null;
  @ApiProperty() addedAfterStart!: boolean;
}

export class SprintResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectKey!: string;
  @ApiProperty() name!: string;
  @ApiProperty() goal!: string;
  @ApiProperty() startDate!: string;
  @ApiProperty() endDate!: string;
  @ApiProperty({ enum: SprintStatus }) status!: SprintStatus;
  @ApiProperty({ nullable: true, description: 'Frozen at start; excludes issues added afterwards.' })
  committedPoints!: number | null;
  @ApiProperty({ nullable: true, description: 'Frozen at close; counts issues currently Done.' })
  completedPoints!: number | null;
  @ApiProperty({ description: 'Points of issues added after the sprint started.' })
  scopeAddedPoints!: number;
  @ApiProperty() issueCount!: number;
  @ApiProperty() unestimatedCount!: number;
  @ApiProperty({ type: [SprintIssueRef] }) issues!: SprintIssueRef[];
  @ApiProperty({ nullable: true }) startedAt!: string | null;
  @ApiProperty({ nullable: true }) closedAt!: string | null;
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
  @ApiProperty({ example: 'TO_DO' }) status!: string;
  @ApiProperty({ example: 'To Do' }) label!: string;
  @ApiProperty({ type: [BoardCard] }) cards!: BoardCard[];
}

export class BoardResponse {
  @ApiProperty({ nullable: true }) sprint!: SprintResponse | null;
  @ApiProperty({ type: [BoardColumn] }) columns!: BoardColumn[];
}
