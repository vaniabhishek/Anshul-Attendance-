import { AttendanceService } from '../src/modules/attendance/attendance.service';
import { ReportsService } from '../src/modules/reports/reports.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

describe('Phases 6-11 Core Services', () => {
  it('AttendanceService syncOfflineBatch upserts sessions and records idempotently', async () => {
    const prismaMock: any = {
      student: { count: jest.fn().mockResolvedValue(2) },
      attendanceSession: {
        upsert: jest.fn().mockResolvedValue({ id: 'sess-1' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'sess-1',
          academicYearId: 'ay-1',
          classId: 'c-1',
          sectionId: 's-1',
          records: [{ status: 'PRESENT' }],
        }),
        update: jest.fn(),
      },
      attendanceRecord: {
        upsert: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      },
    };
    const service = new AttendanceService(
      prismaMock,
      { log: jest.fn() } as any,
      {} as any,
    );

    const res = await service.syncOfflineBatch(
      {
        sessions: [
          {
            clientSessionUuid: 'uuid-sess-1',
            sessionDate: '2026-12-01',
            academicYearId: 'ay-1',
            classId: 'c-1',
            sectionId: 's-1',
            mode: 'FACE_RECOGNITION',
            submitted: true,
            records: [
              {
                clientRecordUuid: 'uuid-rec-1',
                studentId: 'stu-1',
                status: 'PRESENT',
                verificationMethod: 'FACE_MATCH',
                confidenceScore: 0.91,
              },
            ],
          },
        ],
      },
      'user-1',
      'dev-1',
    );

    expect(res.syncedSessions).toBe(1);
    expect(res.syncedRecords).toBe(1);
    expect(prismaMock.attendanceSession.upsert).toHaveBeenCalledTimes(1);
    expect(prismaMock.attendanceRecord.upsert).toHaveBeenCalledTimes(1);
  });

  it('ReportsService exports CSV, Excel, and PDF with GRAND TOTAL', async () => {
    const prismaMock: any = {
      sectionMaster: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'sec-1',
            name: 'A',
            classMaster: { id: 'cls-1', name: 'Grade 5' },
            _count: { students: 10 },
          },
        ]),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([
          { status: 'PRESENT', student: { sectionId: 'sec-1' } },
          { status: 'ABSENT', student: { sectionId: 'sec-1' } },
        ]),
      },
    };
    const reports = new ReportsService(prismaMock);

    const csv = await reports.exportClassReport('csv', {
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(csv.buffer.toString('utf-8')).toContain('GRAND TOTAL');

    const xlsx = await reports.exportClassReport('xlsx', {
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(xlsx.buffer.length).toBeGreaterThan(100);

    const pdf = await reports.exportClassReport('pdf', {
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(pdf.buffer.toString('utf-8', 0, 5)).toBe('%PDF-');
  });

  it('NotificationsService validates MSG91 credentials gracefully', async () => {
    delete process.env.MSG91_AUTH_KEY;
    const service = new NotificationsService({} as any);
    await expect(
      service.sendMsg91Sms('919876543210', 'Test SMS', 'DLT123'),
    ).rejects.toThrow('MSG91_AUTH_KEY not configured');
  });
});
