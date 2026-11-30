import { MastersExportService } from '../src/modules/masters/masters-export.service';
import { MastersService } from '../src/modules/masters/masters.service';

describe('MastersModule (Phase 2)', () => {
  const actor = {
    userId: 'admin-1',
    username: 'admin',
    fullName: 'School Administrator',
    roleId: 'role-1',
    roleCode: 'SCHOOL_ADMIN',
    permissions: ['masters:read', 'masters:write'],
    sessionId: 'sess-1',
    deviceId: 'dev-1',
    tokenJti: 'jti-1',
  };

  it('generates valid sample XLSX and CSV templates and parses them back', async () => {
    const exportService = new MastersExportService();

    const csvSample = await exportService.buildSampleTemplate('csv');
    expect(csvSample.filename).toBe('class_section_sample_import.csv');
    const parsedCsv = await exportService.parseImportBuffer(csvSample.buffer, csvSample.filename);
    expect(parsedCsv.length).toBe(3);
    expect(parsedCsv[0]).toMatchObject({
      academicYear: '2026-2027',
      className: 'Grade 1',
      sectionName: 'A',
    });

    const xlsxSample = await exportService.buildSampleTemplate('xlsx');
    expect(xlsxSample.filename).toBe('class_section_sample_import.xlsx');
    const parsedXlsx = await exportService.parseImportBuffer(xlsxSample.buffer, xlsxSample.filename);
    expect(parsedXlsx.length).toBe(3);
    expect(parsedXlsx[2].className).toBe('Grade 2');
  });

  it('exports Excel, CSV, and PDF reports with grand total summaries', async () => {
    const exportService = new MastersExportService();
    const rows = [
      {
        academicYear: '2026-2027',
        className: 'Grade 1',
        numericOrder: 1,
        sectionName: 'A',
        roomNumber: '101',
        capacity: 40,
        studentStrength: 35,
        classTeacherName: 'Anita Sharma',
      },
      {
        academicYear: '2026-2027',
        className: 'Grade 1',
        numericOrder: 1,
        sectionName: 'B',
        roomNumber: '102',
        capacity: 40,
        studentStrength: 38,
        classTeacherName: 'Rahul Verma',
      },
    ];

    const csv = await exportService.exportMasters(rows, 'csv', 'Anshul Model School');
    const csvText = csv.buffer.toString('utf-8');
    expect(csvText).toContain('GRAND TOTAL');
    expect(csvText).toContain('73'); // 35 + 38 strength

    const xlsx = await exportService.exportMasters(rows, 'xlsx', 'Anshul Model School');
    expect(xlsx.buffer.length).toBeGreaterThan(1000);

    const pdf = await exportService.exportMasters(rows, 'pdf', 'Anshul Model School');
    expect(pdf.buffer.subarray(0, 4).toString('utf-8')).toBe('%PDF');
  });

  it('sets previous academic years non-current when creating a new current year', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const create = jest.fn().mockResolvedValue({
      id: 'ay-1',
      name: '2026-2027',
      isCurrent: true,
    });

    const mockPrisma = {
      academicYear: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) =>
        cb({ academicYear: { updateMany, create } }),
      ),
    };
    const mockAudit = { log: jest.fn().mockResolvedValue(undefined) };

    const service = new MastersService(
      mockPrisma as any,
      mockAudit as any,
      new MastersExportService(),
    );

    const res = await service.createAcademicYear(actor, {
      name: '2026-2027',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      isCurrent: true,
    });

    expect(updateMany).toHaveBeenCalledWith({ data: { isCurrent: false } });
    expect(res.name).toBe('2026-2027');
    expect(mockAudit.log).toHaveBeenCalled();
  });
});
