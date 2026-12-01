import {
  IsString,
  IsNotEmpty,
  IsArray,
  IsNumber,
  IsBoolean,
  IsOptional,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class EnrollBiometricDto {
  @IsArray()
  @ArrayMinSize(192)
  @ArrayMaxSize(192)
  @IsNumber({}, { each: true })
  @Type(() => Number)
  embeddingVector!: number[];

  @IsBoolean()
  consentGiven!: boolean;

  @IsString()
  @IsNotEmpty()
  captureDevice!: string;

  @IsBoolean()
  livenessVerified!: boolean;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  posesCaptured?: string[];
}

export class RecognizeVectorDto {
  @IsArray()
  @ArrayMinSize(192)
  @ArrayMaxSize(192)
  @IsNumber({}, { each: true })
  @Type(() => Number)
  vector!: number[];

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  threshold?: number;
}
