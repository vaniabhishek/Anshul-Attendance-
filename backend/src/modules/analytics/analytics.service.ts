import { Injectable } from '@nestjs/common';
import { formatDateDDMMYY } from '../../common/utils/date-format';
import { PrismaService } from '../../prisma/prisma.module';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private getIstTodayUtc(): Date {
    const istStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return new Date(`${istStr}T00:00:00.000Z`);
  }

  private computeMaxConsecutiveAbsences(
    records: Array<{ attendanceDate: Date; status: string }>,
  ): number {
    if (records.length === 0) return 0;
    const sorted = [...records].sort(
      (a, b) => b.attendanceDate.getTime() - a.attendanceDate.getTime(),
    );
    let streak = 0;
    for (const r of sorted) {
      if (r.status === 'ABSENT') streak++;
      else break;
    }
    return streak;
  }

  async getDashboardOverview() {
    const today = this.getIstTodayUtc();
    const fourteenDaysAgo = new Date(today);
    fourteenDaysAgo.setUTCDate(today.getUTCDate() - 13);
    const twentyEightDaysAgo = new Date(today);
    twentyEightDaysAgo.setUTCDate(today.getUTCDate() - 27);
    const monthStart = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
    );

    const [
      totalStudents,
      enrolledStudentFaces,
      totalTeachers,
      enrolledTeacherFaces,
      totalClasses,
      totalSections,
      todayRecords,
      todayTeacherRecords,
      pendingSessions,
      pendingLeaveRequests,
      notificationsSent,
      trendRecords,
      trendTeacherRecords,
      weeklyStudentRecords,
      weeklyTeacherRecords,
      todayAbsentees,
      recentStudentAbsences,
      recentTeacherRecords,
      monthLateTeachers,
    ] = await Promise.all([
      this.prisma.student.count({ where: { status: 'ACTIVE' } }),
      this.prisma.student.count({
        where: { status: 'ACTIVE', faceEnrollmentStatus: 'ENROLLED' },
      }),
      this.prisma.teacher.count({ where: { status: 'ACTIVE' } }),
      this.prisma.teacher.count({
        where: { status: 'ACTIVE', faceEnrollmentStatus: 'ENROLLED' },
      }),
      this.prisma.classMaster.count(),
      this.prisma.sectionMaster.count(),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: today },
        include: {
          student: { select: { classMaster: { select: { name: true } } } },
        },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: today },
        select: { status: true },
      }),
      this.prisma.attendanceSession.count({ where: { status: 'DRAFT' } }),
      this.prisma.teacherLeaveRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.notificationQueue.count({ where: { status: 'SENT' } }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: { gte: fourteenDaysAgo, lte: today } },
        select: { attendanceDate: true, status: true },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: { gte: fourteenDaysAgo, lte: today } },
        select: { attendanceDate: true, status: true },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: { gte: twentyEightDaysAgo, lte: today } },
        select: { attendanceDate: true, status: true },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: { gte: twentyEightDaysAgo, lte: today } },
        select: { attendanceDate: true, status: true },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: today, status: 'ABSENT' },
        take: 25,
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              rollNumber: true,
              guardianMobile: true,
              classMaster: { select: { name: true } },
              section: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: { gte: fourteenDaysAgo, lte: today } },
        select: {
          studentId: true,
          attendanceDate: true,
          status: true,
          student: {
            select: {
              id: true,
              admissionNumber: true,
              fullName: true,
              guardianMobile: true,
              classMaster: { select: { name: true } },
              section: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: { gte: fourteenDaysAgo, lte: today } },
        select: {
          teacherId: true,
          attendanceDate: true,
          status: true,
          teacher: {
            select: {
              id: true,
              teacherCode: true,
              fullName: true,
              mobile: true,
            },
          },
        },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: {
          attendanceDate: { gte: monthStart, lte: today },
          isLate: true,
        },
        select: {
          teacherId: true,
          lateMinutes: true,
          teacher: { select: { teacherCode: true, fullName: true } },
        },
      }),
    ]);

    const todayPresent = todayRecords.filter(
      (r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL',
    ).length;
    const todayAbsent = todayRecords.filter((r) => r.status === 'ABSENT').length;
    const todayLate = todayRecords.filter((r) => r.status === 'LATE').length;

    const teacherPresent = todayTeacherRecords.filter(
      (r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL',
    ).length;
    const teacherLate = todayTeacherRecords.filter((r) => r.status === 'LATE').length;
    const teacherAbsent = todayTeacherRecords.filter((r) => r.status === 'ABSENT').length;

    // 14-day daily trend
    const trendMap = new Map<
      string,
      { date: string; present: number; late: number; absent: number; teacherPresent: number }
    >();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo);
      d.setUTCDate(fourteenDaysAgo.getUTCDate() + i);
      const key = d.toISOString().slice(0, 10);
      trendMap.set(key, { date: key, present: 0, late: 0, absent: 0, teacherPresent: 0 });
    }
    for (const r of trendRecords) {
      const key = r.attendanceDate.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      if (r.status === 'PRESENT' || r.status === 'MANUAL') bucket.present++;
      else if (r.status === 'LATE') bucket.late++;
      else if (r.status === 'ABSENT') bucket.absent++;
    }
    for (const r of trendTeacherRecords) {
      const key = r.attendanceDate.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      if (r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL') {
        bucket.teacherPresent++;
      }
    }

    // Weekly summary (4 weeks)
    const weeklyTrend = [0, 1, 2, 3].map((wIdx) => {
      const wStart = new Date(twentyEightDaysAgo);
      wStart.setUTCDate(twentyEightDaysAgo.getUTCDate() + wIdx * 7);
      const wEnd = new Date(wStart);
      wEnd.setUTCDate(wStart.getUTCDate() + 6);
      const sRecs = weeklyStudentRecords.filter(
        (r) => r.attendanceDate >= wStart && r.attendanceDate <= wEnd,
      );
      const tRecs = weeklyTeacherRecords.filter(
        (r) => r.attendanceDate >= wStart && r.attendanceDate <= wEnd,
      );
      const sPres = sRecs.filter((r) => r.status !== 'ABSENT').length;
      const tPres = tRecs.filter((r) => r.status !== 'ABSENT').length;
      return {
        week: `Wk ${wIdx + 1} (${formatDateDDMMYY(wStart)})`,
        studentRate: sRecs.length > 0 ? Number(((sPres / sRecs.length) * 100).toFixed(1)) : 0,
        teacherRate: tRecs.length > 0 ? Number(((tPres / tRecs.length) * 100).toFixed(1)) : 0,
      };
    });

    // Class-wise breakdown today
    const classMap = new Map<string, { className: string; present: number; absent: number }>();
    for (const r of todayRecords) {
      const cname = r.student.classMaster.name;
      if (!classMap.has(cname)) {
        classMap.set(cname, { className: cname, present: 0, absent: 0 });
      }
      const entry = classMap.get(cname)!;
      if (r.status === 'ABSENT') entry.absent++;
      else entry.present++;
    }

    // Consecutive absences (2+, 3+, 5+ days) for students
    const studentStreakMap = new Map<
      string,
      {
        student: {
          id: string;
          admissionNumber: string;
          fullName: string;
          guardianMobile: string;
          classMaster: { name: string };
          section: { name: string };
        };
        records: Array<{ attendanceDate: Date; status: string }>;
      }
    >();
    for (const r of recentStudentAbsences) {
      if (!studentStreakMap.has(r.studentId)) {
        studentStreakMap.set(r.studentId, { student: r.student, records: [] });
      }
      studentStreakMap.get(r.studentId)!.records.push({
        attendanceDate: r.attendanceDate,
        status: r.status,
      });
    }
    const consecutiveAbsentStudents = Array.from(studentStreakMap.values())
      .map((entry) => ({
        id: entry.student.id,
        code: entry.student.admissionNumber,
        fullName: entry.student.fullName,
        classSection: `${entry.student.classMaster.name}-${entry.student.section.name}`,
        contact: entry.student.guardianMobile,
        consecutiveDays: this.computeMaxConsecutiveAbsences(entry.records),
      }))
      .filter((item) => item.consecutiveDays >= 2)
      .sort((a, b) => b.consecutiveDays - a.consecutiveDays);

    // Consecutive absences (2+, 3+, 5+ days) for teachers
    const teacherStreakMap = new Map<
      string,
      {
        teacher: { id: string; teacherCode: string; fullName: string; mobile: string };
        records: Array<{ attendanceDate: Date; status: string }>;
      }
    >();
    for (const r of recentTeacherRecords) {
      if (!teacherStreakMap.has(r.teacherId)) {
        teacherStreakMap.set(r.teacherId, { teacher: r.teacher, records: [] });
      }
      teacherStreakMap.get(r.teacherId)!.records.push({
        attendanceDate: r.attendanceDate,
        status: r.status,
      });
    }
    const consecutiveAbsentTeachers = Array.from(teacherStreakMap.values())
      .map((entry) => ({
        id: entry.teacher.id,
        code: entry.teacher.teacherCode,
        fullName: entry.teacher.fullName,
        contact: entry.teacher.mobile,
        consecutiveDays: this.computeMaxConsecutiveAbsences(entry.records),
      }))
      .filter((item) => item.consecutiveDays >= 2)
      .sort((a, b) => b.consecutiveDays - a.consecutiveDays);

    // Frequent latecomers (teachers this month)
    const lateMap = new Map<
      string,
      { teacherCode: string; fullName: string; lateCount: number; totalLateMinutes: number }
    >();
    for (const r of monthLateTeachers) {
      if (!lateMap.has(r.teacherId)) {
        lateMap.set(r.teacherId, {
          teacherCode: r.teacher.teacherCode,
          fullName: r.teacher.fullName,
          lateCount: 0,
          totalLateMinutes: 0,
        });
      }
      const entry = lateMap.get(r.teacherId)!;
      entry.lateCount++;
      entry.totalLateMinutes += r.lateMinutes ?? 0;
    }
    const frequentLateTeachers = Array.from(lateMap.values())
      .sort((a, b) => b.lateCount - a.lateCount)
      .slice(0, 10);

    return {
      kpis: {
        totalStudents,
        enrolledStudentFaces,
        totalTeachers,
        enrolledTeacherFaces,
        totalClasses,
        totalSections,
        todayPresent,
        todayAbsent,
        todayLate,
        todayMarkedTotal: todayRecords.length,
        todayAttendanceRate:
          todayRecords.length > 0
            ? Number(((todayPresent / todayRecords.length) * 100).toFixed(1))
            : 0,
        teacherPresent,
        teacherLate,
        teacherAbsent,
        teacherMarkedTotal: todayTeacherRecords.length,
        pendingSessions,
        pendingLeaveRequests,
        notificationsSent,
      },
      trend: Array.from(trendMap.values()),
      weeklyTrend,
      classBreakdown: Array.from(classMap.values()),
      consecutiveAbsentStudents,
      consecutiveAbsentTeachers,
      frequentLateTeachers,
      todayAbsentees: todayAbsentees.map((a) => ({
        studentId: a.student.id,
        fullName: a.student.fullName,
        rollNumber: a.student.rollNumber,
        classSection: `${a.student.classMaster.name}-${a.student.section.name}`,
        guardianMobile: a.student.guardianMobile,
      })),
    };
  }
}
