import { AttendanceStatus, TeacherStatus, VerificationMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class TeacherAllocationInputDto {
  @IsUUID('4')
  academicYearId!: string;

  @IsUUID('4')
  classId!: string;

  @IsUUID('4')
  sectionId!: string;

  @IsOptional()
  @IsBoolean()
  isClassTeacher?: boolean;
}

export class CreateTeacherDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  teacherCode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @Matches(/^[0-9+\-\s]{8,20}$/, { message: 'Mobile must be a valid phone number' })
  mobile!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsEnum(TeacherStatus)
  status?: TeacherStatus;

  @IsOptional()
  @IsBoolean()
  createLoginAccount?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  loginUsername?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'Login PIN must be 4 to 6 digits' })
  loginPin?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TeacherAllocationInputDto)
  allocations?: TeacherAllocationInputDto[];
}

export class UpdateTeacherDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\-\s]{8,20}$/)
  mobile?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsEnum(TeacherStatus)
  status?: TeacherStatus;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TeacherAllocationInputDto)
  allocations?: TeacherAllocationInputDto[];
}

export class ProvisionTeacherPinDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  username?: string;

  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'PIN must be 4 to 6 digits' })
  pin!: string;
}

export class MarkTeacherAttendanceItemDto {
  @IsUUID('4')
  teacherId!: string;

  @IsEnum(AttendanceStatus)
  status!: AttendanceStatus;

  @IsOptional()
  @IsEnum(VerificationMethod)
  verificationMethod?: VerificationMethod;

  @IsOptional()
  @IsDateString()
  checkInTime?: string;

  @IsOptional()
  @IsDateString()
  checkOutTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  remarks?: string;
}

export class MarkTeacherAttendanceBatchDto {
  @IsDateString()
  attendanceDate!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => MarkTeacherAttendanceItemDto)
  records!: MarkTeacherAttendanceItemDto[];
}

export class TeacherClockDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  teacherCode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  remarks?: string;
}

export class CreateTeacherLeaveDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  teacherCode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(30)
  leaveType!: string; // CASUAL, SICK, EMERGENCY, UNPAID, OFFICIAL_DUTY

  @IsDateString()
  fromDate!: string;

  @IsDateString()
  toDate!: string;

  @IsOptional()
  @IsBoolean()
  isHalfDay?: boolean;

  @IsString()
  @MinLength(3)
  @MaxLength(400)
  reason!: string;
}

export class ReviewTeacherLeaveDto {
  @IsString()
  @Matches(/^(APPROVED|REJECTED)$/, { message: 'Decision must be APPROVED or REJECTED' })
  decision!: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  adminRemarks?: string;
}

export class CreateAcademicHolidayDto {
  @IsDateString()
  holidayDate!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  holidayType?: string;

  @IsOptional()
  @IsBoolean()
  isWorking?: boolean;
}

export class ReopenMonthDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
