import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { NotificationChannel, NotificationEventType } from '@prisma/client';

export class UpsertTemplateDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(NotificationChannel)
  channel!: NotificationChannel;

  @IsEnum(NotificationEventType)
  eventType!: NotificationEventType;

  @IsString()
  @IsOptional()
  dltTemplateId?: string;

  @IsString()
  @IsOptional()
  dltSenderId?: string;

  @IsString()
  @IsOptional()
  subjectTemplate?: string;

  @IsString()
  @IsNotEmpty()
  bodyTemplate!: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpsertRuleDto {
  @IsEnum(NotificationEventType)
  eventType!: NotificationEventType;

  @IsBoolean()
  enableEmail!: boolean;

  @IsBoolean()
  enableSms!: boolean;

  @IsInt()
  @Min(0)
  @IsOptional()
  sendDelayMinutes?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class SendTestNotificationDto {
  @IsEnum(NotificationChannel)
  channel!: NotificationChannel;

  @IsString()
  @IsNotEmpty()
  recipientAddress!: string;

  @IsString()
  @IsOptional()
  subject?: string;

  @IsString()
  @IsNotEmpty()
  message!: string;

  @IsString()
  @IsOptional()
  dltTemplateId?: string;
}
