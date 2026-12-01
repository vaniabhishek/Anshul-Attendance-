import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { BiometricsService, SubjectType } from './biometrics.service';
import {
  EnrollBiometricDto,
  RecognizeVectorDto,
} from './dto/enroll-biometric.dto';

@Controller('biometrics')
export class BiometricsController {
  constructor(private readonly biometrics: BiometricsService) {}

  @Post('students/:id/enroll')
  @RequirePermissions('biometrics:enroll')
  async enrollStudent(
    @Param('id') id: string,
    @Body() dto: EnrollBiometricDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.biometrics.enrollStudent(id, dto, user.userId);
  }

  @Get('students/:id/status')
  @RequirePermissions('students:read')
  async studentStatus(@Param('id') id: string) {
    return this.biometrics.getStudentStatus(id);
  }

  @Delete('students/:id')
  @RequirePermissions('biometrics:delete')
  @HttpCode(HttpStatus.OK)
  async deleteStudent(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.biometrics.deleteStudentBiometrics(id, user.userId);
  }

  @Post('teachers/:id/enroll')
  @RequirePermissions('biometrics:enroll')
  async enrollTeacher(
    @Param('id') id: string,
    @Body() dto: EnrollBiometricDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.biometrics.enrollTeacher(id, dto, user.userId);
  }

  @Get('teachers/:id/status')
  @RequirePermissions('teachers:read')
  async teacherStatus(@Param('id') id: string) {
    return this.biometrics.getTeacherStatus(id);
  }

  @Delete('teachers/:id')
  @RequirePermissions('biometrics:delete')
  @HttpCode(HttpStatus.OK)
  async deleteTeacher(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.biometrics.deleteTeacherBiometrics(id, user.userId);
  }

  @Post('recognize/student')
  @RequirePermissions('attendance:mark')
  async recognizeStudent(@Body() body: RecognizeVectorDto) {
    return (
      (await this.biometrics.findMatchingStudent(
        body.vector,
        body.threshold,
      )) ?? { matched: false }
    );
  }

  @Post('recognize/teacher')
  @RequirePermissions('attendance:teacher')
  async recognizeTeacher(@Body() body: RecognizeVectorDto) {
    return (
      (await this.biometrics.findMatchingTeacher(
        body.vector,
        body.threshold,
      )) ?? { matched: false }
    );
  }

  @Get('sync-bundle')
  @RequirePermissions('biometrics:sync')
  async syncBundle(
    @Query('subjectType') subjectType?: SubjectType,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.biometrics.getSyncBundle({ subjectType, classId, sectionId });
  }
}
