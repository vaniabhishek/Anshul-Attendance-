import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FaceEnrollmentStatus, StudentStatus } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { CreateStudentDto, UpdateStudentDto } from './dto/students.dto';
import { StudentExportRow, StudentsExportService } from './students-export.service';

export interface StudentFilterQuery {
  academicYearId?: string;
  classId?: string;
  sectionId?: string;
  status?: StudentStatus;
  faceEnrollmentStatus?: FaceEnrollmentStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly exportService: StudentsExportService,
  ) {}

  private buildWhere(q: StudentFilterQuery) {
    return {
      academicYearId: q.academicYearId || undefined,
      classId: q.classId || undefined,
      sectionId: q.sectionId || undefined,
      status: q.status || undefined,
      faceEnrollmentStatus: q.faceEnrollmentStatus || undefined,
      OR: q.search
        ? [
            { fullName: { contains: q.search, mode: 'insensitive' as const } },
            { admissionNumber: { contains: q.search, mode: 'insensitive' as const } },
            { studentCode: { contains: q.search, mode: 'insensitive' as const } },
            { rollNumber: { contains: q.search, mode: 'insensitive' as const } },
            { guardianMobile: { contains: q.search, mode: 'insensitive' as const } },
          ]
        : undefined,
    };
  }

  async listStudents(q: StudentFilterQuery) {
    const page = Math.max(1, q.page ?? 1);
    const pageSize = Math.min(2000, Math.max(1, q.pageSize ?? 50));
    const where = this.buildWhere(q);

    const [items, total, activeCount, enrolledCount] = await Promise.all([
      this.prisma.student.findMany({
        where,
        orderBy: [{ classMaster: { numericOrder: 'asc' } }, { rollNumber: 'asc' }, { fullName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          academicYear: { select: { id: true, name: true } },
          classMaster: { select: { id: true, name: true } },
          section: { select: { id: true, name: true } },
        },
      }),
      this.prisma.student.count({ where }),
      this.prisma.student.count({ where: { ...where, status: 'ACTIVE' } }),
      this.prisma.student.count({ where: { ...where, faceEnrollmentStatus: 'ENROLLED' } }),
    ]);

    return {
      items,
      pagination: { page, pageSize, total },
      summary: {
        total,
        activeCount,
        inactiveCount: total - activeCount,
        enrolledCount,
        pendingFaceCount: total - enrolledCount,
      },
    };
  }

  async getStudent(id: string) {
    const student = await this.prisma.student.findUnique({
      where: { id },
      include: {
        academicYear: true,
        classMaster: true,
        section: true,
      },
    });
    if (!student) throw new NotFoundException('Student not found.');
    return student;
  }

  async createStudent(actor: AuthenticatedUser, dto: CreateStudentDto) {
    const existingAdm = await this.prisma.student.findUnique({
      where: { admissionNumber: dto.admissionNumber },
    });
    if (existingAdm) {
      throw new BadRequestException(`Admission number "${dto.admissionNumber}" already exists.`);
    }

    const section = await this.prisma.sectionMaster.findUnique({ where: { id: dto.sectionId } });
    if (!section || section.classId !== dto.classId) {
      throw new BadRequestException('Selected section does not belong to selected class.');
    }

    const studentCode =
      dto.studentCode?.trim() ||
      `STU-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    const created = await this.prisma.student.create({
      data: {
        studentCode,
        admissionNumber: dto.admissionNumber.trim(),
        rollNumber: dto.rollNumber.trim(),
        fullName: dto.fullName.trim(),
        dateOfBirth: new Date(dto.dateOfBirth),
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        sectionId: dto.sectionId,
        guardianName: dto.guardianName.trim(),
        guardianMobile: dto.guardianMobile.trim(),
        guardianEmail: dto.guardianEmail?.trim(),
        secondaryGuardianMobile: dto.secondaryGuardianMobile?.trim(),
        address: dto.address?.trim(),
        status: dto.status ?? 'ACTIVE',
      },
      include: {
        academicYear: { select: { id: true, name: true } },
        classMaster: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      deviceId: actor.deviceId,
      module: 'students',
      action: 'STUDENT_CREATED',
      entityType: 'STUDENT',
      entityId: created.id,
      details: { admissionNumber: created.admissionNumber, fullName: created.fullName },
    });

    return created;
  }

  async updateStudent(actor: AuthenticatedUser, id: string, dto: UpdateStudentDto) {
    const existing = await this.prisma.student.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Student not found.');

    const updated = await this.prisma.student.update({
      where: { id },
      data: {
        ...dto,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
      },
      include: {
        academicYear: { select: { id: true, name: true } },
        classMaster: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'students',
      action: 'STUDENT_UPDATED',
      entityType: 'STUDENT',
      entityId: id,
    });

    return updated;
  }

  async deactivateStudent(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.student.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Student not found.');

    const updated = await this.prisma.student.update({
      where: { id },
      data: { status: 'INACTIVE' },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'students',
      action: 'STUDENT_DEACTIVATED',
      entityType: 'STUDENT',
      entityId: id,
    });

    return updated;
  }

  async getStudentAttendanceHistory(
    id: string,
    params: { fromDate?: string; toDate?: string },
  ) {
    await this.getStudent(id);
    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        studentId: id,
        attendanceDate: {
          gte: params.fromDate ? new Date(params.fromDate) : undefined,
          lte: params.toDate ? new Date(params.toDate) : undefined,
        },
      },
      orderBy: { attendanceDate: 'desc' },
      take: 120,
    });

    const present = records.filter((r) => r.status === 'PRESENT').length;
    const late = records.filter((r) => r.status === 'LATE').length;
    const absent = records.filter((r) => r.status === 'ABSENT').length;
    const leave = records.filter((r) => r.status === 'LEAVE').length;
    const total = records.length;
    const percentage = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 0;

    return {
      records,
      summary: { total, present, late, absent, leave, percentage },
    };
  }

  getSampleTemplate(format: 'xlsx' | 'csv') {
    return this.exportService.buildSampleTemplate(format);
  }

  async importStudents(actor: AuthenticatedUser, buffer: Buffer, originalFilename: string) {
    const parsedRows = await this.exportService.parseImportBuffer(buffer, originalFilename);

    let createdCount = 0;
    let updatedCount = 0;
    const errors: { rowNumber: number; error: string }[] = [];

    for (const row of parsedRows) {
      try {
        const year = await this.prisma.academicYear.findUnique({
          where: { name: row.academicYear },
        });
        if (!year) {
          throw new Error(`AcademicYear "${row.academicYear}" not found`);
        }

        const cls = await this.prisma.classMaster.findUnique({
          where: { academicYearId_name: { academicYearId: year.id, name: row.className } },
        });
        if (!cls) {
          throw new Error(`Class "${row.className}" not found in "${row.academicYear}"`);
        }

        const sec = await this.prisma.sectionMaster.findUnique({
          where: { classId_name: { classId: cls.id, name: row.sectionName } },
        });
        if (!sec) {
          throw new Error(`Section "${row.sectionName}" not found in "${row.className}"`);
        }

        const existing = await this.prisma.student.findUnique({
          where: { admissionNumber: row.admissionNumber },
        });

        if (existing) {
          await this.prisma.student.update({
            where: { id: existing.id },
            data: {
              rollNumber: row.rollNumber,
              fullName: row.fullName,
              dateOfBirth: new Date(row.dateOfBirth),
              academicYearId: year.id,
              classId: cls.id,
              sectionId: sec.id,
              guardianName: row.guardianName,
              guardianMobile: row.guardianMobile,
              guardianEmail: row.guardianEmail,
              secondaryGuardianMobile: row.secondaryGuardianMobile,
              address: row.address,
            },
          });
          updatedCount++;
        } else {
          await this.prisma.student.create({
            data: {
              studentCode: `STU-${row.admissionNumber}`,
              admissionNumber: row.admissionNumber,
              rollNumber: row.rollNumber,
              fullName: row.fullName,
              dateOfBirth: new Date(row.dateOfBirth),
              academicYearId: year.id,
              classId: cls.id,
              sectionId: sec.id,
              guardianName: row.guardianName,
              guardianMobile: row.guardianMobile,
              guardianEmail: row.guardianEmail,
              secondaryGuardianMobile: row.secondaryGuardianMobile,
              address: row.address,
              status: 'ACTIVE',
            },
          });
          createdCount++;
        }
      } catch (err) {
        errors.push({
          rowNumber: row.rowNumber,
          error: err instanceof Error ? err.message : 'Row import failed',
        });
      }
    }

    await this.auditService.log({
      userId: actor.userId,
      module: 'students',
      action: 'STUDENTS_IMPORTED',
      details: {
        filename: originalFilename,
        rowsProcessed: parsedRows.length,
        createdCount,
        updatedCount,
        errorCount: errors.length,
      },
    });

    return {
      rowsProcessed: parsedRows.length,
      createdCount,
      updatedCount,
      errors,
    };
  }

  async exportStudents(q: StudentFilterQuery, format: 'xlsx' | 'csv' | 'pdf') {
    const [school, students] = await Promise.all([
      this.prisma.schoolProfile.findFirst(),
      this.prisma.student.findMany({
        where: this.buildWhere(q),
        orderBy: [{ classMaster: { numericOrder: 'asc' } }, { rollNumber: 'asc' }],
        include: {
          academicYear: { select: { name: true } },
          classMaster: { select: { name: true } },
          section: { select: { name: true } },
        },
      }),
    ]);

    const rows: StudentExportRow[] = students.map((s) => ({
      studentCode: s.studentCode,
      admissionNumber: s.admissionNumber,
      rollNumber: s.rollNumber,
      fullName: s.fullName,
      dateOfBirth: s.dateOfBirth.toISOString().slice(0, 10),
      academicYear: s.academicYear.name,
      className: s.classMaster.name,
      sectionName: s.section.name,
      guardianName: s.guardianName,
      guardianMobile: s.guardianMobile,
      guardianEmail: s.guardianEmail ?? '',
      secondaryGuardianMobile: s.secondaryGuardianMobile ?? '',
      status: s.status,
      faceEnrollmentStatus: s.faceEnrollmentStatus,
    }));

    return this.exportService.exportStudents(
      rows,
      format,
      school?.schoolName ?? 'School Attendance System',
    );
  }
}
