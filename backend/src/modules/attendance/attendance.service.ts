import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendanceSessionMode,
  AttendanceStatus,
  VerificationMethod,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { BiometricsService } from '../biometrics/biometrics.service';
import {
  CreateSessionDto,
  MarkStudentBulkDto,
  MarkStudentRecordDto,
  OverrideRecordDto,
  RecognizeInSessionDto,
  SyncBatchDto,
} from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly biometrics: BiometricsService,
  ) {}

  private normalizeDate(dateStr: string): Date {
    const d = new Date(dateStr);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  async createOrGetSession(
    dto: CreateSessionDto,
    userId: string,
    deviceId?: string,
  ) {
    const sessionDate = this.normalizeDate(dto.sessionDate);
    const totalEnrolled = await this.prisma.student.count({
      where: {
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        sectionId: dto.sectionId,
        status: 'ACTIVE',
      },
    });

    const existing = await this.prisma.attendanceSession.findUnique({
      where: {
        sessionDate_classId_sectionId: {
          sessionDate,
          classId: dto.classId,
          sectionId: dto.sectionId,
        },
      },
    });

    if (existing) {
      return this.getSessionDetail(existing.id);
    }

    const created = await this.prisma.attendanceSession.create({
      data: {
        clientSessionUuid: dto.clientSessionUuid ?? crypto.randomUUID(),
        sessionDate,
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        sectionId: dto.sectionId,
        takenById: userId,
        deviceId: deviceId ?? null,
        mode: dto.mode ?? AttendanceSessionMode.FACE_RECOGNITION,
        status: 'DRAFT',
        totalEnrolled,
        pendingCount: totalEnrolled,
      },
    });

    return this.getSessionDetail(created.id);
  }

  async recognizeInSession(
    sessionId: string,
    dto: RecognizeInSessionDto,
    userId: string,
  ) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) throw new NotFoundException('Attendance session not found');
    if (session.status === 'LOCKED') {
      throw new BadRequestException('Attendance session is locked');
    }

    const match = await this.biometrics.findMatchingStudent(
      dto.vector,
      undefined,
      session.classId,
      session.sectionId,
    );

    if (!match) {
      return { matched: false, message: 'No matching student found in section' };
    }

    const student = await this.prisma.student.findUnique({
      where: { id: match.subjectId },
      select: { id: true, fullName: true, rollNumber: true, admissionNumber: true },
    });

    const record = await this.upsertRecord(
      session,
      {
        studentId: match.subjectId,
        status: AttendanceStatus.PRESENT,
        verificationMethod: VerificationMethod.FACE_MATCH,
        confidenceScore: match.similarity,
      },
      userId,
    );

    return {
      matched: true,
      similarity: match.similarity,
      student,
      record,
    };
  }

  async markManualRecord(
    sessionId: string,
    dto: MarkStudentRecordDto,
    userId: string,
  ) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) throw new NotFoundException('Attendance session not found');
    if (session.status === 'LOCKED') {
      throw new BadRequestException('Attendance session is locked');
    }

    return this.upsertRecord(session, dto, userId);
  }

  async markManualBulk(
    sessionId: string,
    dto: MarkStudentBulkDto,
    userId: string,
  ) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) throw new NotFoundException('Attendance session not found');
    if (session.status === 'LOCKED') {
      throw new BadRequestException('Attendance session is locked');
    }

    const now = new Date();
    const method = dto.verificationMethod ?? VerificationMethod.MANUAL_LIST;

    await this.prisma.$transaction(
      dto.studentIds.map((studentId) =>
        this.prisma.attendanceRecord.upsert({
          where: {
            studentId_attendanceDate: {
              studentId,
              attendanceDate: session.sessionDate,
            },
          },
          create: {
            clientRecordUuid: crypto.randomUUID(),
            sessionId: session.id,
            studentId,
            attendanceDate: session.sessionDate,
            status: dto.status,
            verificationMethod: method,
            checkInTime: dto.status === 'PRESENT' || dto.status === 'LATE' ? now : null,
            isLate: dto.status === 'LATE',
            markedById: userId,
          },
          update: {
            status: dto.status,
            verificationMethod: method,
            isLate: dto.status === 'LATE',
            markedById: userId,
            markedAt: now,
          },
        }),
      ),
    );

    await this.recomputeSessionCounts(session.id);
    return this.getSessionDetail(session.id);
  }

  private async upsertRecord(
    session: { id: string; sessionDate: Date },
    dto: MarkStudentRecordDto,
    userId: string,
  ) {
    const now = new Date();
    const record = await this.prisma.attendanceRecord.upsert({
      where: {
        studentId_attendanceDate: {
          studentId: dto.studentId,
          attendanceDate: session.sessionDate,
        },
      },
      create: {
        clientRecordUuid: dto.clientRecordUuid ?? crypto.randomUUID(),
        sessionId: session.id,
        studentId: dto.studentId,
        attendanceDate: session.sessionDate,
        status: dto.status,
        verificationMethod: dto.verificationMethod ?? VerificationMethod.MANUAL_LIST,
        confidenceScore: dto.confidenceScore ?? null,
        checkInTime: dto.status === 'PRESENT' || dto.status === 'LATE' ? now : null,
        isLate: dto.status === 'LATE',
        remarks: dto.remarks ?? null,
        markedById: userId,
      },
      update: {
        status: dto.status,
        verificationMethod: dto.verificationMethod ?? VerificationMethod.MANUAL_LIST,
        confidenceScore: dto.confidenceScore ?? null,
        isLate: dto.status === 'LATE',
        remarks: dto.remarks ?? null,
        markedById: userId,
        markedAt: now,
      },
    });

    await this.recomputeSessionCounts(session.id);
    return record;
  }

  async overrideRecord(
    recordId: string,
    dto: OverrideRecordDto,
    userId: string,
  ) {
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
    });
    if (!existing) throw new NotFoundException('Attendance record not found');

    const updated = await this.prisma.attendanceRecord.update({
      where: { id: recordId },
      data: {
        status: dto.status,
        isLate: dto.status === 'LATE',
        remarks: dto.reason ?? existing.remarks,
        markedById: userId,
        markedAt: new Date(),
      },
    });

    await this.prisma.attendanceModificationLog.create({
      data: {
        recordType: 'STUDENT',
        recordId: existing.id,
        previousStatus: existing.status,
        newStatus: dto.status,
        reason: dto.reason ?? 'Manual review override',
        modifiedById: userId,
      },
    });

    await this.recomputeSessionCounts(existing.sessionId);
    return updated;
  }

  async submitSession(sessionId: string, userId: string) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
      include: { records: true },
    });
    if (!session) throw new NotFoundException('Attendance session not found');

    const activeStudents = await this.prisma.student.findMany({
      where: {
        academicYearId: session.academicYearId,
        classId: session.classId,
        sectionId: session.sectionId,
        status: 'ACTIVE',
      },
      select: { id: true },
    });

    const markedIds = new Set(session.records.map((r) => r.studentId));
    const unmarked = activeStudents.filter((s) => !markedIds.has(s.id));

    if (unmarked.length > 0) {
      await this.prisma.attendanceRecord.createMany({
        data: unmarked.map((s) => ({
          clientRecordUuid: crypto.randomUUID(),
          sessionId: session.id,
          studentId: s.id,
          attendanceDate: session.sessionDate,
          status: AttendanceStatus.ABSENT,
          verificationMethod: VerificationMethod.MANUAL_LIST,
          markedById: userId,
        })),
        skipDuplicates: true,
      });
    }

    await this.prisma.attendanceSession.update({
      where: { id: session.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });

    await this.recomputeSessionCounts(session.id);

    await this.audit.log({
      userId,
      module: 'attendance',
      action: 'ATTENDANCE_SESSION_SUBMIT',
      entityType: 'ATTENDANCE_SESSION',
      entityId: session.id,
      details: { autoMarkedAbsent: unmarked.length },
    });

    return this.getSessionDetail(session.id);
  }

  async recomputeSessionCounts(sessionId: string) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
      include: { records: true },
    });
    if (!session) return;

    const totalEnrolled = await this.prisma.student.count({
      where: {
        academicYearId: session.academicYearId,
        classId: session.classId,
        sectionId: session.sectionId,
        status: 'ACTIVE',
      },
    });

    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let pendingCount = 0;

    for (const r of session.records) {
      if (r.status === 'PRESENT' || r.status === 'MANUAL') presentCount++;
      else if (r.status === 'ABSENT') absentCount++;
      else if (r.status === 'LATE') lateCount++;
      else if (r.status === 'LEAVE') leaveCount++;
      else if (r.status === 'PENDING_REVIEW') pendingCount++;
    }

    const unmarked = Math.max(0, totalEnrolled - session.records.length);
    pendingCount += unmarked;

    await this.prisma.attendanceSession.update({
      where: { id: sessionId },
      data: {
        totalEnrolled,
        presentCount,
        absentCount,
        lateCount,
        leaveCount,
        pendingCount,
      },
    });
  }

  async listSessions(filters: {
    date?: string;
    classId?: string;
    sectionId?: string;
    status?: string;
  }) {
    const where: any = {};
    if (filters.date) where.sessionDate = this.normalizeDate(filters.date);
    if (filters.classId) where.classId = filters.classId;
    if (filters.sectionId) where.sectionId = filters.sectionId;
    if (filters.status) where.status = filters.status;

    const items = await this.prisma.attendanceSession.findMany({
      where,
      orderBy: [{ sessionDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        classMaster: { select: { name: true } },
        section: { select: { name: true } },
        academicYear: { select: { name: true } },
        takenBy: { select: { fullName: true, username: true } },
      },
    });

    return { items };
  }

  async getSessionDetail(sessionId: string) {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
      include: {
        classMaster: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        takenBy: { select: { id: true, fullName: true, username: true } },
        records: {
          include: {
            student: {
              select: {
                id: true,
                studentCode: true,
                admissionNumber: true,
                rollNumber: true,
                fullName: true,
                faceEnrollmentStatus: true,
              },
            },
          },
        },
      },
    });
    if (!session) throw new NotFoundException('Attendance session not found');

    const students = await this.prisma.student.findMany({
      where: {
        academicYearId: session.academicYearId,
        classId: session.classId,
        sectionId: session.sectionId,
        status: 'ACTIVE',
      },
      orderBy: { rollNumber: 'asc' },
      select: {
        id: true,
        studentCode: true,
        admissionNumber: true,
        rollNumber: true,
        fullName: true,
        faceEnrollmentStatus: true,
      },
    });

    const recordByStudent = new Map(session.records.map((r) => [r.studentId, r]));
    const roster = students.map((s) => ({
      student: s,
      record: recordByStudent.get(s.id) ?? null,
    }));

    return { session, roster };
  }

  async getModificationLogs(limit = 50) {
    const items = await this.prisma.attendanceModificationLog.findMany({
      orderBy: { modifiedAt: 'desc' },
      take: Math.min(limit, 200),
      include: {
        modifiedBy: { select: { fullName: true, username: true } },
      },
    });
    return { items };
  }

  /** Phase 10: Idempotent Offline Sync Endpoint */
  async syncOfflineBatch(dto: SyncBatchDto, userId: string, deviceId?: string) {
    let syncedSessions = 0;
    let syncedRecords = 0;

    for (const sItem of dto.sessions) {
      const sessionDate = this.normalizeDate(sItem.sessionDate);
      const totalEnrolled = await this.prisma.student.count({
        where: {
          academicYearId: sItem.academicYearId,
          classId: sItem.classId,
          sectionId: sItem.sectionId,
          status: 'ACTIVE',
        },
      });

      const session = await this.prisma.attendanceSession.upsert({
        where: {
          sessionDate_classId_sectionId: {
            sessionDate,
            classId: sItem.classId,
            sectionId: sItem.sectionId,
          },
        },
        create: {
          clientSessionUuid: sItem.clientSessionUuid,
          sessionDate,
          academicYearId: sItem.academicYearId,
          classId: sItem.classId,
          sectionId: sItem.sectionId,
          takenById: userId,
          deviceId: deviceId ?? null,
          mode: sItem.mode,
          status: sItem.submitted ? 'SUBMITTED' : 'DRAFT',
          totalEnrolled,
          submittedAt: sItem.submitted ? new Date() : null,
          syncedAt: new Date(),
        },
        update: {
          syncedAt: new Date(),
          ...(sItem.submitted ? { status: 'SUBMITTED', submittedAt: new Date() } : {}),
        },
      });
      syncedSessions++;

      for (const rItem of sItem.records) {
        await this.prisma.attendanceRecord.upsert({
          where: {
            studentId_attendanceDate: {
              studentId: rItem.studentId,
              attendanceDate: sessionDate,
            },
          },
          create: {
            clientRecordUuid: rItem.clientRecordUuid,
            sessionId: session.id,
            studentId: rItem.studentId,
            attendanceDate: sessionDate,
            status: rItem.status,
            verificationMethod: rItem.verificationMethod,
            confidenceScore: rItem.confidenceScore ?? null,
            isLate: rItem.status === 'LATE',
            remarks: rItem.remarks ?? null,
            markedById: userId,
            markedAt: rItem.markedAt ? new Date(rItem.markedAt) : new Date(),
          },
          update: {
            status: rItem.status,
            verificationMethod: rItem.verificationMethod,
            confidenceScore: rItem.confidenceScore ?? null,
            isLate: rItem.status === 'LATE',
            remarks: rItem.remarks ?? null,
          },
        });
        syncedRecords++;
      }

      await this.recomputeSessionCounts(session.id);
    }

    return {
      syncedSessions,
      syncedRecords,
      syncedAt: new Date().toISOString(),
    };
  }
}
