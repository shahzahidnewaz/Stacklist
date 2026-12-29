import { ApiProperty } from '@nestjs/swagger';
import { SystemRole } from '@prisma/client';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'karim@stacklist.local' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Stacklist2026' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'nadia@stacklist.local' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Nadia Rahman' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'Stacklist2026', description: '8-64 characters, at least one letter and one digit.' })
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  password!: string;
}

export class RefreshDto {
  @ApiProperty({ required: false, description: 'Only needed by clients that cannot send cookies.' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class CreateUserDto {
  @ApiProperty({ example: 'rahim@stacklist.local' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Rahim Ahmed' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ enum: SystemRole })
  @IsEnum(SystemRole)
  role!: SystemRole;

  @ApiProperty({ description: 'Temporary password; the user must change it at first login.' })
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  temporaryPassword!: string;
}

export class UpdateUserDto {
  @ApiProperty({ enum: SystemRole, required: false })
  @IsOptional()
  @IsEnum(SystemRole)
  role?: SystemRole;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateProfileDto {
  @ApiProperty({ example: 'Karim Hossain' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ description: '8-64 characters, at least one letter and one digit.' })
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  newPassword!: string;
}

export class ListUsersQueryDto {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @ApiProperty({ required: false, default: 25, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  size = 25;
}

export class UserResponse {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: SystemRole }) role!: SystemRole;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() mustResetPw!: boolean;
  @ApiProperty() createdAt!: string;
}

export class LoginResponse {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ example: 900 }) expiresIn!: number;
  @ApiProperty({ type: UserResponse }) user!: UserResponse;
  @ApiProperty({ description: 'True when the user must set a new password before continuing.' })
  mustResetPw!: boolean;
}
