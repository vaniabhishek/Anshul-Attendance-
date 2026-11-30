import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateSchoolProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  schoolName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  timezone?: string;
}

export class CreateAcademicYearDto {
  @IsString()
  @MinLength(4)
  @MaxLength(30)
  name!: string;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class UpdateAcademicYearDto {
  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(30)
  name?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class CreateClassDto {
  @IsUUID('4')
  academicYearId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  numericOrder!: number;
}

export class UpdateClassDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  numericOrder?: number;
}

export class CreateSectionDto {
  @IsUUID('4')
  classId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  roomNumber?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @IsOptional()
  @IsUUID('4')
  classTeacherId?: string;
}

export class UpdateSectionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  roomNumber?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @IsOptional()
  @IsUUID('4')
  classTeacherId?: string | null;
}

export class AllocateStudentsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  studentIds!: string[];

  @IsUUID('4')
  academicYearId!: string;

  @IsUUID('4')
  classId!: string;

  @IsUUID('4')
  sectionId!: string;
}

export class AllocateTeacherDto {
  @IsUUID('4')
  teacherId!: string;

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
