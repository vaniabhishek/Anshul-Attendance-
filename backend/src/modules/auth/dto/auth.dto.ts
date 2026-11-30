import { DevicePlatform } from '@prisma/client';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class PinLoginDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  username!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'PIN must be exactly 6 digits' })
  pin!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  deviceIdentifier!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  deviceName!: string;

  @IsEnum(DevicePlatform)
  platform!: DevicePlatform;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  appVersion?: string;
}

export class ResetOwnPinDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Current PIN must be exactly 6 digits' })
  currentPin!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'New PIN must be exactly 6 digits' })
  newPin!: string;
}

export class AdminResetPinDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'New PIN must be exactly 6 digits' })
  newPin!: string;
}
