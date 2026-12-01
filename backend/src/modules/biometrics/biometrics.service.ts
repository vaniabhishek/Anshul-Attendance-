import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { BiometricCryptoService } from './biometric-crypto.service';
import { EnrollBiometricDto } from './dto/enroll-biometric.dto';

export type SubjectType = 'STUDENT' | 'TEACHER';

@Injectable()
export class BiometricsService {
  private readonly logger = new Logger(BiometricsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly crypto: BiometricCryptoService,
  ) {}

  async enrollStudent(
    studentId: string,
    dto: EnrollBiometricDto,
    actorId: string,
  ) {
    return this.enroll('STUDENT', studentId, dto, actorId);
  }

  async enrollTeacher(
    teacherId: string,
    dto: EnrollBiometricDto,
    actorId: string,
  ) {
    return this.enroll('TEACHER', teacherId, dto, actorId);
  }

  private async enroll(
    subjectType: SubjectType,
    subjectId: string,
    dto: EnrollBiometricDto,
    actorId: string,
  ) {
    if (!dto.consentGiven) {
      throw new BadRequestException(
        'Informed consent must be given before enrolling biometrics',
      );
    }

    await this.assertSubjectExists(subjectType, subjectId);
    await this.assertNoDuplicate(subjectType, subjectId, dto.embeddingVector);

    const encryptedVector = this.crypto.encryptVector(dto.embeddingVector);

    const profile = await this.prisma.biometricProfile.upsert({
      where: {
        subjectType_subjectId: { subjectType, subjectId },
      },
      create: {
        subjectType,
        subjectId,
        encryptedVector,
        enrolledAt: new Date(),
        enrolledBy: actorId,
        captureDevice: dto.captureDevice,
        livenessVerified: dto.livenessVerified,
        posesCaptured: dto.posesCaptured ?? [],
        isActive: true,
      },
      update: {
        encryptedVector,
        enrolledAt: new Date(),
        enrolledBy: actorId,
        captureDevice: dto.captureDevice,
        livenessVerified: dto.livenessVerified,
        posesCaptured: dto.posesCaptured ?? [],
        isActive: true,
        deletedAt: null,
        deletedBy: null,
      },
    });

    await this.prisma.biometricConsent.upsert({
      where: { biometricProfileId: profile.id },
      create: {
        biometricProfileId: profile.id,
        consentGiven: true,
        consentDate: new Date(),
        consentedBy: actorId,
      },
      update: {
        consentGiven: true,
        consentDate: new Date(),
        consentedBy: actorId,
        revokedAt: null,
      },
    });

    if (subjectType === 'STUDENT') {
      await this.prisma.student.update({
        where: { id: subjectId },
        data: { faceEnrollmentStatus: 'ENROLLED' },
      });
    } else {
      await this.prisma.teacher.update({
        where: { id: subjectId },
        data: { faceEnrollmentStatus: 'ENROLLED' },
      });
    }

    await this.audit.log({
      userId: actorId,
      module: 'biometrics',
      action: 'BIOMETRIC_ENROLL',
      entityType: subjectType,
      entityId: subjectId,
      details: {
        captureDevice: dto.captureDevice,
        livenessVerified: dto.livenessVerified,
        posesCaptured: dto.posesCaptured ?? [],
      },
    });

    return {
      id: profile.id,
      subjectType: profile.subjectType,
      subjectId: profile.subjectId,
      enrolledAt: profile.enrolledAt,
      livenessVerified: profile.livenessVerified,
      posesCaptured: profile.posesCaptured,
      isActive: profile.isActive,
    };
  }

  async getStudentStatus(studentId: string) {
    return this.getStatus('STUDENT', studentId);
  }

  async getTeacherStatus(teacherId: string) {
    return this.getStatus('TEACHER', teacherId);
  }

  private async getStatus(subjectType: SubjectType, subjectId: string) {
    const profile = await this.prisma.biometricProfile.findUnique({
      where: { subjectType_subjectId: { subjectType, subjectId } },
      include: { consent: true },
    });

    if (!profile || !profile.isActive) {
      return { enrolled: false, subjectType, subjectId };
    }

    return {
      enrolled: true,
      isActive: profile.isActive,
      enrolledAt: profile.enrolledAt,
      livenessVerified: profile.livenessVerified,
      posesCaptured: profile.posesCaptured,
      captureDevice: profile.captureDevice,
      consentGiven: profile.consent?.consentGiven ?? false,
      consentDate: profile.consent?.consentDate,
    };
  }

  async findMatchingStudent(
    queryVector: number[],
    threshold?: number,
    classId?: string,
    sectionId?: string,
  ): Promise<{ subjectId: string; similarity: number } | null> {
    let allowedIds: Set<string> | undefined;
    if (classId || sectionId) {
      const students = await this.prisma.student.findMany({
        where: {
          status: 'ACTIVE',
          ...(classId ? { classId } : {}),
          ...(sectionId ? { sectionId } : {}),
        },
        select: { id: true },
      });
      allowedIds = new Set(students.map((s) => s.id));
    }
    return this.findMatch('STUDENT', queryVector, threshold, allowedIds);
  }

  async findMatchingTeacher(
    queryVector: number[],
    threshold?: number,
  ): Promise<{ subjectId: string; similarity: number } | null> {
    return this.findMatch('TEACHER', queryVector, threshold);
  }

  private async getConfiguredMatchThreshold(): Promise<number> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'biometric.match_threshold' },
    });
    if (setting && typeof setting.valueJson === 'number') {
      return setting.valueJson;
    }
    return 0.68;
  }

  private async findMatch(
    subjectType: SubjectType,
    queryVector: number[],
    threshold?: number,
    allowedIds?: Set<string>,
  ): Promise<{ subjectId: string; similarity: number } | null> {
    const effectiveThreshold =
      threshold ?? (await this.getConfiguredMatchThreshold());

    const profiles = await this.prisma.biometricProfile.findMany({
      where: {
        subjectType,
        isActive: true,
        ...(allowedIds ? { subjectId: { in: Array.from(allowedIds) } } : {}),
      },
      select: { subjectId: true, encryptedVector: true },
    });

    const normalizedQuery = this.crypto.l2Normalize(queryVector);
    let bestMatch: { subjectId: string; similarity: number } | null = null;

    for (const profile of profiles) {
      if (!profile.encryptedVector) continue;
      try {
        const storedVector = this.crypto.decryptVector(profile.encryptedVector);
        const similarity = this.crypto.cosineSimilarity(
          normalizedQuery,
          storedVector,
        );
        if (
          similarity >= effectiveThreshold &&
          (!bestMatch || similarity > bestMatch.similarity)
        ) {
          bestMatch = { subjectId: profile.subjectId, similarity };
        }
      } catch (err) {
        this.logger.error(
          `Failed to decrypt vector for ${subjectType}:${profile.subjectId}`,
          err,
        );
      }
    }

    return bestMatch;
  }

  /**
   * Returns decrypted vectors over TLS for offline mobile classroom recognition.
   * Only accessible with biometrics:sync permission.
   */
  async getSyncBundle(params: {
    subjectType?: SubjectType;
    classId?: string;
    sectionId?: string;
  }) {
    const typeFilter = params.subjectType;
    let studentIds: string[] | undefined;

    if (params.classId || params.sectionId) {
      const students = await this.prisma.student.findMany({
        where: {
          status: 'ACTIVE',
          ...(params.classId ? { classId: params.classId } : {}),
          ...(params.sectionId ? { sectionId: params.sectionId } : {}),
        },
        select: { id: true },
      });
      studentIds = students.map((s) => s.id);
    }

    const profiles = await this.prisma.biometricProfile.findMany({
      where: {
        isActive: true,
        ...(typeFilter ? { subjectType: typeFilter } : {}),
        ...(studentIds ? { subjectType: 'STUDENT', subjectId: { in: studentIds } } : {}),
      },
    });

    const items = profiles
      .filter((p) => Boolean(p.encryptedVector))
      .map((p) => ({
        subjectType: p.subjectType,
        subjectId: p.subjectId,
        vector: this.crypto.decryptVector(p.encryptedVector),
        updatedAt: p.updatedAt,
      }));

    return {
      count: items.length,
      dimensions: 192,
      syncedAt: new Date().toISOString(),
      items,
    };
  }

  async deleteStudentBiometrics(studentId: string, actorId: string) {
    return this.deleteBiometrics('STUDENT', studentId, actorId);
  }

  async deleteTeacherBiometrics(teacherId: string, actorId: string) {
    return this.deleteBiometrics('TEACHER', teacherId, actorId);
  }

  private async deleteBiometrics(
    subjectType: SubjectType,
    subjectId: string,
    actorId: string,
  ) {
    const profile = await this.prisma.biometricProfile.findUnique({
      where: { subjectType_subjectId: { subjectType, subjectId } },
    });

    if (!profile || !profile.isActive) {
      throw new NotFoundException(
        `No active biometric profile found for ${subjectType}:${subjectId}`,
      );
    }

    await this.prisma.biometricProfile.update({
      where: { id: profile.id },
      data: {
        isActive: false,
        encryptedVector: '',
        deletedAt: new Date(),
        deletedBy: actorId,
      },
    });

    if (subjectType === 'STUDENT') {
      await this.prisma.student.update({
        where: { id: subjectId },
        data: { faceEnrollmentStatus: 'NOT_ENROLLED' },
      });
    } else {
      await this.prisma.teacher.update({
        where: { id: subjectId },
        data: { faceEnrollmentStatus: 'NOT_ENROLLED' },
      });
    }

    await this.audit.log({
      userId: actorId,
      module: 'biometrics',
      action: 'BIOMETRIC_DELETE',
      entityType: subjectType,
      entityId: subjectId,
      details: { reason: 'User-initiated deletion' },
    });

    return { success: true, deletedAt: new Date().toISOString() };
  }

  private async assertSubjectExists(
    subjectType: SubjectType,
    subjectId: string,
  ) {
    if (subjectType === 'STUDENT') {
      const student = await this.prisma.student.findUnique({
        where: { id: subjectId },
      });
      if (!student) throw new NotFoundException(`Student ${subjectId} not found`);
    } else {
      const teacher = await this.prisma.teacher.findUnique({
        where: { id: subjectId },
      });
      if (!teacher) throw new NotFoundException(`Teacher ${subjectId} not found`);
    }
  }

  private async assertNoDuplicate(
    subjectType: SubjectType,
    currentSubjectId: string,
    queryVector: number[],
  ) {
    const thresholdSetting = await this.prisma.systemSetting.findUnique({
      where: { key: 'biometric.duplicate_check_threshold' },
    });
    const threshold =
      thresholdSetting && typeof thresholdSetting.valueJson === 'number'
        ? thresholdSetting.valueJson
        : 0.75;

    const profiles = await this.prisma.biometricProfile.findMany({
      where: {
        subjectType,
        isActive: true,
        NOT: { subjectId: currentSubjectId },
      },
      select: { subjectId: true, encryptedVector: true },
    });

    const normalizedQuery = this.crypto.l2Normalize(queryVector);

    for (const profile of profiles) {
      if (!profile.encryptedVector) continue;
      try {
        const storedVector = this.crypto.decryptVector(profile.encryptedVector);
        const similarity = this.crypto.cosineSimilarity(
          normalizedQuery,
          storedVector,
        );
        if (similarity >= threshold) {
          throw new ConflictException(
            `This face is already enrolled for ${subjectType}:${profile.subjectId} (similarity: ${similarity.toFixed(3)})`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        this.logger.error(
          `Duplicate check error for ${subjectType}:${profile.subjectId}`,
          err,
        );
      }
    }
  }
}
