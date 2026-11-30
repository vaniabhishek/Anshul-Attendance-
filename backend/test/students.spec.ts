import { StudentsExportService } from '../src/modules/students/students-export.service';
import { StudentsService } from '../src/modules/students/students.service';

describe('StudentsModule (Phase 3)', () => {
  const actor = {
    userId: 'admin-1',
    username: 'admin',
    fullName: 'School Administrator',
    roleId: 'role-1',
    roleCode: 'SCHOOL_ADMIN',
    permissions: ['students:read', 'students:write'],
    sessionId: 'sess-1',
    deviceId: 'dev-1',
    tokenJti: 'jti-1',
  };

  it('builds XLSX/CSV student import templates and parses rows cleanly', async () => {
    const exportService = new StudentsExportService();

    const csvSample = await exportService.buildSampleTemplate('csv');
    const parsedCsv = await exportService.parseImportBuffer(csvSample.buffer, csvSample.filename);
    expect(parsedCsv.length).toBe(2);
    expect(parsedCsv[0].admissionNumber).toBe('ADM-2026-001');

    const xlsxSample = await exportService.buildSampleTemplate('xlsx');
    const parsedXlsx = await exportService.parseImportBuffer(xlsxSample.buffer, xlsxSample.filename);
    expect(parsedXlsx.length).toBe(2);
    expect(parsedXlsx[1].fullName).toBe('Ananya Patel');
  });

  it('exports student directory in CSV, Excel, and PDF with bottom totals', async () => {
    const exportService = new StudentsExportService();
    const rows = [
      {
        studentCode: 'STU-1',
        admissionNumber: 'ADM-001',
        rollNumber: '01',
        fullName: 'Aarav Sharma',
        dateOfBirth: '2016-05-14',
        academicYear: '2026-2027',
        className: 'Grade 1',
        sectionName: 'A',
        guardianName: 'Rajesh Sharma',
        guardianMobile: '9876543210',
        guardianEmail: 'rajesh@example.com',
        secondaryGuardianMobile: '',
        status: 'ACTIVE',
        faceEnrollmentStatus: 'ENROLLED',
      },
    ];

    const csv = await exportService.exportStudents(rows, 'csv', 'Anshul Model School');
    expect(csv.buffer.toString('utf-8')).toContain('Active: 1');
    expect(csv.buffer.toString('utf-8')).toContain('Enrolled: 1');

    const xlsx = await exportService.exportStudents(rows, 'xlsx', 'Anshul Model School');
    expect(xlsx.buffer.length).toBeGreaterThan(1000);

    const pdf = await exportService.exportStudents(rows, 'pdf', 'Anshul Model School');
    expect(pdf.buffer.subarray(0, 4).toString('utf-8')).toBe('%PDF');
  });

  it('calculates student attendance history summary metrics', async () => {
    const mockPrisma = {
      student: {
        findUnique: jest.fn().mockResolvedValue({ id: 'stu-1', fullName: 'Aarav' }),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([
          { status: 'PRESENT' },
          { status: 'PRESENT' },
          { status: 'LATE' },
          { status: 'ABSENT' },
        ]),
      },
    };
    const mockAudit = { log: jest.fn() };
    const service = new StudentsService(
      mockPrisma as any,
      mockAudit as any,
      new StudentsExportService(),
    );

    const history = await service.getStudentAttendanceHistory('stu-1', {});
    expect(history.summary).toEqual({
      total: 4,
      present: 2,
      late: 1,
      absent: 1,
      leave: 0,
      percentage: 75,
    });
  });
});
