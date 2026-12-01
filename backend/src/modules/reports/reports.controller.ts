import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('class-summary')
  @RequirePermissions('reports:read')
  getClassSummary(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('classId') classId?: string,
    @Query('sectionId') sectionId?: string,
  ) {
    return this.reports.getClassSummaryReport({ from, to, classId, sectionId });
  }

  @Get('low-attendance')
  @RequirePermissions('reports:read')
  getLowAttendance(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('threshold') threshold?: string,
  ) {
    return this.reports.getLowAttendanceStudents({
      from,
      to,
      threshold: threshold ? Number(threshold) : 75,
    });
  }

  @Get('export')
  @RequirePermissions('reports:read')
  async exportReport(
    @Query('format') format: 'xlsx' | 'csv' | 'pdf' = 'xlsx',
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('classId') classId: string | undefined,
    @Query('sectionId') sectionId: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.reports.exportClassReport(format, {
      from,
      to,
      classId,
      sectionId,
    });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    res.send(file.buffer);
  }
}
