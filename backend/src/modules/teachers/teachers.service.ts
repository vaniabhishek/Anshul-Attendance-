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
  TeacherClockDto,
  UpdateTeacherDto,
} from './dto/teachers.dto';

export interface TeacherAttendanceRule {
  reportingTime: string;
  graceCutoffTime: string;
  closingTime: string;
  halfDayDepartureThreshold: string;
  latePenaltyThreshold: number;
  latePenaltyDeductionDays: number;
  weeklyHoliday: string;
  timezone: string;
  startTime?: string;
  graceMinutes?: number;
}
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

  private async getTeacherLateRule(): Promise<TeacherAttendanceRule> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'attendance.late_rule.teacher' },
    });
    const val = (setting?.valueJson as Partial<TeacherAttendanceRule> | null) ?? {};
    const reportingTime = val.reportingTime ?? val.startTime ?? '10:15';
    let graceCutoffTime = val.graceCutoffTime ?? '10:40';
    if (!val.graceCutoffTime && val.startTime && typeof val.graceMinutes === 'number') {
      const [hh, mm] = val.startTime.split(':').map(Number);
      const total = hh * 60 + mm + val.graceMinutes;
      graceCutoffTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    }
    return {
      reportingTime,
      graceCutoffTime,
      closingTime: val.closingTime ?? '16:00',
      halfDayDepartureThreshold: val.halfDayDepartureThreshold ?? '13:00',
      latePenaltyThreshold: val.latePenaltyThreshold ?? 4,
      latePenaltyDeductionDays: val.latePenaltyDeductionDays ?? 0.5,
      weeklyHoliday: val.weeklyHoliday ?? 'SUNDAY',
      timezone: val.timezone ?? 'Asia/Kolkata',
    };
  }

  private getZonedDateAndMinutes(date: Date, timeZone: string): { dateIso: string; minutesOfDay: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    return {
      dateIso: `${get('year')}-${get('month')}-${get('day')}`,
      minutesOfDay: hour * 60 + minute,
    };
  }

  private toMinutes(hhmm: string): number {
    const [hh, mm] = hhmm.split(':').map(Number);
    return hh * 60 + mm;
  }

  evaluateLateStatus(
    attendanceDateIso: string,
    checkInIso: string | undefined,
    requestedStatus: AttendanceStatus,
    rule: Partial<Pick<TeacherAttendanceRule, 'reportingTime' | 'graceCutoffTime' | 'timezone'>> & {
      startTime?: string;
      graceMinutes?: number;
    },
  ): { finalStatus: AttendanceStatus; isLate: boolean; lateMinutes: number } {
    if (!checkInIso || (requestedStatus !== 'PRESENT' && requestedStatus !== 'LATE')) {
      return {
        finalStatus: requestedStatus,
        isLate: requestedStatus === 'LATE',
        lateMinutes: 0,
      };
    }

    const tz = rule.timezone || 'Asia/Kolkata';
    const checkIn = new Date(checkInIso);
    const { minutesOfDay } = this.getZonedDateAndMinutes(checkIn, tz);
    const reportingMin = this.toMinutes(rule.reportingTime || rule.startTime || '10:15');
    const cutoffMin = rule.graceCutoffTime
      ? this.toMinutes(rule.graceCutoffTime)
      : reportingMin + (rule.graceMinutes ?? 25);

    if (minutesOfDay > cutoffMin) {
      const lateMinutes = Math.max(1, minutesOfDay - cutoffMin);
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

  private async buildClockResponse(teacherId: string, rule: TeacherAttendanceRule, todayIso: string) {
    const teacher = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!teacher) throw new NotFoundException('Teacher not found.');

    const targetDate = new Date(todayIso);
    const monthStart = new Date(`${todayIso.slice(0, 7)}-01`);
    const monthEnd = new Date(monthStart);
    monthEnd.setMonth(monthEnd.getMonth() + 1);

    const [todayRecord, monthRecords] = await Promise.all([
      this.prisma.teacherAttendanceRecord.findUnique({
        where: { teacherId_attendanceDate: { teacherId, attendanceDate: targetDate } },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: {
          teacherId,
          attendanceDate: { gte: monthStart, lt: monthEnd },
        },
      }),
    ]);

    const lateCount = monthRecords.filter((r) => r.isLate || r.status === 'LATE').length;
    const halfDayCount = monthRecords.filter((r) => r.status === 'HALF_DAY').length;
    const presentCount = monthRecords.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
    const penaltyUnits = Math.floor(lateCount / Math.max(1, rule.latePenaltyThreshold));
    const lateDeductionDays = penaltyUnits * rule.latePenaltyDeductionDays;

    const workedMinutes =
      todayRecord?.checkInTime && todayRecord?.checkOutTime
        ? Math.max(0, Math.round((todayRecord.checkOutTime.getTime() - todayRecord.checkInTime.getTime()) / 60000))
        : null;

    return {
      date: todayIso,
      serverNow: new Date().toISOString(),
      teacher: {
        id: teacher.id,
        teacherCode: teacher.teacherCode,
        fullName: teacher.fullName,
        mobile: teacher.mobile,
        status: teacher.status,
      },
      rule,
      todayRecord,
      workedMinutes,
      monthlySummary: {
        month: todayIso.slice(0, 7),
        presentCount,
        lateCount,
        halfDayCount,
        lateDeductionDays,
      },
    };
  }

  async getTeacherClockStatus(teacherCode: string) {
    if (!teacherCode?.trim()) {
      throw new BadRequestException('Teacher ID (teacherCode) is required.');
    }
    const teacher = await this.prisma.teacher.findFirst({
      where: { teacherCode: { equals: teacherCode.trim(), mode: 'insensitive' } },
    });
    if (!teacher) {
      throw new NotFoundException(`No teacher found with ID "${teacherCode.trim()}".`);
    }
    const rule = await this.getTeacherLateRule();
    const { dateIso } = this.getZonedDateAndMinutes(new Date(), rule.timezone);
    return this.buildClockResponse(teacher.id, rule, dateIso);
  }

  async clockInTeacher(actor: AuthenticatedUser, dto: TeacherClockDto) {
    const teacher = await this.prisma.teacher.findFirst({
      where: { teacherCode: { equals: dto.teacherCode.trim(), mode: 'insensitive' } },
    });
    if (!teacher) {
      throw new NotFoundException(`No teacher found with ID "${dto.teacherCode.trim()}".`);
    }
    if (teacher.status !== 'ACTIVE') {
      throw new BadRequestException(`Teacher account ${teacher.teacherCode} is ${teacher.status}.`);
    }

    const rule = await this.getTeacherLateRule();
    const now = new Date();
    const { dateIso } = this.getZonedDateAndMinutes(now, rule.timezone);
    const targetDate = new Date(dateIso);

    const existing = await this.prisma.teacherAttendanceRecord.findUnique({
      where: { teacherId_attendanceDate: { teacherId: teacher.id, attendanceDate: targetDate } },
    });
    if (existing?.checkInTime) {
      throw new BadRequestException(`${teacher.fullName} is already clocked in today.`);
    }

    const evalResult = this.evaluateLateStatus(dateIso, now.toISOString(), 'PRESENT', rule);

    if (existing) {
      await this.prisma.teacherAttendanceRecord.update({
        where: { id: existing.id },
        data: {
          status: evalResult.finalStatus,
          verificationMethod: 'MANUAL_LIST',
          checkInTime: now,
          isLate: evalResult.isLate,
          lateMinutes: evalResult.lateMinutes,
          remarks: dto.remarks ?? existing.remarks,
          markedById: actor.userId,
          deviceId: actor.deviceId,
        },
      });
    } else {
      await this.prisma.teacherAttendanceRecord.create({
        data: {
          clientRecordUuid: uuidv4(),
          teacherId: teacher.id,
          attendanceDate: targetDate,
          status: evalResult.finalStatus,
          verificationMethod: 'MANUAL_LIST',
          checkInTime: now,
          isLate: evalResult.isLate,
          lateMinutes: evalResult.lateMinutes,
          remarks: dto.remarks,
          markedById: actor.userId,
          deviceId: actor.deviceId,
        },
      });
    }

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_CLOCK_IN',
      entityType: 'TEACHER',
      entityId: teacher.id,
      details: {
        teacherCode: teacher.teacherCode,
        date: dateIso,
        status: evalResult.finalStatus,
        lateMinutes: evalResult.lateMinutes,
      },
    });

    return this.buildClockResponse(teacher.id, rule, dateIso);
  }

  async clockOutTeacher(actor: AuthenticatedUser, dto: TeacherClockDto) {
    const teacher = await this.prisma.teacher.findFirst({
      where: { teacherCode: { equals: dto.teacherCode.trim(), mode: 'insensitive' } },
    });
    if (!teacher) {
      throw new NotFoundException(`No teacher found with ID "${dto.teacherCode.trim()}".`);
    }

    const rule = await this.getTeacherLateRule();
    const now = new Date();
    const { dateIso, minutesOfDay } = this.getZonedDateAndMinutes(now, rule.timezone);
    const targetDate = new Date(dateIso);

    const existing = await this.prisma.teacherAttendanceRecord.findUnique({
      where: { teacherId_attendanceDate: { teacherId: teacher.id, attendanceDate: targetDate } },
    });
    if (!existing || !existing.checkInTime) {
      throw new BadRequestException(`${teacher.fullName} has not clocked in today.`);
    }
    if (existing.checkOutTime) {
      throw new BadRequestException(`${teacher.fullName} has already clocked out today.`);
    }

    const halfDayCutoffMin = this.toMinutes(rule.halfDayDepartureThreshold);
    const isEarlyHalfDay = minutesOfDay < halfDayCutoffMin;
    const nextStatus = isEarlyHalfDay ? AttendanceStatus.HALF_DAY : existing.status;
    const nextRemarks = isEarlyHalfDay
      ? [dto.remarks ?? existing.remarks, `Early departure before ${rule.halfDayDepartureThreshold}`]
          .filter(Boolean)
          .join(' | ')
      : dto.remarks ?? existing.remarks;

    await this.prisma.teacherAttendanceRecord.update({
      where: { id: existing.id },
      data: {
        checkOutTime: now,
        status: nextStatus,
        remarks: nextRemarks,
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_CLOCK_OUT',
      entityType: 'TEACHER',
      entityId: teacher.id,
      details: {
        teacherCode: teacher.teacherCode,
        date: dateIso,
        status: nextStatus,
        isEarlyHalfDay,
      },
    });

    return this.buildClockResponse(teacher.id, rule, dateIso);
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
