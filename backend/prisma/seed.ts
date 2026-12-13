import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { MATRIX_PERMISSION_CATALOG } from '../src/modules/rbac/rbac.catalog';

const prisma = new PrismaClient();

async function main() {
  const [adminUser, permCount, leavePolicy, schoolProfile] = await Promise.all([
    prisma.user.findUnique({ where: { username: 'admin' }, select: { id: true } }),
    prisma.permission.count(),
    prisma.systemSetting.findUnique({ where: { key: 'attendance.teacher_leave_policy' } }),
    prisma.schoolProfile.findUnique({ where: { schoolCode: 'SCH-001' }, select: { schoolName: true } }),
  ]);

  if (
    adminUser &&
    permCount === MATRIX_PERMISSION_CATALOG.length &&
    leavePolicy &&
    schoolProfile?.schoolName === 'Anshul Vidhya Mandir - AVM Bhabra' &&
    process.env.FORCE_SEED !== 'true'
  ) {
    console.log('Database already seeded. Skipping redundant seed.');
    return;
  }

  console.log('Seeding RBAC matrix permissions...');
  const catalogKeys = MATRIX_PERMISSION_CATALOG.map((p) => p.key);
  await prisma.permission.deleteMany({
    where: { key: { notIn: catalogKeys } },
  });

  for (const perm of MATRIX_PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: {
        module: perm.module,
        mainModule: perm.mainModule,
        innerModule: perm.innerModule,
        action: perm.action,
        description: perm.description,
      },
      create: {
        key: perm.key,
        module: perm.module,
        mainModule: perm.mainModule,
        innerModule: perm.innerModule,
        action: perm.action,
        description: perm.description,
      },
    });
  }

  const allPermissions = await prisma.permission.findMany();

  // 1. School Admin Role (Full permissions)
  const adminRole = await prisma.role.upsert({
    where: { code: 'SCHOOL_ADMIN' },
    update: { name: 'School Administrator' },
    create: {
      code: 'SCHOOL_ADMIN',
      name: 'School Administrator',
      description: 'Full administrative access; configurable via RBAC matrix.',
      isSystem: true,
    },
  });

  for (const perm of allPermissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: adminRole.id, permissionId: perm.id },
    });
  }

  // 2. Teacher Role (Default permissions — customizable later in Admin Portal)
  const teacherRole = await prisma.role.upsert({
    where: { code: 'TEACHER' },
    update: { name: 'Teacher' },
    create: {
      code: 'TEACHER',
      name: 'Teacher',
      description: 'Classroom attendance, student registration, and offline sync.',
      isSystem: true,
    },
  });

  const teacherPermissionKeys = new Set(
    MATRIX_PERMISSION_CATALOG.filter((p) => p.teacherDefault).map((p) => p.key),
  );

  for (const perm of allPermissions.filter((p) => teacherPermissionKeys.has(p.key))) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: teacherRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: teacherRole.id, permissionId: perm.id },
    });
  }

  // 3. Default School Administrator User (PIN: 0000)
  const defaultAdminPinHash = await bcrypt.hash('0000', 10);
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: {
      pinHash: defaultAdminPinHash,
      failedPinAttempts: 0,
      lockedUntil: null,
      isActive: true,
    },
    create: {
      username: 'admin',
      fullName: 'School Administrator',
      email: 'admin@school.local',
      mobile: '9999999999',
      roleId: adminRole.id,
      pinHash: defaultAdminPinHash,
      mustResetPin: false,
      isActive: true,
    },
  });

  // 4. Default School Profile
  await prisma.schoolProfile.upsert({
    where: { schoolCode: 'SCH-001' },
    update: {
      schoolName: 'Anshul Vidhya Mandir - AVM Bhabra',
    },
    create: {
      schoolCode: 'SCH-001',
      schoolName: 'Anshul Vidhya Mandir - AVM Bhabra',
      email: 'info@school.local',
      timezone: 'Asia/Kolkata',
    },
  });

  // 5. Default System Settings (1-minute inactivity timeout + Late-coming rules)
  const defaultSettings = [
    {
      key: 'auth.idle_timeout_seconds',
      category: 'AUTH',
      valueJson: { enabled: false, seconds: 60 },
      isSecret: false,
      description: 'Session auto-expiration timeout in seconds when user is inactive (disabled by default; enable in Admin Settings).',
    },
    {
      key: 'auth.max_failed_pin_attempts',
      category: 'AUTH',
      valueJson: { enabled: false, maxAttempts: 5, lockoutMinutes: 15 },
      isSecret: false,
      description: 'Maximum invalid PIN attempts before temporary lockout (disabled for testing).',
    },
    {
      key: 'attendance.late_rule.student',
      category: 'LATE_RULE',
      valueJson: { startTime: '08:30', graceMinutes: 10 },
      isSecret: false,
      description: 'Student late-coming cutoff: arrivals after startTime + graceMinutes are marked Late.',
    },
    {
      key: 'attendance.late_rule.teacher',
      category: 'LATE_RULE',
      valueJson: {
        reportingTime: '10:15',
        graceCutoffTime: '10:40',
        closingTime: '16:00',
        halfDayDepartureThreshold: '13:00',
        latePenaltyThreshold: 4,
        latePenaltyDeductionDays: 0.5,
        weeklyHoliday: 'SUNDAY',
        timezone: 'Asia/Kolkata',
      },
      isSecret: false,
      description: 'Configurable teacher attendance rules (IST Asia/Kolkata): reporting, grace cutoff, closing, half-day departure, and late penalty.',
    },
    {
      key: 'biometric.recognition_thresholds',
      category: 'BIOMETRIC',
      valueJson: { highConfidence: 0.68, lowConfidenceMin: 0.55, duplicateAlert: 0.75 },
      isSecret: false,
      description: 'Cosine similarity thresholds for MobileFaceNet matching.',
    },
    {
      key: 'attendance.teacher_leave_policy',
      category: 'LATE_RULE',
      valueJson: {
        monthlyPaidLeaves: 1,
        carryForward: false,
        sandwichRule: false,
      },
      isSecret: false,
      description: 'Configurable monthly paid leave allowance for teachers (requires Admin approval).',
    },
  ];

  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  // 6. Sample Academic Year (2026-2027), Classes (Nursery to Class 12), and Sections (A & B)
  const academicYear = await prisma.academicYear.upsert({
    where: { name: '2026-2027' },
    update: { isCurrent: true },
    create: {
      name: '2026-2027',
      startDate: new Date('2026-04-01'),
      endDate: new Date('2027-03-31'),
      isCurrent: true,
    },
  });

  const classNames = [
    'Nursery',
    'LKG',
    'UKG',
    'Class 1',
    'Class 2',
    'Class 3',
    'Class 4',
    'Class 5',
    'Class 6',
    'Class 7',
    'Class 8',
    'Class 9',
    'Class 10',
    'Class 11',
    'Class 12',
  ];

  for (let i = 0; i < classNames.length; i++) {
    const cls = await prisma.classMaster.upsert({
      where: {
        academicYearId_name: {
          academicYearId: academicYear.id,
          name: classNames[i],
        },
      },
      update: { numericOrder: i + 1 },
      create: {
        academicYearId: academicYear.id,
        name: classNames[i],
        numericOrder: i + 1,
      },
    });

    for (const secName of ['A', 'B']) {
      await prisma.sectionMaster.upsert({
        where: {
          classId_name: {
            classId: cls.id,
            name: secName,
          },
        },
        update: {},
        create: {
          classId: cls.id,
          name: secName,
          capacity: 40,
        },
      });
    }
  }

  // 7. School Teachers (TCH-000 to TCH-031)
  const teacherEntries: Array<{ code: string; fullName: string; mobile: string; email: string }> = [
    {
      code: 'TCH-000',
      fullName: 'Abhishek Vani',
      mobile: '9826000000',
      email: 'abhishek.vani@avm.local',
    },
  ];
  const teacherNames = [
    'Sahil Vani',
    'Rajendra Singh Solanki',
    'Dhanesh Kumar Dixit',
    'Bhendu Nirajana',
    'Divya Vani',
    'Madhuri Vani',
    'Amarjeet',
    'Jamila Batliwla',
    'Sapna Khatri',
    'Brijkishor Agrawal',
    'Ruchita Singh',
    'Shabnam Khan',
    'Aarti Tripathi',
    'Shehnaz Khan',
    'Rajni Manoj',
    'Jay Paltasingh',
    'Ankita Parmar',
    'Manoj Prajapati',
    'Ashish Kumar',
    'Ankita Nagar',
    'Nihal Verma',
    'Tanisha Bhendu',
    'Bharat Muniya',
    'Kratika Sen',
    'Pooja Chouhan',
    'Sanno Kumari',
    'Tara Arora',
    'Firdosh Sheikh',
    'Sachin Pandey',
    'Jitendra Chouhan',
    'Dipesh Jadaun',
  ];

  for (let i = 0; i < teacherNames.length; i++) {
    const code = `TCH-${String(i + 1).padStart(3, '0')}`;
    const fullName = teacherNames[i];
    const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    teacherEntries.push({
      code,
      fullName,
      mobile: `9826000${String(i + 1).padStart(3, '0')}`,
      email: `${slug}@avm.local`,
    });
  }

  for (const t of teacherEntries) {
    await prisma.teacher.upsert({
      where: { teacherCode: t.code },
      update: { fullName: t.fullName },
      create: {
        teacherCode: t.code,
        fullName: t.fullName,
        mobile: t.mobile,
        email: t.email,
        status: 'ACTIVE',
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
