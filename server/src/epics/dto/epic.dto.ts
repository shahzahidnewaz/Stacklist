import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateEpicDto {
  @ApiProperty({ example: 'Checkout redesign' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}

export class UpdateEpicDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}

export class AssignIssueDto {
  @ApiProperty({ example: 'ECOM-101' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  issueKey!: string;
}

export class AssignEpicDto {
  @ApiProperty({ example: ['ECOM-101', 'ECOM-102'] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  issueKeys!: string[];

  @ApiProperty({ example: 1, nullable: true, description: 'Epic number, or null to remove from an epic.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  epicNumber?: number | null;
}
