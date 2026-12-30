import { ApiProperty } from '@nestjs/swagger';
import { SprintStatus } from '@prisma/client';
import { IsDateString, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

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
