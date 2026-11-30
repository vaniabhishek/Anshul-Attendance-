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
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import {
  AllocateStudentsDto,
  AllocateTeacherDto,
  CreateAcademicYearDto,
  CreateClassDto,
  CreateSectionDto,
  UpdateAcademicYearDto,
  UpdateClassDto,
  UpdateSchoolProfileDto,
  UpdateSectionDto,
} from './dto/masters.dto';
import { MastersService } from './masters.service';

@Controller('masters')
export class MastersController {
  constructor(private readonly mastersService: MastersService) {}

  @Get('school-profile')
  @RequirePermissions('masters:read')
  getSchoolProfile() {
    return this.mastersService.getSchoolProfile();
  }

  @Patch('school-profile')
  @RequirePermissions('masters:write')
  updateSchoolProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateSchoolProfileDto,
  ) {
    return this.mastersService.updateSchoolProfile(actor, dto);
  }

  // Academic Years
  @Get('academic-years')
  @RequirePermissions('masters:read')
  listAcademicYears() {
    return this.mastersService.listAcademicYears();
  }

  @Post('academic-years')
  @RequirePermissions('masters:write')
  createAcademicYear(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateAcademicYearDto,
  ) {
    return this.mastersService.createAcademicYear(actor, dto);
  }

  @Patch('academic-years/:id')
  @RequirePermissions('masters:write')
  updateAcademicYear(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAcademicYearDto,
  ) {
    return this.mastersService.updateAcademicYear(actor, id, dto);
  }

  @Delete('academic-years/:id')
  @RequirePermissions('masters:write')
  deleteAcademicYear(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.mastersService.deleteAcademicYear(actor, id);
  }

  // Classes
  @Get('classes')
  @RequirePermissions('masters:read')
  listClasses(
    @Query('academicYearId') academicYearId?: string,
    @Query('search') search?: string,
  ) {
    return this.mastersService.listClasses({ academicYearId, search });
  }

  @Post('classes')
  @RequirePermissions('masters:write')
  createClass(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateClassDto) {
    return this.mastersService.createClass(actor, dto);
  }

  @Patch('classes/:id')
  @RequirePermissions('masters:write')
  updateClass(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateClassDto,
  ) {
    return this.mastersService.updateClass(actor, id, dto);
  }

  @Delete('classes/:id')
  @RequirePermissions('masters:write')
  deleteClass(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.mastersService.deleteClass(actor, id);
  }

  // Sections
  @Get('sections')
  @RequirePermissions('masters:read')
  listSections(
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Query('search') search?: string,
  ) {
    return this.mastersService.listSections({ academicYearId, classId, search });
  }

  @Post('sections')
  @RequirePermissions('masters:write')
  createSection(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateSectionDto) {
    return this.mastersService.createSection(actor, dto);
  }

  @Patch('sections/:id')
  @RequirePermissions('masters:write')
  updateSection(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSectionDto,
  ) {
    return this.mastersService.updateSection(actor, id, dto);
  }

  @Delete('sections/:id')
  @RequirePermissions('masters:write')
  deleteSection(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.mastersService.deleteSection(actor, id);
  }

  // Allocations & Lookups
  @Get('allocations/overview')
  @RequirePermissions('masters:read')
  getAllocationOverview(
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.mastersService.getAllocationOverview({ academicYearId, classId, sectionId });
  }

  @Post('allocations/students')
  @RequirePermissions('masters:write')
  allocateStudents(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: AllocateStudentsDto,
  ) {
    return this.mastersService.allocateStudents(actor, dto);
  }

  @Post('allocations/teachers')
  @RequirePermissions('masters:write')
  allocateTeacher(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: AllocateTeacherDto,
  ) {
    return this.mastersService.allocateTeacher(actor, dto);
  }

  @Delete('allocations/teachers/:id')
  @RequirePermissions('masters:write')
  removeTeacherAllocation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.mastersService.removeTeacherAllocation(actor, id);
  }

  @Get('lookups/teachers')
  @RequirePermissions('masters:read')
  listTeachersLookup() {
    return this.mastersService.listTeachersLookup();
  }

  @Get('lookups/students')
  @RequirePermissions('masters:read')
  listStudentsLookup(
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.mastersService.listStudentsLookup({ academicYearId, classId, sectionId });
  }

  // Sample Import & Multi-format Export
  @Get('import/sample')
  @RequirePermissions('masters:read')
  async downloadSample(
    @Query('format') format: string = 'xlsx',
    @Res() res: Response,
  ) {
    const normalized = format === 'csv' ? 'csv' : 'xlsx';
    const file = await this.mastersService.getSampleTemplate(normalized);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Post('import')
  @RequirePermissions('masters:write')
  @UseInterceptors(FileInterceptor('file'))
  async importMasters(
    @CurrentUser() actor: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Please upload an .xlsx or .csv file.');
    }
    return this.mastersService.importMasters(actor, file.buffer, file.originalname);
  }

  @Get('export')
  @RequirePermissions('masters:read')
  async exportMasters(
    @Query('format') format: string = 'xlsx',
    @Query('academicYearId') academicYearId?: string,
    @Query('classId') classId?: string,
    @Res() res?: Response,
  ) {
    const allowed = ['xlsx', 'csv', 'pdf'] as const;
    const normalized = allowed.includes(format as (typeof allowed)[number])
      ? (format as 'xlsx' | 'csv' | 'pdf')
      : 'xlsx';
    const file = await this.mastersService.exportMasters({
      format: normalized,
      academicYearId,
      classId,
    });
    res!.setHeader('Content-Type', file.contentType);
    res!.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res!.send(file.buffer);
  }
}
