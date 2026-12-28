import { ApiProperty } from '@nestjs/swagger';
import { IssueStatus, IssueType, Priority, Severity } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ToArray, ToBoolean, ToInt } from '../../common/transforms';

export class BugDetailsDto {
  @ApiProperty({ example: 'Staging, Chrome 130' })
  @IsString()
  @MaxLength(255)
  environment!: string;

  @ApiProperty({ example: '1. Open the registration page\n2. Submit twice' })
  @IsString()
  stepsToReproduce!: string;

  @ApiProperty({ example: 'The second submission is rejected.' })
  @IsString()
  expectedResult!: string;

  @ApiProperty({ example: 'Two accounts are created.' })
  @IsString()
  actualResult!: string;

  @ApiProperty({ enum: Severity })
  @IsEnum(Severity)
  severity!: Severity;
}

export class CreateIssueDto {
  @ApiProperty({ enum: IssueType })
  @IsEnum(IssueType)
  type!: IssueType;

  @ApiProperty({ example: 'Customer registration' })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: Priority, required: false, default: Priority.MEDIUM })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiProperty({ required: false, description: '1, 2, 3, 5, 8, 13 or 21.' })
  @IsOptional()
  @IsInt()
  storyPoints?: number;

  @ApiProperty({ required: false, description: 'User id; must be a project member.' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiProperty({ required: false, description: 'Required when type is BUG.' })
  @ValidateIf((dto: CreateIssueDto) => dto.type === IssueType.BUG)
  @ValidateNested()
  @Type(() => BugDetailsDto)
  bugDetails?: BugDetailsDto;
}

export class UpdateIssueDto {
  @ApiProperty({ required: false, description: 'Rejected: the type cannot change after creation.' })
  @IsOptional()
  @IsEnum(IssueType)
  type?: IssueType;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: IssueStatus, required: false, description: 'Validated against the workflow table.' })
  @IsOptional()
  @IsEnum(IssueStatus)
  status?: IssueStatus;

  @ApiProperty({ enum: Priority, required: false })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiProperty({ required: false, description: '1, 2, 3, 5, 8, 13 or 21, or null to clear.' })
  @IsOptional()
  @IsInt()
  storyPoints?: number | null;

  @ApiProperty({ required: false, description: 'User id, or null to unassign.' })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @ValidateNested()
  @Type(() => BugDetailsDto)
  bugDetails?: BugDetailsDto;
}

export class TransitionIssueDto {
  @ApiProperty({ enum: IssueStatus })
  @IsEnum(IssueStatus)
  to!: IssueStatus;
}

export class RankIssueDto {
  @ApiProperty({ description: 'The issue to move.' })
  @IsString()
  issueKey!: string;

  @ApiProperty({ required: false, description: 'Place before this issue.' })
  @IsOptional()
  @IsString()
  beforeKey?: string;

  @ApiProperty({ required: false, description: 'Place after this issue.' })
  @IsOptional()
  @IsString()
  afterKey?: string;
}

export class SearchIssuesQueryDto {
  @ApiProperty({ required: false, description: 'Project key; omit to search every project the caller belongs to.' })
  @IsOptional()
  @IsString()
  project?: string;

  @ApiProperty({ required: false, description: 'Issue key or title fragment.' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiProperty({ enum: IssueType, isArray: true, required: false })
  @IsOptional()
  @ToArray()
  @IsArray()
  @IsEnum(IssueType, { each: true })
  type?: IssueType[];

  @ApiProperty({ enum: IssueStatus, isArray: true, required: false })
  @IsOptional()
  @ToArray()
  @IsArray()
  @IsEnum(IssueStatus, { each: true })
  status?: IssueStatus[];

  @ApiProperty({ enum: Priority, isArray: true, required: false })
  @IsOptional()
  @ToArray()
  @IsArray()
  @IsEnum(Priority, { each: true })
  priority?: Priority[];

  @ApiProperty({ required: false, description: 'User id.' })
  @IsOptional()
  @IsString()
  assignee?: string;

  @ApiProperty({ required: false, description: 'Only issues with no assignee.' })
  @IsOptional()
  @ToBoolean()
  unassigned?: boolean;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, default: 25, maximum: 100 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(100)
  size = 25;
}

export class IssueUserRef {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
}

export class IssueResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'ECOM-101' }) key!: string;
  @ApiProperty() projectKey!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ enum: IssueType }) type!: IssueType;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: IssueStatus }) status!: IssueStatus;
  @ApiProperty({ enum: Priority }) priority!: Priority;
  @ApiProperty({ nullable: true }) storyPoints!: number | null;
  @ApiProperty({ nullable: true, type: IssueUserRef }) assignee!: IssueUserRef | null;
  @ApiProperty({ type: IssueUserRef }) reporter!: IssueUserRef;
  @ApiProperty() backlogRank!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ nullable: true }) sprint!: { id: string; name: string } | null;
  @ApiProperty({ nullable: true }) bugDetails!: BugDetailsDto | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
  @ApiProperty({ nullable: true }) doneAt!: string | null;
}
