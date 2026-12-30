import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'REVIEWER', description: 'Uppercase letters, digits and underscores.' })
  @IsString()
  @MaxLength(50)
  key!: string;

  @ApiProperty({ example: 'Reviewers' })
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

export class UpdateRoleDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

export class SchemeEntryDto {
  @ApiProperty({ example: 'DEVELOPER' })
  @IsString()
  roleKey!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  permissions!: string[];
}

export class UpdateSchemeDto {
  @ApiProperty({ type: [SchemeEntryDto] })
  @IsArray()
  @ArrayNotEmpty()
  roles!: SchemeEntryDto[];
}
