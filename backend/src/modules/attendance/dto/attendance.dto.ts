import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  AttendanceSessionMode,
  AttendanceStatus,
  VerificationMethod,
} from '@prisma/client';

export class CreateSessionDto {
  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  classId!: string;

  @IsUUID()
  sectionId!: string;

  @IsDateString()
  sessionDate!: string;

  @IsEnum(AttendanceSessionMode)
  @IsOptional()
  mode?: AttendanceSessionMode;

  @IsString()
  @IsOptional()
  clientSessionUuid?: string;
}

export class RecognizeInSessionDto {
  @IsArray()
  @ArrayMinSize(192)
  @ArrayMaxSize(192)
  @IsNumber({}, { each: true })
  @Type(() => Number)
  vector!: number[];

  @IsBoolean()
  @IsOptional()
  livenessVerified?: boolean;
}

export class MarkStudentRecordDto {
  @IsUUID()
  studentId!: string;

  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @IsEnum(VerificationMethod)
  @IsOptional()
  verificationMethod?: VerificationMethod;

  @IsNumber()
  @IsOptional()
  confidenceScore?: number;

  @IsString()
  @IsOptional()
  remarks?: string;

  @IsString()
  @IsOptional()
  clientRecordUuid?: string;
}

export class MarkStudentBulkDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  studentIds!: string[];

  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @IsEnum(VerificationMethod)
  @IsOptional()
  verificationMethod?: VerificationMethod;
}

export class OverrideRecordDto {
  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @IsString()
  @IsOptional()
  reason?: string;
}

export class SyncRecordItemDto {
  @IsString()
  clientRecordUuid!: string;

  @IsUUID()
  studentId!: string;

  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @IsEnum(VerificationMethod)
  verificationMethod!: VerificationMethod;

  @IsNumber()
  @IsOptional()
  confidenceScore?: number;

  @IsDateString()
  @IsOptional()
  markedAt?: string;

  @IsString()
  @IsOptional()
  remarks?: string;
}

export class SyncSessionItemDto {
  @IsString()
  clientSessionUuid!: string;

  @IsDateString()
  sessionDate!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  classId!: string;

  @IsUUID()
  sectionId!: string;

  @IsEnum(AttendanceSessionMode)
  mode!: AttendanceSessionMode;

  @IsBoolean()
  @IsOptional()
  submitted?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncRecordItemDto)
  records!: SyncRecordItemDto[];
}

export class SyncBatchDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncSessionItemDto)
  sessions!: SyncSessionItemDto[];
}
