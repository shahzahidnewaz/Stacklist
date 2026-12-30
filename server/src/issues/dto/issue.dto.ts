import { ApiProperty } from '@nestjs/swagger';
import { IssueStatus, IssueType, LinkKind, Priority } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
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

  @ApiProperty({ enum: Priority })
  @IsEnum(Priority)
  severity!: Priority;
}

export class CreateIssueDto {
  @ApiProperty({ enum: IssueType })
  @IsEnum(IssueType)
  type!: IssueType;

  @ApiProperty({ example: 'Customer registration' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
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

  @ApiProperty({ required: false, description: '1, 2, 3, 5, 8 or 13.' })
  @IsOptional()
  @IsInt()
  storyPoints?: number;

  @ApiProperty({ required: false, description: 'Estimated effort in minutes.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimateMinutes?: number;

  @ApiProperty({ required: false, description: 'User id; must be a project member.' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiProperty({ required: false, description: 'Epic number within the project.' })
  @IsOptional()
  @IsInt()
  epicNumber?: number;

  @ApiProperty({ required: false, description: 'Key of the parent issue.' })
  @IsOptional()
  @IsString()
  parentKey?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  labels?: string[];

  @ApiProperty({ required: false, description: 'Required when type is BUG.' })
  @ValidateIf((dto: CreateIssueDto) => dto.type === IssueType.BUG)
  @IsDefined()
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
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: IssueStatus, required: false, description: 'Any status is reachable from any other.' })
  @IsOptional()
  @IsEnum(IssueStatus)
  status?: IssueStatus;

  @ApiProperty({ enum: Priority, required: false })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiProperty({ required: false, description: '1, 2, 3, 5, 8 or 13, or null to clear.' })
  @IsOptional()
  @IsInt()
  storyPoints?: number | null;

  @ApiProperty({ required: false, description: 'Minutes, or null to clear.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimateMinutes?: number | null;

  @ApiProperty({ required: false, description: 'User id, or null to unassign.' })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;

  @ApiProperty({ required: false, description: 'Epic number, or null to clear.' })
  @IsOptional()
  @IsInt()
  epicNumber?: number | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  labels?: string[];

  @ApiProperty({ required: false, description: 'Note left when sending work back from review.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNote?: string | null;

  @ApiProperty({ required: false, description: 'Which panel of the board holds this card.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sideColumn?: string | null;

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

  @ApiProperty({ required: false, description: 'Why the work went back, when returning from review.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNote?: string;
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

export class MoveIssueDto {
  @ApiProperty({ required: false, description: 'Sprint id, or null to return to the backlog.' })
  @IsOptional()
  @IsString()
  sprintId?: string | null;
}

export class CreateLinkDto {
  @ApiProperty({ description: 'Key of the issue to link to.' })
  @IsString()
  toKey!: string;

  @ApiProperty({ enum: LinkKind })
  @IsEnum(LinkKind)
  kind!: LinkKind;
}

export class CreateCommentDto {
  @ApiProperty()
  @IsString()
  @MaxLength(5000)
  body!: string;
}

export class UpdateCommentDto {
  @ApiProperty()
  @IsString()
  @MaxLength(5000)
  body!: string;
}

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

export class CreateTimeLogDto {
  @ApiProperty({ description: 'Minutes spent.' })
  @IsInt()
  @Min(1)
  @Max(24 * 60)
  minutes!: number;

  @ApiProperty({ required: false, description: 'Defaults to today.' })
  @IsOptional()
  @IsDateString()
  spentOn?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class StartTimerDto {
  @ApiProperty({ required: false, description: 'Auto-stop after this many minutes; defaults to 120.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24 * 60)
  limitMinutes?: number;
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

  @ApiProperty({ required: false, description: 'Epic number.' })
  @IsOptional()
  @ToInt()
  @IsInt()
  epic?: number;

  @ApiProperty({ required: false, description: 'Sprint id.' })
  @IsOptional()
  @IsString()
  sprint?: string;

  @ApiProperty({ required: false, description: 'Only issues not in any sprint.' })
  @IsOptional()
  @ToBoolean()
  backlog?: boolean;

  @ApiProperty({ required: false, description: 'Only issues whose due date has passed and are not Done.' })
  @IsOptional()
  @ToBoolean()
  overdue?: boolean;

  @ApiProperty({ required: false, description: 'Only issues with no epic.' })
  @IsOptional()
  @ToBoolean()
  noEpic?: boolean;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, default: 25, maximum: 500 })
  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(1)
  @Max(500)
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
  @ApiProperty({ nullable: true }) estimateMinutes!: number | null;
  @ApiProperty({ nullable: true }) dueDate!: string | null;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty({ nullable: true, type: IssueUserRef }) assignee!: IssueUserRef | null;
  @ApiProperty({ type: IssueUserRef }) reporter!: IssueUserRef;
  @ApiProperty() version!: number;
  @ApiProperty({ nullable: true }) sprint!: { id: string; name: string } | null;
  @ApiProperty({ nullable: true }) epic!: { number: number; name: string } | null;
  @ApiProperty({ nullable: true }) parentKey!: string | null;
  @ApiProperty({ nullable: true }) bugDetails!: BugDetailsDto | null;
  @ApiProperty({ nullable: true }) reviewNote!: string | null;
  @ApiProperty({ nullable: true }) reopenedAt!: string | null;
  @ApiProperty({ nullable: true }) sideColumn!: string | null;
  @ApiProperty({ nullable: true }) timerStartedAt!: string | null;
  @ApiProperty({ nullable: true }) timerLimitMinutes!: number | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
  @ApiProperty({ nullable: true }) doneAt!: string | null;
}
