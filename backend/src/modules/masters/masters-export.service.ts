import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');
import { formatDateTimeDDMMYY24 } from '../../common/utils/date-format';

export interface SectionExportRow {
  academicYear: string;
  className: string;
  numericOrder: number;
  sectionName: string;
  roomNumber: string;
  capacity: number | null;
  studentStrength: number;
  classTeacherName: string;
}

export interface ParsedMasterImportRow {
  rowNumber: number;
  academicYear: string;
  startDate: string;
  endDate: string;
  className: string;
  numericOrder: number;
  sectionName: string;
  roomNumber?: string;
  capacity?: number;
}

@Injectable()
export class MastersExportService {
  async buildSampleTemplate(format: 'xlsx' | 'csv'): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const headers = [
      'AcademicYear',
      'StartDate',
      'EndDate',
      'ClassName',
      'NumericOrder',
      'SectionName',
      'RoomNumber',
      'Capacity',
    ];
    const sampleRows = [
      ['2026-2027', '2026-04-01', '2027-03-31', 'Grade 1', 1, 'A', '101', 40],
      ['2026-2027', '2026-04-01', '2027-03-31', 'Grade 1', 1, 'B', '102', 40],
      ['2026-2027', '2026-04-01', '2027-03-31', 'Grade 2', 2, 'A', '201', 42],
    ];

    if (format === 'csv') {
      const lines = [headers.join(','), ...sampleRows.map((r) => r.join(','))];
      return {
        buffer: Buffer.from(lines.join('\n'), 'utf-8'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'class_section_sample_import.csv',
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('ClassSectionImport');
    sheet.addRow(headers);
    sheet.getRow(1).font = { bold: true };
    sampleRows.forEach((r) => sheet.addRow(r));
    sheet.columns.forEach((col) => {
      col.width = 18;
    });

    const guide = workbook.addWorksheet('Instructions');
    guide.addRow(['Field', 'Format / Notes', 'Required']);
    guide.getRow(1).font = { bold: true };
    guide.addRow(['AcademicYear', 'e.g., 2026-2027', 'Yes']);
    guide.addRow(['StartDate', 'YYYY-MM-DD', 'Yes (for new Academic Year)']);
    guide.addRow(['EndDate', 'YYYY-MM-DD', 'Yes (for new Academic Year)']);
    guide.addRow(['ClassName', 'e.g., Grade 1', 'Yes']);
    guide.addRow(['NumericOrder', 'Integer sorting order (0-100)', 'Yes']);
    guide.addRow(['SectionName', 'e.g., A', 'Yes']);
    guide.addRow(['RoomNumber', 'Optional room label', 'No']);
    guide.addRow(['Capacity', 'Optional positive integer', 'No']);
    guide.columns.forEach((col) => {
      col.width = 28;
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: 'class_section_sample_import.xlsx',
    };
  }

  async parseImportBuffer(
    buffer: Buffer,
    originalFilename: string,
  ): Promise<ParsedMasterImportRow[]> {
    const lower = originalFilename.toLowerCase();
    const rows: ParsedMasterImportRow[] = [];

    if (lower.endsWith('.csv')) {
      const text = buffer.toString('utf-8');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        throw new BadRequestException('CSV file must include a header row and at least one data row.');
      }

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        rows.push(this.mapRowValues(i + 1, cols));
      }
      return rows;
    }

    if (!lower.endsWith('.xlsx')) {
      throw new BadRequestException('Only .xlsx and .csv files are supported for master import.');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw new BadRequestException('Excel worksheet is empty or missing data rows.');
    }

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const values = [1, 2, 3, 4, 5, 6, 7, 8].map((idx) => {
        const cellVal = row.getCell(idx).value;
        if (cellVal instanceof Date) {
          return cellVal.toISOString().slice(0, 10);
        }
        return cellVal === null || cellVal === undefined ? '' : String(cellVal).trim();
      });

      if (values.every((v) => v === '')) return;
      rows.push(this.mapRowValues(rowNumber, values));
    });

    return rows;
  }

  private mapRowValues(rowNumber: number, cols: string[]): ParsedMasterImportRow {
    const [academicYear, startDate, endDate, className, orderRaw, sectionName, room, capRaw] = cols;
    const numericOrder = Number(orderRaw || 0);
    const capacity = capRaw ? Number(capRaw) : undefined;

    if (!academicYear || !className || !sectionName) {
      throw new BadRequestException(
        `Row ${rowNumber}: AcademicYear, ClassName, and SectionName are required.`,
      );
    }

    if (Number.isNaN(numericOrder)) {
      throw new BadRequestException(`Row ${rowNumber}: NumericOrder must be a valid integer.`);
    }

    return {
      rowNumber,
      academicYear,
      startDate: startDate || '2026-04-01',
      endDate: endDate || '2027-03-31',
      className,
      numericOrder,
      sectionName,
      roomNumber: room || undefined,
      capacity: capacity && !Number.isNaN(capacity) ? capacity : undefined,
    };
  }

  async exportMasters(
    rows: SectionExportRow[],
    format: 'xlsx' | 'csv' | 'pdf',
    schoolName: string,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const totalStrength = rows.reduce((sum, r) => sum + r.studentStrength, 0);
    const totalCapacity = rows.reduce((sum, r) => sum + (r.capacity ?? 0), 0);

    if (format === 'csv') {
      const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
      const header = [
        'Academic Year',
        'Class',
        'Section',
        'Room',
        'Capacity',
        'Student Strength',
        'Class Teacher',
      ];
      const dataLines = rows.map((r) =>
        [
          r.academicYear,
          r.className,
          r.sectionName,
          r.roomNumber,
          r.capacity ?? '-',
          r.studentStrength,
          r.classTeacherName,
        ]
          .map(escapeCsv)
          .join(','),
      );
      const totalLine = [
        'GRAND TOTAL',
        `Classes: ${new Set(rows.map((r) => r.className)).size}`,
        `Sections: ${rows.length}`,
        '',
        totalCapacity,
        totalStrength,
        '',
      ]
        .map(escapeCsv)
        .join(',');

      return {
        buffer: Buffer.from([header.join(','), ...dataLines, totalLine].join('\n'), 'utf-8'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'class_section_master_report.csv',
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Class & Section Master');

      sheet.addRow([`${schoolName} — Class & Section Master Summary`]);
      sheet.getRow(1).font = { bold: true, size: 13 };
      sheet.addRow([`Generated: ${formatDateTimeDDMMYY24()}`]);
      sheet.addRow([]);

      const headerRow = sheet.addRow([
        'Academic Year',
        'Class',
        'Section',
        'Room No',
        'Capacity',
        'Student Strength',
        'Class Teacher',
      ]);
      headerRow.font = { bold: true };

      rows.forEach((r) => {
        sheet.addRow([
          r.academicYear,
          r.className,
          r.sectionName,
          r.roomNumber,
          r.capacity ?? '-',
          r.studentStrength,
          r.classTeacherName,
        ]);
      });

      const totalRow = sheet.addRow([
        'TOTAL',
        `${new Set(rows.map((r) => r.className)).size} Classes`,
        `${rows.length} Sections`,
        '',
        totalCapacity,
        totalStrength,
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
        filename: 'class_section_master_report.xlsx',
      };
    }

    // PDF export using PDFKit
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).font('Helvetica-Bold').text(schoolName);
      doc.fontSize(11).font('Helvetica').text('Class & Section Master Summary Report');
      doc
        .fontSize(9)
        .fillColor('#64748B')
        .text(`Generated: ${formatDateTimeDDMMYY24()}`);
      doc.moveDown(1);

      const cols = [
        { label: 'Year', x: 40, w: 70 },
        { label: 'Class', x: 112, w: 80 },
        { label: 'Section', x: 194, w: 55 },
        { label: 'Room', x: 252, w: 55 },
        { label: 'Cap.', x: 310, w: 45 },
        { label: 'Strength', x: 358, w: 55 },
        { label: 'Class Teacher', x: 416, w: 135 },
      ];

      const drawHeader = (y: number) => {
        doc.rect(40, y - 4, 515, 20).fill('#EFF6FF');
        doc.fillColor('#1E3A8A').font('Helvetica-Bold').fontSize(9);
        cols.forEach((c) => doc.text(c.label, c.x + 2, y, { width: c.w }));
      };

      let y = doc.y;
      drawHeader(y);
      y += 22;

      doc.font('Helvetica').fontSize(9).fillColor('#0F172A');
      rows.forEach((r) => {
        if (y > 760) {
          doc.addPage();
          y = 45;
          drawHeader(y);
          y += 22;
          doc.font('Helvetica').fontSize(9).fillColor('#0F172A');
        }
        const vals = [
          r.academicYear,
          r.className,
          r.sectionName,
          r.roomNumber || '-',
          r.capacity !== null ? String(r.capacity) : '-',
          String(r.studentStrength),
          r.classTeacherName || 'Unassigned',
        ];
        cols.forEach((c, idx) => doc.text(vals[idx], c.x + 2, y, { width: c.w }));
        y += 18;
      });

      // Bottom Grand Total Row
      doc.moveTo(40, y).lineTo(555, y).stroke('#CBD5E1');
      y += 6;
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A');
      doc.text(`TOTAL (${rows.length} Sections)`, 42, y, { width: 150 });
      doc.text(String(totalCapacity), 312, y, { width: 45 });
      doc.text(String(totalStrength), 360, y, { width: 55 });

      doc.end();
    });

    return {
      buffer: pdfBuffer,
      contentType: 'application/pdf',
      filename: 'class_section_master_report.pdf',
    };
  }
}
