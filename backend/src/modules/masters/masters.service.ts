import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import {
  AllocateStudentsDto,
  AllocateTeacherDto,
  CreateAcademicYearDto,
  CreateClassDto,
  CreateSectionDto,
  UpdateAcademicYearDto,
  UpdateClassDto,
  UpdateSchoolProfileDto,
  UpdateSectionDto,
} from './dto/masters.dto';
import { MastersExportService, SectionExportRow } from './masters-export.service';

@Injectable()
export class MastersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly exportService: MastersExportService,
  ) {}

  // ==========================================
  // SCHOOL PROFILE
  // ==========================================

  getSchoolProfile() {
    return this.prisma.schoolProfile.findFirst();
  }

  async updateSchoolProfile(actor: AuthenticatedUser, dto: UpdateSchoolProfileDto) {
    const profile = await this.prisma.schoolProfile.findFirst();
    if (!profile) {
      return this.prisma.schoolProfile.create({
        data: {
          schoolCode: 'SCH-001',
          schoolName: dto.schoolName,
          address: dto.address,
          phone: dto.phone,
          email: dto.email,
          timezone: dto.timezone ?? 'Asia/Kolkata',
        },
      });
    }

    const updated = await this.prisma.schoolProfile.update({
      where: { id: profile.id },
      data: dto,
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'SCHOOL_PROFILE_UPDATED',
      entityType: 'SCHOOL_PROFILE',
      entityId: updated.id,
    });

    return updated;
  }

  // ==========================================
  // ACADEMIC YEAR MASTER
  // ==========================================

  listAcademicYears() {
    return this.prisma.academicYear.findMany({
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      include: {
        _count: {
          select: { classes: true, students: true },
        },
      },
    });
  }

  async createAcademicYear(actor: AuthenticatedUser, dto: CreateAcademicYearDto) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) {
      throw new BadRequestException('End date must be after start date.');
    }

    const existing = await this.prisma.academicYear.findUnique({ where: { name: dto.name } });
    if (existing) {
      throw new BadRequestException(`Academic year "${dto.name}" already exists.`);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({ data: { isCurrent: false } });
      }
      return tx.academicYear.create({
        data: {
          name: dto.name,
          startDate: start,
          endDate: end,
          isCurrent: Boolean(dto.isCurrent),
        },
      });
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'ACADEMIC_YEAR_CREATED',
      entityType: 'ACADEMIC_YEAR',
      entityId: created.id,
      details: { name: created.name, isCurrent: created.isCurrent },
    });

    return created;
  }

  async updateAcademicYear(actor: AuthenticatedUser, id: string, dto: UpdateAcademicYearDto) {
    const existing = await this.prisma.academicYear.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Academic year not found.');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({ where: { id: { not: id } }, data: { isCurrent: false } });
      }
      return tx.academicYear.update({
        where: { id },
        data: {
          name: dto.name,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          isCurrent: dto.isCurrent,
        },
      });
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'ACADEMIC_YEAR_UPDATED',
      entityType: 'ACADEMIC_YEAR',
      entityId: id,
    });

    return updated;
  }

  async deleteAcademicYear(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.academicYear.findUnique({
      where: { id },
      include: { _count: { select: { classes: true, students: true } } },
    });
    if (!existing) throw new NotFoundException('Academic year not found.');
    if (existing._count.classes > 0 || existing._count.students > 0) {
      throw new BadRequestException('Cannot delete academic year that has classes or students.');
    }

    await this.prisma.academicYear.delete({ where: { id } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'ACADEMIC_YEAR_DELETED',
      entityType: 'ACADEMIC_YEAR',
      entityId: id,
    });
    return { ok: true };
  }

  // ==========================================
  // CLASS MASTER
  // ==========================================

  listClasses(params: { academicYearId?: string; search?: string }) {
    return this.prisma.classMaster.findMany({
      where: {
        academicYearId: params.academicYearId || undefined,
        name: params.search ? { contains: params.search, mode: 'insensitive' } : undefined,
      },
      orderBy: [{ numericOrder: 'asc' }, { name: 'asc' }],
      include: {
        academicYear: { select: { id: true, name: true, isCurrent: true } },
        _count: { select: { sections: true, students: true } },
      },
    });
  }

  async createClass(actor: AuthenticatedUser, dto: CreateClassDto) {
    const duplicate = await this.prisma.classMaster.findUnique({
      where: { academicYearId_name: { academicYearId: dto.academicYearId, name: dto.name } },
    });
    if (duplicate) {
      throw new BadRequestException(`Class "${dto.name}" already exists in this academic year.`);
    }

    const created = await this.prisma.classMaster.create({ data: dto });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'CLASS_CREATED',
      entityType: 'CLASS',
      entityId: created.id,
      details: { name: created.name },
    });
    return created;
  }

  async updateClass(actor: AuthenticatedUser, id: string, dto: UpdateClassDto) {
    const existing = await this.prisma.classMaster.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Class not found.');

    const updated = await this.prisma.classMaster.update({ where: { id }, data: dto });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'CLASS_UPDATED',
      entityType: 'CLASS',
      entityId: id,
    });
    return updated;
  }

  async deleteClass(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.classMaster.findUnique({
      where: { id },
      include: { _count: { select: { sections: true, students: true } } },
    });
    if (!existing) throw new NotFoundException('Class not found.');
    if (existing._count.students > 0 || existing._count.sections > 0) {
      throw new BadRequestException('Cannot delete class with existing sections or students.');
    }

    await this.prisma.classMaster.delete({ where: { id } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'CLASS_DELETED',
      entityType: 'CLASS',
      entityId: id,
    });
    return { ok: true };
  }

  // ==========================================
  // SECTION MASTER & CLASS TEACHER ASSIGNMENT
  // ==========================================

  listSections(params: { academicYearId?: string; classId?: string; search?: string }) {
    return this.prisma.sectionMaster.findMany({
      where: {
        classId: params.classId || undefined,
        classMaster: params.academicYearId ? { academicYearId: params.academicYearId } : undefined,
        name: params.search ? { contains: params.search, mode: 'insensitive' } : undefined,
      },
      orderBy: [
        { classMaster: { numericOrder: 'asc' } },
        { name: 'asc' },
      ],
      include: {
        classMaster: {
          include: {
            academicYear: { select: { id: true, name: true } },
          },
        },
        classTeacher: {
          select: { id: true, teacherCode: true, fullName: true, mobile: true },
        },
        _count: {
          select: { students: true, teacherAllocations: true },
        },
      },
    });
  }

  async createSection(actor: AuthenticatedUser, dto: CreateSectionDto) {
    const duplicate = await this.prisma.sectionMaster.findUnique({
      where: { classId_name: { classId: dto.classId, name: dto.name } },
    });
    if (duplicate) {
      throw new BadRequestException(`Section "${dto.name}" already exists in this class.`);
    }

    const created = await this.prisma.sectionMaster.create({ data: dto });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'SECTION_CREATED',
      entityType: 'SECTION',
      entityId: created.id,
      details: { name: created.name, classId: created.classId },
    });
    return created;
  }

  async updateSection(actor: AuthenticatedUser, id: string, dto: UpdateSectionDto) {
    const existing = await this.prisma.sectionMaster.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Section not found.');

    const updated = await this.prisma.sectionMaster.update({
      where: { id },
      data: dto,
    });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'SECTION_UPDATED',
      entityType: 'SECTION',
      entityId: id,
    });
    return updated;
  }

  async deleteSection(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.sectionMaster.findUnique({
      where: { id },
      include: { _count: { select: { students: true } } },
    });
    if (!existing) throw new NotFoundException('Section not found.');
    if (existing._count.students > 0) {
      throw new BadRequestException('Cannot delete section with enrolled students.');
    }

    await this.prisma.sectionMaster.delete({ where: { id } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'SECTION_DELETED',
      entityType: 'SECTION',
      entityId: id,
    });
    return { ok: true };
  }

  // ==========================================
  // STUDENT & TEACHER ALLOCATIONS
  // ==========================================

  async getAllocationOverview(params: { academicYearId?: string; classId?: string; sectionId?: string }) {
    const sections = await this.prisma.sectionMaster.findMany({
      where: {
        id: params.sectionId || undefined,
        classId: params.classId || undefined,
        classMaster: params.academicYearId ? { academicYearId: params.academicYearId } : undefined,
      },
      orderBy: [{ classMaster: { numericOrder: 'asc' } }, { name: 'asc' }],
      include: {
        classMaster: { include: { academicYear: true } },
        classTeacher: { select: { id: true, teacherCode: true, fullName: true } },
        teacherAllocations: {
          include: {
            teacher: { select: { id: true, teacherCode: true, fullName: true, mobile: true } },
          },
        },
        _count: { select: { students: true } },
      },
    });

    return {
      sections,
      summary: {
        totalSections: sections.length,
        totalStudents: sections.reduce((acc, s) => acc + s._count.students, 0),
        totalCapacity: sections.reduce((acc, s) => acc + (s.capacity ?? 0), 0),
        assignedClassTeachers: sections.filter((s) => Boolean(s.classTeacherId)).length,
      },
    };
  }

  async allocateStudents(actor: AuthenticatedUser, dto: AllocateStudentsDto) {
    const section = await this.prisma.sectionMaster.findUnique({ where: { id: dto.sectionId } });
    if (!section || section.classId !== dto.classId) {
      throw new BadRequestException('Selected section does not belong to selected class.');
    }

    const result = await this.prisma.student.updateMany({
      where: { id: { in: dto.studentIds } },
      data: {
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        sectionId: dto.sectionId,
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'STUDENTS_ALLOCATED',
      details: {
        count: result.count,
        classId: dto.classId,
        sectionId: dto.sectionId,
      },
    });

    return { updatedCount: result.count };
  }

  async allocateTeacher(actor: AuthenticatedUser, dto: AllocateTeacherDto) {
    const allocation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.teacherAllocation.upsert({
        where: {
          teacherId_academicYearId_classId_sectionId: {
            teacherId: dto.teacherId,
            academicYearId: dto.academicYearId,
            classId: dto.classId,
            sectionId: dto.sectionId,
          },
        },
        update: { isClassTeacher: Boolean(dto.isClassTeacher) },
        create: {
          teacherId: dto.teacherId,
          academicYearId: dto.academicYearId,
          classId: dto.classId,
          sectionId: dto.sectionId,
          isClassTeacher: Boolean(dto.isClassTeacher),
        },
      });

      if (dto.isClassTeacher) {
        await tx.sectionMaster.update({
          where: { id: dto.sectionId },
          data: { classTeacherId: dto.teacherId },
        });
      }

      return created;
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'TEACHER_ALLOCATED',
      entityType: 'TEACHER_ALLOCATION',
      entityId: allocation.id,
      details: { teacherId: dto.teacherId, sectionId: dto.sectionId, isClassTeacher: dto.isClassTeacher },
    });

    return allocation;
  }

  async removeTeacherAllocation(actor: AuthenticatedUser, allocationId: string) {
    const existing = await this.prisma.teacherAllocation.findUnique({ where: { id: allocationId } });
    if (!existing) throw new NotFoundException('Teacher allocation not found.');

    await this.prisma.teacherAllocation.delete({ where: { id: allocationId } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'TEACHER_ALLOCATION_REMOVED',
      entityType: 'TEACHER_ALLOCATION',
      entityId: allocationId,
    });
    return { ok: true };
  }

  listTeachersLookup() {
    return this.prisma.teacher.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { fullName: 'asc' },
      select: { id: true, teacherCode: true, fullName: true, mobile: true },
    });
  }

  listStudentsLookup(params: { academicYearId?: string; classId?: string; sectionId?: string }) {
    return this.prisma.student.findMany({
      where: {
        academicYearId: params.academicYearId || undefined,
        classId: params.classId || undefined,
        sectionId: params.sectionId || undefined,
        status: 'ACTIVE',
      },
      orderBy: { rollNumber: 'asc' },
      take: 250,
      select: {
        id: true,
        admissionNumber: true,
        rollNumber: true,
        fullName: true,
        classId: true,
        sectionId: true,
      },
    });
  }

  // ==========================================
  // IMPORT & EXPORT (EXCEL, CSV, PDF)
  // ==========================================

  getSampleTemplate(format: 'xlsx' | 'csv') {
    return this.exportService.buildSampleTemplate(format);
  }

  async importMasters(
    actor: AuthenticatedUser,
    buffer: Buffer,
    originalFilename: string,
  ) {
    const parsedRows = await this.exportService.parseImportBuffer(buffer, originalFilename);

    let createdYears = 0;
    let createdClasses = 0;
    let createdSections = 0;
    let skippedSections = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const row of parsedRows) {
        let year = await tx.academicYear.findUnique({ where: { name: row.academicYear } });
        if (!year) {
          year = await tx.academicYear.create({
            data: {
              name: row.academicYear,
              startDate: new Date(row.startDate),
              endDate: new Date(row.endDate),
              isCurrent: false,
            },
          });
          createdYears++;
        }

        let cls = await tx.classMaster.findUnique({
          where: { academicYearId_name: { academicYearId: year.id, name: row.className } },
        });
        if (!cls) {
          cls = await tx.classMaster.create({
            data: {
              academicYearId: year.id,
              name: row.className,
              numericOrder: row.numericOrder,
            },
          });
          createdClasses++;
        }

        const existingSec = await tx.sectionMaster.findUnique({
          where: { classId_name: { classId: cls.id, name: row.sectionName } },
        });
        if (!existingSec) {
          await tx.sectionMaster.create({
            data: {
              classId: cls.id,
              name: row.sectionName,
              roomNumber: row.roomNumber,
              capacity: row.capacity,
            },
          });
          createdSections++;
        } else {
          skippedSections++;
        }
      }
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'masters',
      action: 'MASTERS_IMPORTED',
      details: {
        filename: originalFilename,
        rowsProcessed: parsedRows.length,
        createdYears,
        createdClasses,
        createdSections,
        skippedSections,
      },
    });

    return {
      rowsProcessed: parsedRows.length,
      createdYears,
      createdClasses,
      createdSections,
      skippedSections,
    };
  }

  async exportMasters(params: {
    format: 'xlsx' | 'csv' | 'pdf';
    academicYearId?: string;
    classId?: string;
  }) {
    const [school, sections] = await Promise.all([
      this.prisma.schoolProfile.findFirst(),
      this.listSections({ academicYearId: params.academicYearId, classId: params.classId }),
    ]);

    const rows: SectionExportRow[] = sections.map((sec) => ({
      academicYear: sec.classMaster.academicYear.name,
      className: sec.classMaster.name,
      numericOrder: sec.classMaster.numericOrder,
      sectionName: sec.name,
      roomNumber: sec.roomNumber ?? '',
      capacity: sec.capacity ?? null,
      studentStrength: sec._count.students,
      classTeacherName: sec.classTeacher?.fullName ?? 'Unassigned',
    }));

    return this.exportService.exportMasters(
      rows,
      params.format,
      school?.schoolName ?? 'School Attendance System',
    );
  }
}
