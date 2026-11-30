import { FaceEnrollmentStatus, StudentStatus } from '@prisma/client';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateStudentDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  studentCode?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  admissionNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  rollNumber!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsDateString()
  dateOfBirth!: string;

  @IsUUID('4')
  academicYearId!: string;

  @IsUUID('4')
  classId!: string;

  @IsUUID('4')
  sectionId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  guardianName!: string;

  @IsString()
  @Matches(/^[0-9+\-\s]{8,20}$/, { message: 'Guardian mobile must be a valid phone number' })
  guardianMobile!: string;

  @IsOptional()
  @IsEmail()
  guardianEmail?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\-\s]{8,20}$/, {
    message: 'Secondary guardian mobile must be a valid phone number',
  })
  secondaryGuardianMobile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;
}

export class UpdateStudentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  rollNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsUUID('4')
  academicYearId?: string;

  @IsOptional()
  @IsUUID('4')
  classId?: string;

  @IsOptional()
  @IsUUID('4')
  sectionId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  guardianName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\-\s]{8,20}$/)
  guardianMobile?: string;

  @IsOptional()
  @IsEmail()
  guardianEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  secondaryGuardianMobile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @IsOptional()
  @IsEnum(FaceEnrollmentStatus)
  faceEnrollmentStatus?: FaceEnrollmentStatus;
}
