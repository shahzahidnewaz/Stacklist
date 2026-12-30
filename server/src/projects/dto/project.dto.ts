import { ApiProperty } from '@nestjs/swagger';
import { ProjectRole } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToBoolean, ToInt } from '../../common/transforms';

export class CreateProjectDto {
  @ApiProperty({ example: 'ECOM', description: '2-10 uppercase letters. Stored uppercase.' })
  @IsString()
  @MaxLength(20)
  key!: string;

  @ApiProperty({ example: 'E-Commerce Platform' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  objectives?: string;

  @ApiProperty({ example: '2026-11-02' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2027-01-22' })
  @IsDateString()
  endDate!: string;

  @ApiProperty({ required: false, description: 'Organization to create the project in.' })
  @IsOptional()
  @IsString()
  organizationId?: string;
}

export class UpdateProjectDto {
  @ApiProperty({ required: false, description: 'Rejected: the key is immutable after creation.' })
  @IsOptional()
  @IsString()
  key?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  objectives?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({ required: false, example: 'Asia/Dhaka' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isArchived?: boolean;
}

export class AddMemberDto {
  @ApiProperty({ example: '4', description: 'User id, as returned by the user endpoints.' })
  @IsString()
  userId!: string;

  @ApiProperty({ enum: ProjectRole, default: ProjectRole.MEMBER })
  @IsEnum(ProjectRole)
  role: ProjectRole = ProjectRole.MEMBER;
}

export class UpdateMemberDto {
  @ApiProperty({ enum: ProjectRole })
  @IsEnum(ProjectRole)
  role!: ProjectRole;
}

export class SaveBoardDto {
  @ApiProperty({ description: 'Column and panel layout for this project board.' })
  @IsObject()
  config!: Record<string, unknown>;
}

export class ListProjectsQueryDto {
  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  includeArchived = false;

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

export class ProjectMemberResponse {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() role!: string;
  @ApiProperty({ enum: ProjectRole }) projectRole!: ProjectRole;
  @ApiProperty() addedAt!: string;
}

export class ProjectResponse {
  @ApiProperty() id!: string;
  @ApiProperty() key!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty() objectives!: string;
  @ApiProperty() startDate!: string;
  @ApiProperty() endDate!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty() isArchived!: boolean;
  @ApiProperty() nextIssueNumber!: number;
  @ApiProperty() organization!: { id: string; name: string };
  @ApiProperty() manager!: ProjectMemberResponse;
  @ApiProperty({ type: [ProjectMemberResponse] }) members!: ProjectMemberResponse[];
  @ApiProperty({ enum: ProjectRole, nullable: true }) myRole!: ProjectRole | null;
  @ApiProperty() createdAt!: string;
}
