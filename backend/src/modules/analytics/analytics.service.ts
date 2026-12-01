import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.module';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardOverview() {
    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const fourteenDaysAgo = new Date(today);
    fourteenDaysAgo.setUTCDate(today.getUTCDate() - 13);

    const [
      totalStudents,
      enrolledStudentFaces,
      totalTeachers,
      enrolledTeacherFaces,
      todayRecords,
      todayTeacherRecords,
      pendingSessions,
      trendRecords,
      todayAbsentees,
    ] = await Promise.all([
      this.prisma.student.count({ where: { status: 'ACTIVE' } }),
      this.prisma.student.count({
        where: { status: 'ACTIVE', faceEnrollmentStatus: 'ENROLLED' },
      }),
      this.prisma.teacher.count({ where: { status: 'ACTIVE' } }),
      this.prisma.teacher.count({
        where: { status: 'ACTIVE', faceEnrollmentStatus: 'ENROLLED' },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: today },
        select: { status: true },
      }),
      this.prisma.teacherAttendanceRecord.findMany({
        where: { attendanceDate: today },
        select: { status: true },
      }),
      this.prisma.attendanceSession.count({ where: { status: 'DRAFT' } }),
      this.prisma.attendanceRecord.findMany({
        where: { attendanceDate: { gte: fourteenDaysAgo, lte: today } },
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
    ]);

    const todayPresent = todayRecords.filter(
      (r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL',
    ).length;
    const todayAbsent = todayRecords.filter((r) => r.status === 'ABSENT').length;
    const teacherPresent = todayTeacherRecords.filter(
      (r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'MANUAL',
    ).length;

    const trendMap = new Map<
      string,
      { date: string; present: number; late: number; absent: number }
    >();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo);
      d.setUTCDate(fourteenDaysAgo.getUTCDate() + i);
      const key = d.toISOString().slice(0, 10);
      trendMap.set(key, { date: key, present: 0, late: 0, absent: 0 });
    }
    for (const r of trendRecords) {
      const key = r.attendanceDate.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      if (r.status === 'PRESENT' || r.status === 'MANUAL') bucket.present++;
      else if (r.status === 'LATE') bucket.late++;
      else if (r.status === 'ABSENT') bucket.absent++;
    }

    return {
      kpis: {
        totalStudents,
        enrolledStudentFaces,
        totalTeachers,
        enrolledTeacherFaces,
        todayPresent,
        todayAbsent,
        todayMarkedTotal: todayRecords.length,
        todayAttendanceRate:
          todayRecords.length > 0
            ? Number(((todayPresent / todayRecords.length) * 100).toFixed(1))
            : 0,
        teacherPresent,
        teacherMarkedTotal: todayTeacherRecords.length,
        pendingSessions,
      },
      trend: Array.from(trendMap.values()),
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
