import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { AttendanceService } from './attendance.service';
import {
  CreateSessionDto,
  MarkStudentBulkDto,
  MarkStudentRecordDto,
  OverrideRecordDto,
  RecognizeInSessionDto,
  SyncBatchDto,
} from './dto/attendance.dto';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('sessions')
  @RequirePermissions('attendance:review')
  listSessions(
    @Query('date') date?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('status') status?: string,
  ) {
    return this.attendance.listSessions({ date, classId, sectionId, status });
  }

  @Post('sessions')
  @RequirePermissions('attendance:mark')
  createOrGetSession(
    @Body() dto: CreateSessionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.createOrGetSession(dto, user.userId, user.deviceId);
  }

  @Get('sessions/:id')
  @RequirePermissions('attendance:review')
  getSessionDetail(@Param('id') id: string) {
    return this.attendance.getSessionDetail(id);
  }

  @Post('sessions/:id/recognize')
  @RequirePermissions('attendance:mark')
  recognizeInSession(
    @Param('id') id: string,
    @Body() dto: RecognizeInSessionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.recognizeInSession(id, dto, user.userId);
  }

  @Post('sessions/:id/manual')
  @RequirePermissions('attendance:mark')
  markManual(
    @Param('id') id: string,
    @Body() dto: MarkStudentRecordDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.markManualRecord(id, dto, user.userId);
  }

  @Post('sessions/:id/manual-bulk')
  @RequirePermissions('attendance:mark')
  markManualBulk(
    @Param('id') id: string,
    @Body() dto: MarkStudentBulkDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.markManualBulk(id, dto, user.userId);
  }

  @Post('sessions/:id/submit')
  @RequirePermissions('attendance:review')
  submitSession(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.submitSession(id, user.userId);
  }

  @Patch('records/:recordId')
  @RequirePermissions('attendance:review')
  overrideRecord(
    @Param('recordId') recordId: string,
    @Body() dto: OverrideRecordDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.overrideRecord(recordId, dto, user.userId);
  }

  @Get('modifications')
  @RequirePermissions('attendance:review')
  getModifications(@Query('limit') limit?: string) {
    return this.attendance.getModificationLogs(limit ? Number(limit) : 50);
  }

  @Post('sync')
  @RequirePermissions('attendance:mark')
  syncBatch(
    @Body() dto: SyncBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendance.syncOfflineBatch(dto, user.userId, user.deviceId);
  }
}
