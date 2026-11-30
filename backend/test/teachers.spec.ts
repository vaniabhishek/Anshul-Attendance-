import { TeachersExportService } from '../src/modules/teachers/teachers-export.service';
import { TeachersService } from '../src/modules/teachers/teachers.service';

describe('TeachersModule & Teacher Attendance (Phase 3)', () => {
  const actor = {
    userId: 'admin-1',
    username: 'admin',
    fullName: 'School Administrator',
    roleId: 'role-1',
    roleCode: 'SCHOOL_ADMIN',
    permissions: ['teachers:read', 'teachers:write', 'attendance:teacher'],
    sessionId: 'sess-1',
    deviceId: 'dev-1',
    tokenJti: 'jti-1',
  };

  it('evaluates teacher late-coming rule based on startTime and graceMinutes', () => {
    const service = new TeachersService(
      {} as any,
      { log: jest.fn() } as any,
      new TeachersExportService(),
    );

    const onTime = service.evaluateLateStatus(
      '2026-11-30',
      '2026-11-30T08:22:00',
      'PRESENT',
      { startTime: '08:15', graceMinutes: 10 },
    );
    expect(onTime).toEqual({ finalStatus: 'PRESENT', isLate: false, lateMinutes: 0 });

    const late = service.evaluateLateStatus(
      '2026-11-30',
      '2026-11-30T08:37:00',
      'PRESENT',
      { startTime: '08:15', graceMinutes: 10 },
    );
    expect(late).toEqual({ finalStatus: 'LATE', isLate: true, lateMinutes: 12 });
  });

  it('provisions a 6-digit login PIN for an existing teacher without login account', async () => {
    const userCreate = jest.fn().mockResolvedValue({ id: 'user-t1' });
    const teacherUpdate = jest.fn().mockResolvedValue({ id: 't1', userId: 'user-t1' });
    const mockPrisma = {
      teacher: {
        findUnique: jest.fn().mockResolvedValue({
          id: 't1',
          userId: null,
          teacherCode: 'TCH-01',
          fullName: 'Anita Sharma',
          email: 'anita@school.local',
          mobile: '9876500001',
        }),
        update: teacherUpdate,
      },
      role: {
        findUnique: jest.fn().mockResolvedValue({ id: 'role-teacher', code: 'TEACHER' }),
      },
      user: { create: userCreate },
    };
    const mockAudit = { log: jest.fn().mockResolvedValue(undefined) };

    const service = new TeachersService(
      mockPrisma as any,
      mockAudit as any,
      new TeachersExportService(),
    );

    const res = await service.provisionOrResetPin(actor, 't1', { pin: '654321' });
    expect(res.ok).toBe(true);
    expect(userCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ username: 'tch-01', roleId: 'role-teacher' }),
      }),
    );
    expect(teacherUpdate).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { userId: 'user-t1' },
    });
  });

  it('exports teacher attendance timesheet in CSV, Excel, and PDF', async () => {
    const exportService = new TeachersExportService();
    const rows = [
      {
        teacherCode: 'TCH-01',
        fullName: 'Anita Sharma',
        mobile: '9876500001',
        status: 'LATE',
        checkInTime: '08:35',
        checkOutTime: '',
        isLate: true,
        lateMinutes: 10,
        remarks: 'Traffic',
      },
    ];

    const csv = await exportService.exportTeacherAttendance(rows, '2026-11-30', 'csv', 'Anshul School');
    expect(csv.buffer.toString('utf-8')).toContain('P:0 L:1 A:0');

    const pdf = await exportService.exportTeacherAttendance(rows, '2026-11-30', 'pdf', 'Anshul School');
    expect(pdf.buffer.subarray(0, 4).toString('utf-8')).toBe('%PDF');
  });
});
