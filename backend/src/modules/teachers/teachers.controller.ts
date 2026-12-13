import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { TeacherStatus } from '@prisma/client';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import {
  CreateAcademicHolidayDto,
  CreateTeacherDto,
  CreateTeacherLeaveDto,
  MarkTeacherAttendanceBatchDto,
  ProvisionTeacherPinDto,
  ReopenMonthDto,
  ReviewTeacherLeaveDto,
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

  // ==========================================
  // LEAVE PLANNER, HOLIDAYS, CALENDAR & PAYROLL
  // ==========================================

  @Get('leaves')
  @RequirePermissions('attendance:teacher')
  listLeaves(
    @Query('teacherCode') teacherCode?: string,
    @Query('month') month?: string,
    @Query('status') status?: string,
  ) {
    return this.teachersService.listTeacherLeaves({ teacherCode, month, status });
  }

  @Post('leaves')
  @RequirePermissions('attendance:teacher')
  createLeave(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateTeacherLeaveDto) {
    return this.teachersService.createTeacherLeave(actor, dto);
  }

  @Patch('leaves/:id/review')
  @RequirePermissions('teachers:write')
  reviewLeave(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewTeacherLeaveDto,
  ) {
    return this.teachersService.reviewTeacherLeave(actor, id, dto);
  }

  @Get('holidays')
  @RequirePermissions('attendance:teacher')
  listHolidays(@Query('month') month?: string) {
    return this.teachersService.listHolidays(month);
  }

  @Post('holidays')
  @RequirePermissions('teachers:write')
  createHoliday(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateAcademicHolidayDto) {
    return this.teachersService.upsertHoliday(actor, dto);
  }

  @Delete('holidays/:id')
  @RequirePermissions('teachers:write')
  deleteHoliday(@Param('id') id: string) {
    return this.teachersService.deleteHoliday(id);
  }

  @Get('calendar')
  @RequirePermissions('attendance:teacher')
  getCalendar(
    @Query('teacherCode') teacherCode: string,
    @Query('month') month?: string,
  ) {
    const monthKey = month || new Date().toISOString().slice(0, 7);
    return this.teachersService.getTeacherMonthlyCalendar(teacherCode, monthKey);
  }

  @Get('monthly-report')
  @RequirePermissions('reports:read')
  getMonthlyReport(@Query('month') month?: string) {
    const monthKey = month || new Date().toISOString().slice(0, 7);
    return this.teachersService.getTeacherMonthlyReport(monthKey);
  }

  @Get('monthly-report/export')
  @RequirePermissions('reports:export')
  async exportMonthlyPayroll(@Query('month') month?: string, @Res() res?: Response) {
    const monthKey = month || new Date().toISOString().slice(0, 7);
    const file = await this.teachersService.exportTeacherMonthlyPayroll(monthKey);
    res!.setHeader('Content-Type', file.contentType);
    res!.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res!.send(file.buffer);
  }

  @Post('months/:month/lock')
  @RequirePermissions('settings:manage')
  lockMonth(@CurrentUser() actor: AuthenticatedUser, @Param('month') month: string) {
    return this.teachersService.lockMonth(actor, month);
  }

  @Post('months/:month/reopen')
  @RequirePermissions('settings:manage')
  reopenMonth(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('month') month: string,
    @Body() dto: ReopenMonthDto,
  ) {
    return this.teachersService.reopenMonth(actor, month, dto.reason);
  }
}
