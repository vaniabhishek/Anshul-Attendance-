import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, TeacherStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import {
  CreateTeacherDto,
  MarkTeacherAttendanceBatchDto,
  ProvisionTeacherPinDto,
  UpdateTeacherDto,
} from './dto/teachers.dto';
import { TeacherAttendanceExportRow, TeachersExportService } from './teachers-export.service';

@Injectable()
export class TeachersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly exportService: TeachersExportService,
  ) {}

  async listTeachers(params: { status?: TeacherStatus; search?: string }) {
    const items = await this.prisma.teacher.findMany({
      where: {
        status: params.status || undefined,
        OR: params.search
          ? [
              { fullName: { contains: params.search, mode: 'insensitive' } },
              { teacherCode: { contains: params.search, mode: 'insensitive' } },
              { mobile: { contains: params.search, mode: 'insensitive' } },
              { email: { contains: params.search, mode: 'insensitive' } },
            ]
          : undefined,
      },
      orderBy: { fullName: 'asc' },
      include: {
        user: { select: { id: true, username: true, isActive: true, pinUpdatedAt: true } },
        classTeacherSections: {
          include: { classMaster: { select: { id: true, name: true } } },
        },
        allocations: {
          include: {
            academicYear: { select: { id: true, name: true } },
            classMaster: { select: { id: true, name: true } },
            section: { select: { id: true, name: true } },
          },
        },
      },
    });

    return {
      items,
      summary: {
        total: items.length,
        activeCount: items.filter((t) => t.status === 'ACTIVE').length,
        withLoginCount: items.filter((t) => Boolean(t.userId)).length,
        faceEnrolledCount: items.filter((t) => t.faceEnrollmentStatus === 'ENROLLED').length,
      },
    };
  }

  async createTeacher(actor: AuthenticatedUser, dto: CreateTeacherDto) {
    const dupCode = await this.prisma.teacher.findUnique({
      where: { teacherCode: dto.teacherCode.trim() },
    });
    if (dupCode) {
      throw new BadRequestException(`Teacher code "${dto.teacherCode}" already exists.`);
    }

    if (dto.createLoginAccount && !dto.loginPin) {
      throw new BadRequestException('A 6-digit PIN is required when creating a login account.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      let userId: string | undefined;

      if (dto.createLoginAccount && dto.loginPin) {
        const teacherRole = await tx.role.findUnique({ where: { code: 'TEACHER' } });
        if (!teacherRole) {
          throw new BadRequestException('TEACHER role is not seeded in RBAC.');
        }
        const username = (dto.loginUsername?.trim() || dto.teacherCode.trim()).toLowerCase();
        const existingUser = await tx.user.findUnique({ where: { username } });
        if (existingUser) {
          throw new BadRequestException(`Login username "${username}" is already taken.`);
        }

        const pinHash = await bcrypt.hash(dto.loginPin, 10);
        const user = await tx.user.create({
          data: {
            username,
            fullName: dto.fullName.trim(),
            email: dto.email?.trim() || null,
            mobile: dto.mobile.trim(),
            roleId: teacherRole.id,
            pinHash,
            isActive: true,
          },
        });
        userId = user.id;
      }

      const teacher = await tx.teacher.create({
        data: {
          userId,
          teacherCode: dto.teacherCode.trim(),
          fullName: dto.fullName.trim(),
          mobile: dto.mobile.trim(),
          email: dto.email?.trim() || null,
          status: dto.status ?? 'ACTIVE',
        },
      });

      if (dto.allocations && dto.allocations.length > 0) {
        for (const alloc of dto.allocations) {
          await tx.teacherAllocation.create({
            data: {
              teacherId: teacher.id,
              academicYearId: alloc.academicYearId,
              classId: alloc.classId,
              sectionId: alloc.sectionId,
              isClassTeacher: Boolean(alloc.isClassTeacher),
            },
          });
          if (alloc.isClassTeacher) {
            await tx.sectionMaster.update({
              where: { id: alloc.sectionId },
              data: { classTeacherId: teacher.id },
            });
          }
        }
      }

      return teacher;
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_CREATED',
      entityType: 'TEACHER',
      entityId: created.id,
      details: { teacherCode: created.teacherCode, hasLogin: Boolean(created.userId) },
    });

    return created;
  }

  async updateTeacher(actor: AuthenticatedUser, id: string, dto: UpdateTeacherDto) {
    const existing = await this.prisma.teacher.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Teacher not found.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const teacher = await tx.teacher.update({
        where: { id },
        data: {
          fullName: dto.fullName?.trim(),
          mobile: dto.mobile?.trim(),
          email: dto.email?.trim(),
          status: dto.status,
        },
      });

      if (dto.allocations) {
        await tx.teacherAllocation.deleteMany({ where: { teacherId: id } });
        for (const alloc of dto.allocations) {
          await tx.teacherAllocation.create({
            data: {
              teacherId: id,
              academicYearId: alloc.academicYearId,
              classId: alloc.classId,
              sectionId: alloc.sectionId,
              isClassTeacher: Boolean(alloc.isClassTeacher),
            },
          });
          if (alloc.isClassTeacher) {
            await tx.sectionMaster.update({
              where: { id: alloc.sectionId },
              data: { classTeacherId: id },
            });
          }
        }
      }

      return teacher;
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_UPDATED',
      entityType: 'TEACHER',
      entityId: id,
    });

    return updated;
  }

  async provisionOrResetPin(
    actor: AuthenticatedUser,
    teacherId: string,
    dto: ProvisionTeacherPinDto,
  ) {
    const teacher = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!teacher) throw new NotFoundException('Teacher not found.');

    const pinHash = await bcrypt.hash(dto.pin, 10);

    if (teacher.userId) {
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: teacher.userId },
          data: {
            pinHash,
            pinUpdatedAt: new Date(),
            failedPinAttempts: 0,
            lockedUntil: null,
            isActive: true,
          },
        }),
        this.prisma.userSession.updateMany({
          where: { userId: teacher.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: 'ADMIN_PIN_RESET' },
        }),
      ]);
    } else {
      const teacherRole = await this.prisma.role.findUnique({ where: { code: 'TEACHER' } });
      if (!teacherRole) throw new BadRequestException('TEACHER role not found.');
      const username = (dto.username?.trim() || teacher.teacherCode).toLowerCase();
      const user = await this.prisma.user.create({
        data: {
          username,
          fullName: teacher.fullName,
          email: teacher.email,
          mobile: teacher.mobile,
          roleId: teacherRole.id,
          pinHash,
          isActive: true,
        },
      });
      await this.prisma.teacher.update({
        where: { id: teacher.id },
        data: { userId: user.id },
      });
    }

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_PIN_PROVISIONED',
      entityType: 'TEACHER',
      entityId: teacherId,
    });

    return { ok: true, message: 'Teacher 6-digit login PIN configured successfully.' };
  }

  // ==========================================
  // TEACHER ATTENDANCE MARKING & LATE RULE
  // ==========================================

  private async getTeacherLateRule(): Promise<{ startTime: string; graceMinutes: number }> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'attendance.late_rule.teacher' },
    });
    const val = (setting?.valueJson as { startTime?: string; graceMinutes?: number } | null) ?? {};
    return {
      startTime: val.startTime ?? '08:15',
      graceMinutes: val.graceMinutes ?? 10,
    };
  }

  evaluateLateStatus(
    attendanceDateIso: string,
    checkInIso: string | undefined,
    requestedStatus: AttendanceStatus,
    rule: { startTime: string; graceMinutes: number },
  ): { finalStatus: AttendanceStatus; isLate: boolean; lateMinutes: number } {
    if (!checkInIso || (requestedStatus !== 'PRESENT' && requestedStatus !== 'LATE')) {
      return {
        finalStatus: requestedStatus,
        isLate: requestedStatus === 'LATE',
        lateMinutes: 0,
      };
    }

    const [hh, mm] = rule.startTime.split(':').map(Number);
    const baseDate = new Date(`${attendanceDateIso.slice(0, 10)}T00:00:00`);
    const cutoff = new Date(baseDate);
    cutoff.setHours(hh, mm + rule.graceMinutes, 0, 0);

    const checkIn = new Date(checkInIso);
    const diffMs = checkIn.getTime() - cutoff.getTime();
    if (diffMs > 0) {
      const lateMinutes = Math.ceil(diffMs / 60000);
      return { finalStatus: 'LATE', isLate: true, lateMinutes };
    }

    return { finalStatus: 'PRESENT', isLate: false, lateMinutes: 0 };
  }

  async getTeacherAttendanceByDate(dateStr: string) {
    const targetDate = new Date(dateStr.slice(0, 10));
    const [teachers, records, lateRule] = await Promise.all([
      this.prisma.teacher.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: targetDate },
      }),
      this.getTeacherLateRule(),
    ]);

    const recordMap = new Map(records.map((r) => [r.teacherId, r]));
    const rows = teachers.map((teacher) => {
      const rec = recordMap.get(teacher.id) ?? null;
      return {
        teacher,
        attendance: rec,
      };
    });

    return {
      date: dateStr.slice(0, 10),
      lateRule,
      rows,
      summary: {
        total: rows.length,
        present: rows.filter((r) => r.attendance?.status === 'PRESENT').length,
        late: rows.filter((r) => r.attendance?.status === 'LATE').length,
        absent: rows.filter((r) => r.attendance?.status === 'ABSENT').length,
        leave: rows.filter((r) => r.attendance?.status === 'LEAVE').length,
        unmarked: rows.filter((r) => !r.attendance).length,
      },
    };
  }

  async markTeacherAttendance(actor: AuthenticatedUser, dto: MarkTeacherAttendanceBatchDto) {
    const dateIso = dto.attendanceDate.slice(0, 10);
    const targetDate = new Date(dateIso);
    const lateRule = await this.getTeacherLateRule();

    const results = await this.prisma.$transaction(async (tx) => {
      const saved = [];
      for (const item of dto.records) {
        const evalResult = this.evaluateLateStatus(dateIso, item.checkInTime, item.status, lateRule);

        const existing = await tx.teacherAttendanceRecord.findUnique({
          where: {
            teacherId_attendanceDate: {
              teacherId: item.teacherId,
              attendanceDate: targetDate,
            },
          },
        });

        if (existing) {
          const updated = await tx.teacherAttendanceRecord.update({
            where: { id: existing.id },
            data: {
              status: evalResult.finalStatus,
              verificationMethod: item.verificationMethod ?? 'ADMIN_WEB',
              checkInTime: item.checkInTime ? new Date(item.checkInTime) : existing.checkInTime,
              checkOutTime: item.checkOutTime ? new Date(item.checkOutTime) : existing.checkOutTime,
              isLate: evalResult.isLate,
              lateMinutes: evalResult.lateMinutes,
              remarks: item.remarks,
              markedById: actor.userId,
            },
          });

          if (existing.status !== evalResult.finalStatus) {
            await tx.attendanceModificationLog.create({
              data: {
                recordType: 'TEACHER',
                recordId: existing.id,
                previousStatus: existing.status,
                newStatus: evalResult.finalStatus,
                reason: item.remarks ?? 'Updated via Teacher Attendance Console',
                modifiedById: actor.userId,
              },
            });
          }
          saved.push(updated);
        } else {
          const created = await tx.teacherAttendanceRecord.create({
            data: {
              clientRecordUuid: uuidv4(),
              teacherId: item.teacherId,
              attendanceDate: targetDate,
              status: evalResult.finalStatus,
              verificationMethod: item.verificationMethod ?? 'ADMIN_WEB',
              checkInTime: item.checkInTime ? new Date(item.checkInTime) : null,
              checkOutTime: item.checkOutTime ? new Date(item.checkOutTime) : null,
              isLate: evalResult.isLate,
              lateMinutes: evalResult.lateMinutes,
              remarks: item.remarks,
              markedById: actor.userId,
              deviceId: actor.deviceId,
            },
          });
          saved.push(created);
        }
      }
      return saved;
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_ATTENDANCE_MARKED',
      details: { date: dateIso, count: results.length },
    });

    return { savedCount: results.length, records: results };
  }

  async exportTeacherAttendance(dateStr: string, format: 'xlsx' | 'csv' | 'pdf') {
    const [school, data] = await Promise.all([
      this.prisma.schoolProfile.findFirst(),
      this.getTeacherAttendanceByDate(dateStr),
    ]);

    const rows: TeacherAttendanceExportRow[] = data.rows.map((r) => ({
      teacherCode: r.teacher.teacherCode,
      fullName: r.teacher.fullName,
      mobile: r.teacher.mobile,
      status: r.attendance?.status ?? 'PENDING_REVIEW',
      checkInTime: r.attendance?.checkInTime
        ? new Date(r.attendance.checkInTime).toISOString().slice(11, 16)
        : '',
      checkOutTime: r.attendance?.checkOutTime
        ? new Date(r.attendance.checkOutTime).toISOString().slice(11, 16)
        : '',
      isLate: r.attendance?.isLate ?? false,
      lateMinutes: r.attendance?.lateMinutes ?? 0,
      remarks: r.attendance?.remarks ?? '',
    }));

    return this.exportService.exportTeacherAttendance(
      rows,
      data.date,
      format,
      school?.schoolName ?? 'School Attendance System',
    );
  }
}
