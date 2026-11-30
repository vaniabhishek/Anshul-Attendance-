import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { FaceEnrollmentStatus, StudentStatus } from '@prisma/client';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CreateStudentDto, UpdateStudentDto } from './dto/students.dto';
import { StudentsService } from './students.service';

@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Get()
  @RequirePermissions('students:read')
  listStudents(
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('status') status?: StudentStatus,
    @Query('faceEnrollmentStatus') faceEnrollmentStatus?: FaceEnrollmentStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.studentsService.listStudents({
      academicYearId,
      classId,
      sectionId,
      status,
      faceEnrollmentStatus,
      search,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
    });
  }

  @Get('import/sample')
  @RequirePermissions('students:read')
  async downloadSample(@Query('format') format: string = 'xlsx', @Res() res: Response) {
    const normalized = format === 'csv' ? 'csv' : 'xlsx';
    const file = await this.studentsService.getSampleTemplate(normalized);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Post('import')
  @RequirePermissions('students:write')
  @UseInterceptors(FileInterceptor('file'))
  importStudents(
    @CurrentUser() actor: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Please upload an .xlsx or .csv file.');
    }
    return this.studentsService.importStudents(actor, file.buffer, file.originalname);
  }

  @Get('export')
  @RequirePermissions('students:read')
  async exportStudents(
    @Query('format') format: string = 'xlsx',
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('status') status?: StudentStatus,
    @Query('faceEnrollmentStatus') faceEnrollmentStatus?: FaceEnrollmentStatus,
    @Query('search') search?: string,
    @Res() res?: Response,
  ) {
    const allowed = ['xlsx', 'csv', 'pdf'] as const;
    const normalized = allowed.includes(format as (typeof allowed)[number])
      ? (format as 'xlsx' | 'csv' | 'pdf')
      : 'xlsx';
    const file = await this.studentsService.exportStudents(
      { academicYearId, classId, sectionId, status, faceEnrollmentStatus, search },
      normalized,
    );
    res!.setHeader('Content-Type', file.contentType);
    res!.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res!.send(file.buffer);
  }

  @Get(':id')
  @RequirePermissions('students:read')
  getStudent(@Param('id') id: string) {
    return this.studentsService.getStudent(id);
  }

  @Get(':id/attendance')
  @RequirePermissions('students:read')
  getAttendanceHistory(
    @Param('id') id: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.studentsService.getStudentAttendanceHistory(id, { fromDate, toDate });
  }

  @Post()
  @RequirePermissions('students:write')
  createStudent(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateStudentDto) {
    return this.studentsService.createStudent(actor, dto);
  }

  @Patch(':id')
  @RequirePermissions('students:write')
  updateStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.studentsService.updateStudent(actor, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('students:write')
  deactivateStudent(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.studentsService.deactivateStudent(actor, id);
  }
}
