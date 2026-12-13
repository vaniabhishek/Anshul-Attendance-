import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');
import { formatDateTimeDDMMYY24 } from '../../common/utils/date-format';

export interface StudentExportRow {
  studentCode: string;
  admissionNumber: string;
  rollNumber: string;
  fullName: string;
  dateOfBirth: string;
  academicYear: string;
  className: string;
  sectionName: string;
  guardianName: string;
  guardianMobile: string;
  guardianEmail: string;
  secondaryGuardianMobile: string;
  status: string;
  faceEnrollmentStatus: string;
}

export interface ParsedStudentImportRow {
  rowNumber: number;
  admissionNumber: string;
  rollNumber: string;
  fullName: string;
  dateOfBirth: string;
  academicYear: string;
  className: string;
  sectionName: string;
  guardianName: string;
  guardianMobile: string;
  guardianEmail?: string;
  secondaryGuardianMobile?: string;
  address?: string;
}

@Injectable()
export class StudentsExportService {
  async buildSampleTemplate(format: 'xlsx' | 'csv'): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const headers = [
      'AdmissionNumber',
      'RollNumber',
      'StudentName',
      'DateOfBirth',
      'AcademicYear',
      'ClassName',
      'SectionName',
      'GuardianName',
      'GuardianMobile',
      'GuardianEmail',
      'SecondaryGuardianMobile',
      'Address',
    ];

    const sampleRows = [
      [
        'ADM-2026-001',
        '01',
        'Aarav Sharma',
        '2016-05-14',
        '2026-2027',
        'Grade 1',
        'A',
        'Rajesh Sharma',
        '9876543210',
        'rajesh@example.com',
        '9876543211',
        '12 Green Park, City',
      ],
      [
        'ADM-2026-002',
        '02',
        'Ananya Patel',
        '2016-08-21',
        '2026-2027',
        'Grade 1',
        'A',
        'Meera Patel',
        '9822334455',
        'meera@example.com',
        '',
        '44 Lake View Road',
      ],
    ];

    if (format === 'csv') {
      const lines = [
        headers.join(','),
        ...sampleRows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')),
      ];
      return {
        buffer: Buffer.from(lines.join('\n'), 'utf-8'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'student_import_sample.csv',
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('StudentsImport');
    sheet.addRow(headers);
    sheet.getRow(1).font = { bold: true };
    sampleRows.forEach((r) => sheet.addRow(r));
    sheet.columns.forEach((col) => {
      col.width = 20;
    });

    const guide = workbook.addWorksheet('Instructions');
    guide.addRow(['Column', 'Format / Notes', 'Required']);
    guide.getRow(1).font = { bold: true };
    guide.addRow(['AdmissionNumber', 'Unique admission ID (e.g. ADM-2026-001)', 'Yes']);
    guide.addRow(['RollNumber', 'Class roll number', 'Yes']);
    guide.addRow(['StudentName', 'Full name of student', 'Yes']);
    guide.addRow(['DateOfBirth', 'YYYY-MM-DD', 'Yes']);
    guide.addRow(['AcademicYear', 'Must match existing Academic Year (e.g. 2026-2027)', 'Yes']);
    guide.addRow(['ClassName', 'Must match existing Class (e.g. Grade 1)', 'Yes']);
    guide.addRow(['SectionName', 'Must match existing Section (e.g. A)', 'Yes']);
    guide.addRow(['GuardianName', 'Primary guardian full name', 'Yes']);
    guide.addRow(['GuardianMobile', '10+ digit phone number', 'Yes']);
    guide.addRow(['GuardianEmail', 'Optional email for notifications', 'No']);
    guide.addRow(['SecondaryGuardianMobile', 'Optional secondary mobile', 'No']);
    guide.addRow(['Address', 'Optional home address', 'No']);
    guide.columns.forEach((c) => {
      c.width = 34;
    });

    const buf = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(buf),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'student_import_sample.xlsx',
    };
  }

  async parseImportBuffer(
    buffer: Buffer,
    originalFilename: string,
  ): Promise<ParsedStudentImportRow[]> {
    const lower = originalFilename.toLowerCase();
    const rows: ParsedStudentImportRow[] = [];

    if (lower.endsWith('.csv')) {
      const lines = buffer
        .toString('utf-8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        throw new BadRequestException('CSV file must include headers and at least one student row.');
      }

      for (let i = 1; i < lines.length; i++) {
        const cols = this.splitCsvLine(lines[i]);
        rows.push(this.mapRow(i + 1, cols));
      }
      return rows;
    }

    if (!lower.endsWith('.xlsx')) {
      throw new BadRequestException('Only .xlsx and .csv files are supported for student import.');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new BadRequestException('Excel worksheet is empty or missing student rows.');
    }

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const values = Array.from({ length: 12 }, (_, i) => {
        const cellVal = row.getCell(i + 1).value;
        if (cellVal instanceof Date) {
          return cellVal.toISOString().slice(0, 10);
        }
        if (cellVal && typeof cellVal === 'object' && 'text' in cellVal) {
          return String((cellVal as { text: string }).text).trim();
        }
        return cellVal === null || cellVal === undefined ? '' : String(cellVal).trim();
      });

      if (values.every((v) => v === '')) return;
      rows.push(this.mapRow(rowNumber, values));
    });

    return rows;
  }

  private splitCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  private mapRow(rowNumber: number, cols: string[]): ParsedStudentImportRow {
    const [
      admissionNumber,
      rollNumber,
      fullName,
      dateOfBirth,
      academicYear,
      className,
      sectionName,
      guardianName,
      guardianMobile,
      guardianEmail,
      secondaryGuardianMobile,
      address,
    ] = cols;

    if (
      !admissionNumber ||
      !rollNumber ||
      !fullName ||
      !dateOfBirth ||
      !academicYear ||
      !className ||
      !sectionName ||
      !guardianName ||
      !guardianMobile
    ) {
      throw new BadRequestException(
        `Row ${rowNumber}: AdmissionNumber, RollNumber, StudentName, DateOfBirth, AcademicYear, ClassName, SectionName, GuardianName, and GuardianMobile are required.`,
      );
    }

    return {
      rowNumber,
      admissionNumber,
      rollNumber,
      fullName,
      dateOfBirth,
      academicYear,
      className,
      sectionName,
      guardianName,
      guardianMobile,
      guardianEmail: guardianEmail || undefined,
      secondaryGuardianMobile: secondaryGuardianMobile || undefined,
      address: address || undefined,
    };
  }

  async exportStudents(
    rows: StudentExportRow[],
    format: 'xlsx' | 'csv' | 'pdf',
    schoolName: string,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const activeCount = rows.filter((r) => r.status === 'ACTIVE').length;
    const enrolledCount = rows.filter((r) => r.faceEnrollmentStatus === 'ENROLLED').length;

    if (format === 'csv') {
      const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
      const header = [
        'Student ID',
        'Admission No',
        'Roll No',
        'Student Name',
        'DOB',
        'Academic Year',
        'Class',
        'Section',
        'Guardian Name',
        'Guardian Mobile',
        'Guardian Email',
        'Status',
        'Face Enrollment',
      ];
      const dataLines = rows.map((r) =>
        [
          r.studentCode,
          r.admissionNumber,
          r.rollNumber,
          r.fullName,
          r.dateOfBirth,
          r.academicYear,
          r.className,
          r.sectionName,
          r.guardianName,
          r.guardianMobile,
          r.guardianEmail,
          r.status,
          r.faceEnrollmentStatus,
        ]
          .map(esc)
          .join(','),
      );
      const totalLine = [
        'TOTAL',
        `Count: ${rows.length}`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        `Active: ${activeCount}`,
        `Enrolled: ${enrolledCount}`,
      ]
        .map(esc)
        .join(',');

      return {
        buffer: Buffer.from([header.join(','), ...dataLines, totalLine].join('\n'), 'utf-8'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'students_directory.csv',
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Students');
      sheet.addRow([`${schoolName} — Student Directory`]);
      sheet.getRow(1).font = { bold: true, size: 13 };
      sheet.addRow([`Generated: ${formatDateTimeDDMMYY24()}`]);
      sheet.addRow([]);

      const headerRow = sheet.addRow([
        'Student ID',
        'Admission No',
        'Roll No',
        'Student Name',
        'DOB',
        'Academic Year',
        'Class',
        'Section',
        'Guardian Name',
        'Guardian Mobile',
        'Guardian Email',
        'Secondary Mobile',
        'Status',
        'Face Enrollment',
      ]);
      headerRow.font = { bold: true };

      rows.forEach((r) => {
        sheet.addRow([
          r.studentCode,
          r.admissionNumber,
          r.rollNumber,
          r.fullName,
          r.dateOfBirth,
          r.academicYear,
          r.className,
          r.sectionName,
          r.guardianName,
          r.guardianMobile,
          r.guardianEmail,
          r.secondaryGuardianMobile,
          r.status,
          r.faceEnrollmentStatus,
        ]);
      });

      const totalRow = sheet.addRow([
        'TOTAL',
        rows.length,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        `Active: ${activeCount}`,
        `Face Enrolled: ${enrolledCount}`,
      ]);
      totalRow.font = { bold: true };

      sheet.columns.forEach((c) => {
        c.width = 18;
      });

      const buf = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(buf),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'students_directory.xlsx',
      };
    }

    // PDF export
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(15).font('Helvetica-Bold').text(schoolName);
      doc.fontSize(11).font('Helvetica').text('Student Roster & Biometric Status');
      doc
        .fontSize(9)
        .fillColor('#64748B')
        .text(`Generated: ${formatDateTimeDDMMYY24()}`);
      doc.moveDown(0.8);

      const cols = [
        { label: 'Adm No', x: 36, w: 72 },
        { label: 'Roll', x: 110, w: 35 },
        { label: 'Student Name', x: 148, w: 125 },
        { label: 'Class/Sec', x: 276, w: 78 },
        { label: 'Guardian', x: 356, w: 110 },
        { label: 'Mobile', x: 468, w: 82 },
        { label: 'Status', x: 554, w: 65 },
        { label: 'Face Status', x: 622, w: 90 },
      ];

      const drawHeader = (y: number) => {
        doc.rect(36, y - 4, 770, 18).fill('#EFF6FF');
        doc.fillColor('#1E3A8A').font('Helvetica-Bold').fontSize(8.5);
        cols.forEach((c) => doc.text(c.label, c.x + 2, y, { width: c.w }));
      };

      let y = doc.y;
      drawHeader(y);
      y += 20;

      doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
      rows.forEach((r) => {
        if (y > 530) {
          doc.addPage();
          y = 40;
          drawHeader(y);
          y += 20;
          doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
        }
        const vals = [
          r.admissionNumber,
          r.rollNumber,
          r.fullName,
          `${r.className} - ${r.sectionName}`,
          r.guardianName,
          r.guardianMobile,
          r.status,
          r.faceEnrollmentStatus,
        ];
        cols.forEach((c, i) => doc.text(vals[i], c.x + 2, y, { width: c.w }));
        y += 17;
      });

      doc.moveTo(36, y).lineTo(806, y).stroke('#CBD5E1');
      y += 6;
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A');
      doc.text(
        `TOTAL STUDENTS: ${rows.length}   |   ACTIVE: ${activeCount}   |   FACE ENROLLED: ${enrolledCount}`,
        38,
        y,
      );

      doc.end();
    });

    return {
      buffer: pdfBuffer,
      contentType: 'application/pdf',
      filename: 'students_directory.pdf',
    };
  }
}
