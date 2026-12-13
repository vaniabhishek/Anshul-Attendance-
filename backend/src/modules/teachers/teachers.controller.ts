import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { TeacherStatus } from '@prisma/client';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import {
  CreateTeacherDto,
  MarkTeacherAttendanceBatchDto,
  ProvisionTeacherPinDto,
  TeacherClockDto,
  UpdateTeacherDto,
} from './dto/teachers.dto';
import { TeachersService } from './teachers.service';

@Controller('teachers')
export class TeachersController {
  constructor(private readonly teachersService: TeachersService) {}

  @Get()
  @RequirePermissions('teachers:read')
  listTeachers(
    @Query('status') status?: TeacherStatus,
    @Query('search') search?: string,
  ) {
    return this.teachersService.listTeachers({ status, search });
  }

  @Post()
  @RequirePermissions('teachers:write')
  createTeacher(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateTeacherDto) {
    return this.teachersService.createTeacher(actor, dto);
  }

  @Patch(':id')
  @RequirePermissions('teachers:write')
  updateTeacher(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateTeacherDto,
  ) {
    return this.teachersService.updateTeacher(actor, id, dto);
  }

  @Post(':id/pin')
  @RequirePermissions('teachers:write')
  provisionPin(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ProvisionTeacherPinDto,
  ) {
    return this.teachersService.provisionOrResetPin(actor, id, dto);
  }

  @Get('attendance')
  @RequirePermissions('attendance:teacher')
  getAttendance(@Query('date') date?: string) {
    const dateStr = date || new Date().toISOString().slice(0, 10);
    return this.teachersService.getTeacherAttendanceByDate(dateStr);
  }

  @Post('attendance')
  @RequirePermissions('attendance:teacher')
  markAttendance(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: MarkTeacherAttendanceBatchDto,
  ) {
    return this.teachersService.markTeacherAttendance(actor, dto);
  }

  @Get('clock-status')
  @RequirePermissions('attendance:teacher')
  getClockStatus(@Query('teacherCode') teacherCode: string) {
    return this.teachersService.getTeacherClockStatus(teacherCode);
  }

  @Post('clock-in')
  @RequirePermissions('attendance:teacher')
  clockIn(@CurrentUser() actor: AuthenticatedUser, @Body() dto: TeacherClockDto) {
    return this.teachersService.clockInTeacher(actor, dto);
  }

  @Post('clock-out')
  @RequirePermissions('attendance:teacher')
  clockOut(@CurrentUser() actor: AuthenticatedUser, @Body() dto: TeacherClockDto) {
    return this.teachersService.clockOutTeacher(actor, dto);
  }

  @Get('attendance/export')
  @RequirePermissions('attendance:teacher')
  async exportAttendance(
    @Query('date') date?: string,
    @Query('format') format: string = 'xlsx',
    @Res() res?: Response,
  ) {
    const dateStr = date || new Date().toISOString().slice(0, 10);
    const allowed = ['xlsx', 'csv', 'pdf'] as const;
    const normalized = allowed.includes(format as (typeof allowed)[number])
      ? (format as 'xlsx' | 'csv' | 'pdf')
      : 'xlsx';
    const file = await this.teachersService.exportTeacherAttendance(dateStr, normalized);
    res!.setHeader('Content-Type', file.contentType);
    res!.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res!.send(file.buffer);
  }
}
