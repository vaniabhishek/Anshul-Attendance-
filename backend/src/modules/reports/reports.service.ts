import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');
import { formatDateDDMMYY } from '../../common/utils/date-format';
import { PrismaService } from '../../prisma/prisma.module';

export interface ClassReportRow {
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  totalStudents: number;
  present: number;
  late: number;
  absent: number;
  leave: number;
  attendanceRate: number;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseRange(from?: string, to?: string) {
    const now = new Date();
    const start = from
      ? new Date(from)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 30));
    const end = to
      ? new Date(to)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return { start, end };
  }

  async getClassSummaryReport(params: {
    from?: string;
    to?: string;
    classId?: string;
    sectionId?: string;
  }) {
    const { start, end } = this.parseRange(params.from, params.to);
    const sections = await this.prisma.sectionMaster.findMany({
      where: {
        ...(params.sectionId ? { id: params.sectionId } : {}),
        ...(params.classId ? { classId: params.classId } : {}),
      },
      include: {
        classMaster: { select: { id: true, name: true, numericOrder: true } },
        _count: { select: { students: true } },
      },
      orderBy: [{ classMaster: { numericOrder: 'asc' } }, { name: 'asc' }],
    });

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        attendanceDate: { gte: start, lte: end },
        student: {
          ...(params.classId ? { classId: params.classId } : {}),
          ...(params.sectionId ? { sectionId: params.sectionId } : {}),
        },
      },
      select: {
        status: true,
        student: { select: { sectionId: true } },
      },
    });

    const bySection = new Map<
      string,
      { present: number; late: number; absent: number; leave: number }
    >();
    for (const r of records) {
      const secId = r.student.sectionId;
      const bucket = bySection.get(secId) ?? {
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
      };
      if (r.status === 'PRESENT' || r.status === 'MANUAL') bucket.present++;
      else if (r.status === 'LATE') bucket.late++;
      else if (r.status === 'ABSENT') bucket.absent++;
      else if (r.status === 'LEAVE') bucket.leave++;
      bySection.set(secId, bucket);
    }

    const rows: ClassReportRow[] = sections.map((sec) => {
      const counts = bySection.get(sec.id) ?? {
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
      };
      const totalMarked =
        counts.present + counts.late + counts.absent + counts.leave;
      const rate =
        totalMarked > 0
          ? Number((((counts.present + counts.late) / totalMarked) * 100).toFixed(1))
          : 0;

      return {
        classId: sec.classMaster.id,
        className: sec.classMaster.name,
        sectionId: sec.id,
        sectionName: sec.name,
        totalStudents: sec._count.students,
        present: counts.present,
        late: counts.late,
        absent: counts.absent,
        leave: counts.leave,
        attendanceRate: rate,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        totalStudents: acc.totalStudents + r.totalStudents,
        present: acc.present + r.present,
        late: acc.late + r.late,
        absent: acc.absent + r.absent,
        leave: acc.leave + r.leave,
      }),
      { totalStudents: 0, present: 0, late: 0, absent: 0, leave: 0 },
    );

    const grandMarked =
      totals.present + totals.late + totals.absent + totals.leave;

    return {
      range: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      rows,
      totals: {
        ...totals,
        attendanceRate:
          grandMarked > 0
            ? Number((((totals.present + totals.late) / grandMarked) * 100).toFixed(1))
            : 0,
      },
    };
  }

  async getLowAttendanceStudents(params: {
    from?: string;
    to?: string;
    threshold?: number;
  }) {
    const { start, end } = this.parseRange(params.from, params.to);
    const threshold = params.threshold ?? 75;

    const students = await this.prisma.student.findMany({
      where: { status: 'ACTIVE' },
      include: {
        classMaster: { select: { name: true } },
        section: { select: { name: true } },
        attendanceRecords: {
          where: { attendanceDate: { gte: start, lte: end } },
          select: { status: true },
        },
      },
    });

    const rows = students
      .map((s) => {
        const total = s.attendanceRecords.length;
        const attended = s.attendanceRecords.filter(
          (r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL',
        ).length;
        const absent = s.attendanceRecords.filter((r) => r.status === 'ABSENT').length;
        const rate = total > 0 ? Number(((attended / total) * 100).toFixed(1)) : 100;
        return {
          studentId: s.id,
          studentCode: s.studentCode,
          admissionNumber: s.admissionNumber,
          fullName: s.fullName,
          className: s.classMaster.name,
          sectionName: s.section.name,
          totalDays: total,
          attendedDays: attended,
          absentDays: absent,
          percentage: rate,
        };
      })
      .filter((r) => r.totalDays > 0 && r.percentage < threshold)
      .sort((a, b) => a.percentage - b.percentage);

    return { threshold, rows, totalFlagged: rows.length };
  }

  async exportClassReport(
    format: 'xlsx' | 'csv' | 'pdf',
    params: { from?: string; to?: string; classId?: string; sectionId?: string },
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const [report, schoolProfile] = await Promise.all([
      this.getClassSummaryReport(params),
      this.prisma.schoolProfile.findFirst({ select: { schoolName: true } }),
    ]);
    const schoolName = schoolProfile?.schoolName || 'Anshul Vidhya Mandir - AVM Bhabra';

    if (format === 'csv') {
      const lines = [
        'Class,Section,Total Students,Present,Late,Absent,Leave,Attendance %',
        ...report.rows.map(
          (r) =>
            `"${r.className}","${r.sectionName}",${r.totalStudents},${r.present},${r.late},${r.absent},${r.leave},${r.attendanceRate}%`,
        ),
        `"GRAND TOTAL","",${report.totals.totalStudents},${report.totals.present},${report.totals.late},${report.totals.absent},${report.totals.leave},${report.totals.attendanceRate}%`,
      ];
      return {
        buffer: Buffer.from(lines.join('\n'), 'utf-8'),
        mimeType: 'text/csv',
        filename: `attendance-report-${report.range.from}-to-${report.range.to}.csv`,
      };
    }

    if (format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Attendance Report');
      ws.columns = [
        { header: 'Class', key: 'className', width: 18 },
        { header: 'Section', key: 'sectionName', width: 12 },
        { header: 'Total Students', key: 'totalStudents', width: 16 },
        { header: 'Present', key: 'present', width: 12 },
        { header: 'Late', key: 'late', width: 12 },
        { header: 'Absent', key: 'absent', width: 12 },
        { header: 'Leave', key: 'leave', width: 12 },
        { header: 'Attendance %', key: 'attendanceRate', width: 15 },
      ];
      ws.getRow(1).font = { bold: true };
      report.rows.forEach((r) => ws.addRow(r));
      const totalRow = ws.addRow({
        className: 'GRAND TOTAL',
        sectionName: '',
        totalStudents: report.totals.totalStudents,
        present: report.totals.present,
        late: report.totals.late,
        absent: report.totals.absent,
        leave: report.totals.leave,
        attendanceRate: `${report.totals.attendanceRate}%`,
      });
      totalRow.font = { bold: true };

      const buf = Buffer.from(await wb.xlsx.writeBuffer());
      return {
        buffer: buf,
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `attendance-report-${report.range.from}-to-${report.range.to}.xlsx`,
      };
    }

    // PDF export (CommonJS pdfkit)
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(14).font('Helvetica-Bold').text(schoolName, { align: 'center' });
      doc.fontSize(12).font('Helvetica').text('School Attendance Summary Report', { align: 'center' });
      doc.fontSize(10).text(
        `Period: ${formatDateDDMMYY(report.range.from)} to ${formatDateDDMMYY(report.range.to)}`,
        {
          align: 'center',
        },
      );
      doc.moveDown(1);

      doc.fontSize(9).font('Helvetica-Bold');
      doc.text(
        'Class / Section          Students   Present   Late   Absent   Leave   Rate',
      );
      doc.moveTo(40, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.3);
      doc.font('Helvetica');

      for (const r of report.rows) {
        doc.text(
          `${(r.className + ' - ' + r.sectionName).padEnd(25)} ${String(r.totalStudents).padEnd(10)} ${String(r.present).padEnd(9)} ${String(r.late).padEnd(6)} ${String(r.absent).padEnd(8)} ${String(r.leave).padEnd(7)} ${r.attendanceRate}%`,
        );
      }

      doc.moveDown(0.5);
      doc.moveTo(40, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold');
      doc.text(
        `${'GRAND TOTAL'.padEnd(25)} ${String(report.totals.totalStudents).padEnd(10)} ${String(report.totals.present).padEnd(9)} ${String(report.totals.late).padEnd(6)} ${String(report.totals.absent).padEnd(8)} ${String(report.totals.leave).padEnd(7)} ${report.totals.attendanceRate}%`,
      );
      doc.end();
    });

    return {
      buffer,
      mimeType: 'application/pdf',
      filename: `attendance-report-${report.range.from}-to-${report.range.to}.pdf`,
    };
  }
}
