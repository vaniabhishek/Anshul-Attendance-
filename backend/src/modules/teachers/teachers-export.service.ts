import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');
import { formatDateDDMMYY } from '../../common/utils/date-format';

export interface TeacherAttendanceExportRow {
  teacherCode: string;
  fullName: string;
  mobile: string;
  status: string;
  checkInTime: string;
  checkOutTime: string;
  isLate: boolean;
  lateMinutes: number;
  remarks: string;
}

export interface TeacherMonthlyPayrollRow {
  teacherCode: string;
  fullName: string;
  workingDays: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidOrAbsentDays: number;
  latePenaltyDeductionDays: number;
  effectiveAttendanceDays: number;
  salaryPayableDays: number;
}

@Injectable()
export class TeachersExportService {
  async exportTeacherAttendance(
    rows: TeacherAttendanceExportRow[],
    dateLabel: string,
    format: 'xlsx' | 'csv' | 'pdf',
    schoolName: string,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const presentCount = rows.filter((r) => r.status === 'PRESENT').length;
    const lateCount = rows.filter((r) => r.status === 'LATE' || r.isLate).length;
    const absentCount = rows.filter((r) => r.status === 'ABSENT').length;

    if (format === 'csv') {
      const esc = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
      const header = [
        'Teacher ID',
        'Teacher Name',
        'Mobile',
        'Status',
        'Check-In',
        'Check-Out',
        'Late (Mins)',
        'Remarks',
      ];
      const dataLines = rows.map((r) =>
        [
          r.teacherCode,
          r.fullName,
          r.mobile,
          r.status,
          r.checkInTime,
          r.checkOutTime,
          r.lateMinutes,
          r.remarks,
        ]
          .map(esc)
          .join(','),
      );
      const totalLine = [
        'TOTAL',
        `Teachers: ${rows.length}`,
        '',
        `P:${presentCount} L:${lateCount} A:${absentCount}`,
        '',
        '',
        '',
        '',
      ]
        .map(esc)
        .join(',');

      return {
        buffer: Buffer.from([header.join(','), ...dataLines, totalLine].join('\n'), 'utf-8'),
        contentType: 'text/csv; charset=utf-8',
        filename: `teacher_attendance_${dateLabel}.csv`,
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Teacher Attendance');
      sheet.addRow([`${schoolName} — Teacher Attendance Timesheet (${dateLabel})`]);
      sheet.getRow(1).font = { bold: true, size: 13 };
      sheet.addRow([]);

      const headerRow = sheet.addRow([
        'Teacher ID',
        'Teacher Name',
        'Mobile',
        'Status',
        'Check-In',
        'Check-Out',
        'Late Minutes',
        'Remarks',
      ]);
      headerRow.font = { bold: true };

      rows.forEach((r) => {
        sheet.addRow([
          r.teacherCode,
          r.fullName,
          r.mobile,
          r.status,
          r.checkInTime,
          r.checkOutTime,
          r.lateMinutes,
          r.remarks,
        ]);
      });

      const totalRow = sheet.addRow([
        'TOTAL',
        rows.length,
        '',
        `Present: ${presentCount} | Late: ${lateCount} | Absent: ${absentCount}`,
        '',
        '',
        '',
        '',
      ]);
      totalRow.font = { bold: true };

      sheet.columns.forEach((c) => {
        c.width = 20;
      });

      const buf = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(buf),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `teacher_attendance_${dateLabel}.xlsx`,
      };
    }

    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(15).font('Helvetica-Bold').text(schoolName);
      doc.fontSize(11).font('Helvetica').text(`Teacher Attendance Timesheet — ${dateLabel}`);
      doc.moveDown(1);

      const cols = [
        { label: 'Code', x: 40, w: 65 },
        { label: 'Teacher Name', x: 108, w: 140 },
        { label: 'Status', x: 252, w: 72 },
        { label: 'Check-In', x: 326, w: 65 },
        { label: 'Check-Out', x: 394, w: 65 },
        { label: 'Late', x: 462, w: 45 },
        { label: 'Remarks', x: 510, w: 48 },
      ];

      doc.rect(40, doc.y - 4, 515, 18).fill('#EFF6FF');
      doc.fillColor('#1E3A8A').font('Helvetica-Bold').fontSize(8.5);
      const startY = doc.y;
      cols.forEach((c) => doc.text(c.label, c.x + 2, startY, { width: c.w }));
      let y = startY + 20;

      doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
      rows.forEach((r) => {
        if (y > 760) {
          doc.addPage();
          y = 45;
        }
        const vals = [
          r.teacherCode,
          r.fullName,
          r.status,
          r.checkInTime || '-',
          r.checkOutTime || '-',
          r.lateMinutes > 0 ? `${r.lateMinutes}m` : '-',
          r.remarks || '-',
        ];
        cols.forEach((c, idx) => doc.text(vals[idx], c.x + 2, y, { width: c.w }));
        y += 17;
      });

      doc.moveTo(40, y).lineTo(555, y).stroke('#CBD5E1');
      y += 6;
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A');
      doc.text(
        `TOTAL TEACHERS: ${rows.length}  |  PRESENT: ${presentCount}  |  LATE: ${lateCount}  |  ABSENT: ${absentCount}`,
        42,
        y,
      );

      doc.end();
    });

    return {
      buffer: pdfBuffer,
      contentType: 'application/pdf',
      filename: `teacher_attendance_${dateLabel}.pdf`,
    };
  }

  async exportTeacherMonthlyPayroll(
    rows: TeacherMonthlyPayrollRow[],
    monthKey: string,
    isLocked: boolean,
    schoolName: string,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`Payroll ${monthKey}`);

    ws.addRow([`${schoolName} — Teacher Monthly Payroll Attendance (${monthKey})`]);
    ws.addRow([
      `Status: ${isLocked ? 'FINALIZED & LOCKED' : 'OPEN (PRELIMINARY)'} | Generated: ${formatDateDDMMYY(new Date())}`,
    ]);
    ws.addRow([]);

    const header = ws.addRow([
      'Teacher ID',
      'Teacher Name',
      'Scheduled Working Days',
      'Present Days',
      'Late Arrivals',
      'Half Days',
      'Approved Paid Leave',
      'Unpaid / Absent Days',
      'Late Penalty Deduction',
      'Effective Attendance Days',
      'Salary-Payable Days',
    ]);
    header.font = { bold: true };

    for (const r of rows) {
      ws.addRow([
        r.teacherCode,
        r.fullName,
        r.workingDays,
        r.presentDays,
        r.lateDays,
        r.halfDays,
        r.paidLeaveDays,
        r.unpaidOrAbsentDays,
        r.latePenaltyDeductionDays,
        r.effectiveAttendanceDays,
        r.salaryPayableDays,
      ]);
    }

    const sum = (fn: (r: TeacherMonthlyPayrollRow) => number) =>
      Number(rows.reduce((acc, r) => acc + fn(r), 0).toFixed(2));

    const totalRow = ws.addRow([
      'TOTAL',
      `${rows.length} Teachers`,
      sum((r) => r.workingDays),
      sum((r) => r.presentDays),
      sum((r) => r.lateDays),
      sum((r) => r.halfDays),
      sum((r) => r.paidLeaveDays),
      sum((r) => r.unpaidOrAbsentDays),
      sum((r) => r.latePenaltyDeductionDays),
      sum((r) => r.effectiveAttendanceDays),
      sum((r) => r.salaryPayableDays),
    ]);
    totalRow.font = { bold: true };

    const arrayBuf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `teacher-payroll-${monthKey}.xlsx`,
    };
  }
}
