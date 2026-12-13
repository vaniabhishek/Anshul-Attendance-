import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, TeacherStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import {
  CreateAcademicHolidayDto,
  CreateTeacherDto,
  CreateTeacherLeaveDto,
  MarkTeacherAttendanceBatchDto,
  ProvisionTeacherPinDto,
  ReviewTeacherLeaveDto,
  TeacherClockDto,
  UpdateTeacherDto,
} from './dto/teachers.dto';
import {
  TeacherAttendanceExportRow,
  TeacherMonthlyPayrollRow,
  TeachersExportService,
} from './teachers-export.service';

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
      school?.schoolName ?? 'Anshul Vidhya Mandir Bhabra',
    );
  }

  // ==========================================
  // LEAVE PLANNER, HOLIDAYS, CALENDAR & PAYROLL
  // ==========================================

  private async getLeavePolicy(): Promise<{
    monthlyPaidLeaves: number;
    carryForward: boolean;
    sandwichRule: boolean;
  }> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'attendance.teacher_leave_policy' },
    });
    const val =
      (setting?.valueJson as {
        monthlyPaidLeaves?: number;
        carryForward?: boolean;
        sandwichRule?: boolean;
      } | null) ?? {};
    return {
      monthlyPaidLeaves: Number(val.monthlyPaidLeaves ?? 1),
      carryForward: Boolean(val.carryForward),
      sandwichRule: Boolean(val.sandwichRule),
    };
  }

  private async assertMonthNotLocked(monthKey: string) {
    const locked = await this.prisma.finalizedMonth.findUnique({
      where: { monthKey },
    });
    if (locked?.isLocked) {
      throw new BadRequestException(
        `Attendance for ${monthKey} is finalized and locked. Admin must reopen the month to make changes.`,
      );
    }
  }

  private enumerateDates(fromIso: string, toIso: string): string[] {
    const start = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${toIso.slice(0, 10)}T00:00:00Z`);
    if (end < start) {
      throw new BadRequestException('toDate cannot be earlier than fromDate.');
    }
    const dates: string[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      dates.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
      if (dates.length > 62) {
        throw new BadRequestException('Leave range cannot exceed 62 days.');
      }
    }
    return dates;
  }

  async listTeacherLeaves(filters: {
    teacherCode?: string;
    month?: string;
    status?: string;
  }) {
    const where: Record<string, unknown> = {};
    let teacherRecord: { id: string; teacherCode: string; fullName: string } | null = null;

    if (filters.teacherCode?.trim()) {
      teacherRecord = await this.prisma.teacher.findFirst({
        where: { teacherCode: { equals: filters.teacherCode.trim(), mode: 'insensitive' } },
        select: { id: true, teacherCode: true, fullName: true },
      });
      if (!teacherRecord) {
        throw new NotFoundException(`No teacher found with ID "${filters.teacherCode.trim()}".`);
      }
      where.teacherId = teacherRecord.id;
    }

    if (filters.status && ['PENDING', 'APPROVED', 'REJECTED'].includes(filters.status)) {
      where.status = filters.status;
    }

    if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
      const mStart = new Date(`${filters.month}-01`);
      const mEnd = new Date(mStart);
      mEnd.setMonth(mEnd.getMonth() + 1);
      where.fromDate = { gte: mStart, lt: mEnd };
    }

    const [items, policy] = await Promise.all([
      this.prisma.teacherLeaveRequest.findMany({
        where,
        include: {
          teacher: { select: { id: true, teacherCode: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.getLeavePolicy(),
    ]);

    let balance: {
      month: string;
      monthlyPaidLeaves: number;
      usedPaidLeaves: number;
      remainingPaidLeaves: number;
    } | null = null;

    if (teacherRecord) {
      const monthKey =
        filters.month && /^\d{4}-\d{2}$/.test(filters.month)
          ? filters.month
          : new Date().toISOString().slice(0, 7);
      const mStart = new Date(`${monthKey}-01`);
      const mEnd = new Date(mStart);
      mEnd.setMonth(mEnd.getMonth() + 1);
      const approved = await this.prisma.teacherLeaveRequest.findMany({
        where: {
          teacherId: teacherRecord.id,
          status: 'APPROVED',
          fromDate: { gte: mStart, lt: mEnd },
        },
      });
      const usedPaidLeaves = approved.reduce((s, l) => s + (l.paidDays ?? 0), 0);
      balance = {
        month: monthKey,
        monthlyPaidLeaves: policy.monthlyPaidLeaves,
        usedPaidLeaves,
        remainingPaidLeaves: Math.max(0, policy.monthlyPaidLeaves - usedPaidLeaves),
      };
    }

    return { items, policy, balance };
  }

  async createTeacherLeave(actor: AuthenticatedUser, dto: CreateTeacherLeaveDto) {
    const teacher = await this.prisma.teacher.findFirst({
      where: { teacherCode: { equals: dto.teacherCode.trim(), mode: 'insensitive' } },
    });
    if (!teacher) {
      throw new NotFoundException(`No teacher found with ID "${dto.teacherCode.trim()}".`);
    }

    const fromIso = dto.fromDate.slice(0, 10);
    const toIso = dto.toDate.slice(0, 10);
    await this.assertMonthNotLocked(fromIso.slice(0, 7));

    const fromDate = new Date(fromIso);
    const toDate = new Date(toIso);

    const overlap = await this.prisma.teacherLeaveRequest.findFirst({
      where: {
        teacherId: teacher.id,
        status: { in: ['PENDING', 'APPROVED'] },
        fromDate: { lte: toDate },
        toDate: { gte: fromDate },
      },
    });
    if (overlap) {
      throw new BadRequestException(
        'Overlapping leave request already exists for the selected dates.',
      );
    }

    const dates = this.enumerateDates(fromIso, toIso);
    const holidays = await this.prisma.academicHoliday.findMany({
      where: { holidayDate: { gte: fromDate, lte: toDate } },
    });
    const holidaySet = new Set(
      holidays.filter((h) => !h.isWorking).map((h) => h.holidayDate.toISOString().slice(0, 10)),
    );
    const specialWorkingSet = new Set(
      holidays.filter((h) => h.isWorking).map((h) => h.holidayDate.toISOString().slice(0, 10)),
    );

    let totalDays = 0;
    if (dto.isHalfDay) {
      if (dates.length > 1) {
        throw new BadRequestException('Half-day leave must be for a single date.');
      }
      totalDays = 0.5;
    } else {
      const policy = await this.getLeavePolicy();
      for (const d of dates) {
        if (policy.sandwichRule) {
          totalDays += 1;
          continue;
        }
        const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
        const isSunday = dow === 0 && !specialWorkingSet.has(d);
        if (!isSunday && !holidaySet.has(d)) {
          totalDays += 1;
        }
      }
      if (totalDays === 0) totalDays = dates.length;
    }

    const created = await this.prisma.teacherLeaveRequest.create({
      data: {
        teacherId: teacher.id,
        leaveType: dto.leaveType.trim().toUpperCase(),
        fromDate,
        toDate,
        isHalfDay: Boolean(dto.isHalfDay),
        totalDays,
        reason: dto.reason.trim(),
        status: 'PENDING',
        isPaid: false,
        paidDays: 0,
      },
      include: {
        teacher: { select: { id: true, teacherCode: true, fullName: true } },
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'TEACHER_LEAVE_APPLIED',
      entityType: 'TEACHER_LEAVE',
      entityId: created.id,
      details: {
        teacherCode: teacher.teacherCode,
        fromDate: fromIso,
        toDate: toIso,
        totalDays,
      },
    });

    return created;
  }

  async reviewTeacherLeave(
    actor: AuthenticatedUser,
    leaveId: string,
    dto: ReviewTeacherLeaveDto,
  ) {
    const leave = await this.prisma.teacherLeaveRequest.findUnique({
      where: { id: leaveId },
      include: { teacher: true },
    });
    if (!leave) throw new NotFoundException('Leave request not found.');

    const fromIso = leave.fromDate.toISOString().slice(0, 10);
    const toIso = leave.toDate.toISOString().slice(0, 10);
    const monthKey = fromIso.slice(0, 7);
    await this.assertMonthNotLocked(monthKey);

    let isPaid = false;
    let paidDays = 0;

    if (dto.decision === 'APPROVED' && leave.leaveType !== 'UNPAID') {
      const policy = await this.getLeavePolicy();
      const mStart = new Date(`${monthKey}-01`);
      const mEnd = new Date(mStart);
      mEnd.setMonth(mEnd.getMonth() + 1);
      const priorApproved = await this.prisma.teacherLeaveRequest.findMany({
        where: {
          teacherId: leave.teacherId,
          status: 'APPROVED',
          id: { not: leave.id },
          fromDate: { gte: mStart, lt: mEnd },
        },
      });
      const usedPaid = priorApproved.reduce((s, l) => s + (l.paidDays ?? 0), 0);
      const remaining = Math.max(0, policy.monthlyPaidLeaves - usedPaid);
      paidDays = Math.min(leave.totalDays, remaining);
      isPaid = paidDays > 0;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.teacherLeaveRequest.update({
        where: { id: leave.id },
        data: {
          status: dto.decision,
          isPaid,
          paidDays,
          adminRemarks: dto.adminRemarks?.trim() ?? null,
          reviewedById: actor.userId,
          reviewedAt: new Date(),
        },
        include: {
          teacher: { select: { id: true, teacherCode: true, fullName: true } },
        },
      });

      if (dto.decision === 'APPROVED') {
        const dates = this.enumerateDates(fromIso, toIso);
        for (const d of dates) {
          const targetDate = new Date(d);
          const status = leave.isHalfDay ? AttendanceStatus.HALF_DAY : AttendanceStatus.LEAVE;
          const remark = `${leave.leaveType} (${isPaid ? 'Paid Leave' : 'Unpaid Leave'}) - Approved`;
          await tx.teacherAttendanceRecord.upsert({
            where: {
              teacherId_attendanceDate: {
                teacherId: leave.teacherId,
                attendanceDate: targetDate,
              },
            },
            create: {
              clientRecordUuid: uuidv4(),
              teacherId: leave.teacherId,
              attendanceDate: targetDate,
              status,
              verificationMethod: 'ADMIN_WEB',
              remarks: remark,
              markedById: actor.userId,
            },
            update: {
              status,
              verificationMethod: 'ADMIN_WEB',
              remarks: remark,
              markedById: actor.userId,
            },
          });
        }
      }

      return saved;
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: `TEACHER_LEAVE_${dto.decision}`,
      entityType: 'TEACHER_LEAVE',
      entityId: leave.id,
      details: {
        teacherCode: leave.teacher.teacherCode,
        isPaid,
        paidDays,
        adminRemarks: dto.adminRemarks,
      },
    });

    return updated;
  }

  async listHolidays(month?: string) {
    const where: Record<string, unknown> = {};
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const mStart = new Date(`${month}-01`);
      const mEnd = new Date(mStart);
      mEnd.setMonth(mEnd.getMonth() + 1);
      where.holidayDate = { gte: mStart, lt: mEnd };
    }
    return this.prisma.academicHoliday.findMany({
      where,
      orderBy: { holidayDate: 'asc' },
    });
  }

  async upsertHoliday(actor: AuthenticatedUser, dto: CreateAcademicHolidayDto) {
    const dateIso = dto.holidayDate.slice(0, 10);
    const holiday = await this.prisma.academicHoliday.upsert({
      where: { holidayDate: new Date(dateIso) },
      update: {
        name: dto.name.trim(),
        holidayType: dto.holidayType ?? 'FESTIVAL',
        isWorking: Boolean(dto.isWorking),
      },
      create: {
        holidayDate: new Date(dateIso),
        name: dto.name.trim(),
        holidayType: dto.holidayType ?? 'FESTIVAL',
        isWorking: Boolean(dto.isWorking),
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'HOLIDAY_UPSERTED',
      entityType: 'ACADEMIC_HOLIDAY',
      entityId: holiday.id,
      details: { date: dateIso, name: holiday.name, isWorking: holiday.isWorking },
    });

    return holiday;
  }

  async deleteHoliday(id: string) {
    await this.prisma.academicHoliday.delete({ where: { id } });
    return { ok: true };
  }

  private async computeTeacherMonthSummary(
    teacher: { id: string; teacherCode: string; fullName: string },
    monthKey: string,
    rule: TeacherAttendanceRule,
    leavePolicy: { monthlyPaidLeaves: number },
    holidays: Array<{ holidayDate: Date; name: string; isWorking: boolean }>,
  ) {
    const [yearStr, monthStr] = monthKey.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const mStart = new Date(`${monthKey}-01`);
    const mEnd = new Date(mStart);
    mEnd.setMonth(mEnd.getMonth() + 1);

    const { dateIso: todayIst } = this.getZonedDateAndMinutes(new Date(), rule.timezone);

    const [records, approvedLeaves] = await Promise.all([
      this.prisma.teacherAttendanceRecord.findMany({
        where: { teacherId: teacher.id, attendanceDate: { gte: mStart, lt: mEnd } },
      }),
      this.prisma.teacherLeaveRequest.findMany({
        where: {
          teacherId: teacher.id,
          status: 'APPROVED',
          fromDate: { lt: mEnd },
          toDate: { gte: mStart },
        },
      }),
    ]);

    const recordMap = new Map(
      records.map((r) => [r.attendanceDate.toISOString().slice(0, 10), r]),
    );
    const holidayMap = new Map(
      holidays.map((h) => [h.holidayDate.toISOString().slice(0, 10), h]),
    );

    const paidDates = new Set<string>();
    const unpaidDates = new Set<string>();
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    for (const lv of approvedLeaves) {
      if (lv.fromDate.toISOString().slice(0, 7) === monthKey) {
        paidLeaveDays += lv.paidDays ?? 0;
        unpaidLeaveDays += Math.max(0, lv.totalDays - (lv.paidDays ?? 0));
      }
      const dList = this.enumerateDates(
        lv.fromDate.toISOString().slice(0, 10),
        lv.toDate.toISOString().slice(0, 10),
      );
      for (const d of dList) {
        if (d.startsWith(monthKey)) {
          if (lv.isPaid) paidDates.add(d);
          else unpaidDates.add(d);
        }
      }
    }

    let workingDays = 0;
    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let holidayCount = 0;

    const days: Array<{
      date: string;
      dayNumber: number;
      dayOfWeek: number;
      status: string;
      checkInTime: Date | null;
      checkOutTime: Date | null;
      lateMinutes: number;
      remarks: string | null;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
      const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      const hol = holidayMap.get(dateStr);
      const isSpecialWorking = Boolean(hol?.isWorking);
      const isNonWorkingHoliday = Boolean(hol && !hol.isWorking);
      const isSundayOff = dow === 0 && !isSpecialWorking;

      if (isNonWorkingHoliday || isSundayOff) {
        holidayCount++;
        days.push({
          date: dateStr,
          dayNumber: day,
          dayOfWeek: dow,
          status: isNonWorkingHoliday ? 'HOLIDAY' : 'WEEKLY_OFF',
          checkInTime: null,
          checkOutTime: null,
          lateMinutes: 0,
          remarks: hol?.name ?? (isSundayOff ? 'Sunday' : null),
        });
        continue;
      }

      workingDays++;
      const rec = recordMap.get(dateStr);
      let status = 'FUTURE';
      if (rec) {
        if (rec.status === 'LEAVE') {
          status = paidDates.has(dateStr) ? 'PAID_LEAVE' : 'UNPAID_LEAVE';
        } else {
          status = rec.status;
        }
        if (rec.status === 'PRESENT') presentDays++;
        else if (rec.status === 'LATE') {
          presentDays++;
          lateDays++;
        } else if (rec.status === 'HALF_DAY') {
          halfDays++;
        } else if (rec.status === 'ABSENT') {
          absentDays++;
        }
      } else if (paidDates.has(dateStr)) {
        status = 'PAID_LEAVE';
      } else if (unpaidDates.has(dateStr)) {
        status = 'UNPAID_LEAVE';
      } else if (dateStr < todayIst) {
        status = 'ABSENT';
        absentDays++;
      }

      days.push({
        date: dateStr,
        dayNumber: day,
        dayOfWeek: dow,
        status,
        checkInTime: rec?.checkInTime ?? null,
        checkOutTime: rec?.checkOutTime ?? null,
        lateMinutes: rec?.lateMinutes ?? 0,
        remarks: rec?.remarks ?? null,
      });
    }

    const penaltyUnits = Math.floor(lateDays / Math.max(1, rule.latePenaltyThreshold));
    const latePenaltyDeductionDays = Number(
      (penaltyUnits * rule.latePenaltyDeductionDays).toFixed(2),
    );
    const effectiveAttendanceDays = Number(
      Math.max(0, presentDays + halfDays * 0.5 - latePenaltyDeductionDays).toFixed(2),
    );
    const salaryPayableDays = Number(
      Math.max(0, effectiveAttendanceDays + paidLeaveDays).toFixed(2),
    );
    const unpaidOrAbsentDays = Number((absentDays + unpaidLeaveDays).toFixed(2));

    return {
      teacher,
      summary: {
        calendarDays: daysInMonth,
        workingDays,
        presentDays,
        lateDays,
        halfDays,
        paidLeaveDays,
        unpaidLeaveDays,
        absentDays,
        unpaidOrAbsentDays,
        holidays: holidayCount,
        latePenaltyDeductionDays,
        effectiveAttendanceDays,
        salaryPayableDays,
        monthlyPaidLeavesAllowance: leavePolicy.monthlyPaidLeaves,
      },
      days,
    };
  }

  async getTeacherMonthlyCalendar(teacherCode: string, monthKey: string) {
    if (!teacherCode?.trim()) {
      throw new BadRequestException('teacherCode is required.');
    }
    const teacher = await this.prisma.teacher.findFirst({
      where: { teacherCode: { equals: teacherCode.trim(), mode: 'insensitive' } },
      select: { id: true, teacherCode: true, fullName: true },
    });
    if (!teacher) {
      throw new NotFoundException(`No teacher found with ID "${teacherCode.trim()}".`);
    }

    const [rule, leavePolicy, holidays, lockRow] = await Promise.all([
      this.getTeacherLateRule(),
      this.getLeavePolicy(),
      this.listHolidays(monthKey),
      this.prisma.finalizedMonth.findUnique({ where: { monthKey } }),
    ]);

    const result = await this.computeTeacherMonthSummary(
      teacher,
      monthKey,
      rule,
      leavePolicy,
      holidays,
    );

    return {
      month: monthKey,
      isLocked: Boolean(lockRow?.isLocked),
      ...result,
    };
  }

  async getTeacherMonthlyReport(monthKey: string) {
    const [teachers, rule, leavePolicy, holidays, lockRow] = await Promise.all([
      this.prisma.teacher.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { teacherCode: 'asc' },
        select: { id: true, teacherCode: true, fullName: true },
      }),
      this.getTeacherLateRule(),
      this.getLeavePolicy(),
      this.listHolidays(monthKey),
      this.prisma.finalizedMonth.findUnique({ where: { monthKey } }),
    ]);

    const rows: TeacherMonthlyPayrollRow[] = [];
    for (const t of teachers) {
      const calc = await this.computeTeacherMonthSummary(
        t,
        monthKey,
        rule,
        leavePolicy,
        holidays,
      );
      rows.push({
        teacherCode: t.teacherCode,
        fullName: t.fullName,
        workingDays: calc.summary.workingDays,
        presentDays: calc.summary.presentDays,
        lateDays: calc.summary.lateDays,
        halfDays: calc.summary.halfDays,
        paidLeaveDays: calc.summary.paidLeaveDays,
        unpaidOrAbsentDays: calc.summary.unpaidOrAbsentDays,
        latePenaltyDeductionDays: calc.summary.latePenaltyDeductionDays,
        effectiveAttendanceDays: calc.summary.effectiveAttendanceDays,
        salaryPayableDays: calc.summary.salaryPayableDays,
      });
    }

    return {
      month: monthKey,
      isLocked: Boolean(lockRow?.isLocked),
      lockedAt: lockRow?.lockedAt ?? null,
      leavePolicy,
      rule,
      rows,
    };
  }

  async exportTeacherMonthlyPayroll(monthKey: string) {
    const [school, report] = await Promise.all([
      this.prisma.schoolProfile.findFirst(),
      this.getTeacherMonthlyReport(monthKey),
    ]);
    return this.exportService.exportTeacherMonthlyPayroll(
      report.rows,
      monthKey,
      report.isLocked,
      school?.schoolName ?? 'Anshul Vidhya Mandir Bhabra',
    );
  }

  async lockMonth(actor: AuthenticatedUser, monthKey: string) {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      throw new BadRequestException('Month must be in YYYY-MM format.');
    }
    const saved = await this.prisma.finalizedMonth.upsert({
      where: { monthKey },
      update: { isLocked: true, lockedById: actor.userId, lockedAt: new Date(), reopenReason: null },
      create: { monthKey, isLocked: true, lockedById: actor.userId },
    });
    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'MONTH_LOCKED',
      entityType: 'FINALIZED_MONTH',
      entityId: monthKey,
    });
    return saved;
  }

  async reopenMonth(actor: AuthenticatedUser, monthKey: string, reason: string) {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      throw new BadRequestException('Month must be in YYYY-MM format.');
    }
    const saved = await this.prisma.finalizedMonth.upsert({
      where: { monthKey },
      update: { isLocked: false, reopenReason: reason.trim() },
      create: { monthKey, isLocked: false, reopenReason: reason.trim() },
    });
    await this.auditService.log({
      userId: actor.userId,
      module: 'teachers',
      action: 'MONTH_REOPENED',
      entityType: 'FINALIZED_MONTH',
      entityId: monthKey,
      details: { reason: reason.trim() },
    });
    return saved;
  }
}
