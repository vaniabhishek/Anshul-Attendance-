import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SYSTEM_PERMISSIONS = [
  // Auth & RBAC
  { key: 'auth:sessions:manage', module: 'auth', action: 'manage', description: 'View and revoke active device sessions' },
  { key: 'rbac:roles:read', module: 'rbac', action: 'read', description: 'View roles and permission matrix' },
  { key: 'rbac:roles:write', module: 'rbac', action: 'write', description: 'Create/edit roles and assign permissions' },

  // Masters & People
  { key: 'masters:read', module: 'masters', action: 'read', description: 'View academic years, classes, sections' },
  { key: 'masters:write', module: 'masters', action: 'write', description: 'Manage academic years, classes, sections & imports' },
  { key: 'students:read', module: 'students', action: 'read', description: 'View student directory and profiles' },
  { key: 'students:write', module: 'students', action: 'write', description: 'Create, edit, import/export, deactivate students' },
  { key: 'teachers:read', module: 'teachers', action: 'read', description: 'View teacher directory and mappings' },
  { key: 'teachers:write', module: 'teachers', action: 'write', description: 'Manage teachers, allocations, and mobile PINs' },

  // Biometrics
  { key: 'biometrics:enroll', module: 'biometrics', action: 'enroll', description: 'Enroll and re-enroll student/teacher facial vectors' },
  { key: 'biometrics:delete', module: 'biometrics', action: 'delete', description: 'Revoke and permanently delete biometric profiles' },
  { key: 'biometrics:sync', module: 'biometrics', action: 'sync', description: 'Download encrypted biometric bundles for offline app' },

  // Attendance & Reports
  { key: 'attendance:mark', module: 'attendance', action: 'mark', description: 'Conduct face recognition or manual attendance' },
  { key: 'attendance:review', module: 'attendance', action: 'review', description: 'Review, override, and submit attendance sessions' },
  { key: 'attendance:teacher', module: 'attendance', action: 'teacher', description: 'Mark and review teacher attendance' },
  { key: 'reports:read', module: 'reports', action: 'read', description: 'View and export attendance reports and analytics' },

  // Notifications & Settings
  { key: 'notifications:manage', module: 'notifications', action: 'manage', description: 'Manage email/SMS templates, rules, and retries' },
  { key: 'settings:manage', module: 'settings', action: 'manage', description: 'Configure school settings, idle timeout, and late rules' },
  { key: 'audit:read', module: 'audit', action: 'read', description: 'View system and biometric audit logs' },
];

async function main() {
  console.log('Seeding RBAC permissions...');
  for (const perm of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, action: perm.action, description: perm.description },
      create: perm,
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

  const teacherPermissionKeys = new Set([
    'masters:read',
    'students:read',
    'students:write',
    'biometrics:enroll',
    'biometrics:sync',
    'attendance:mark',
    'attendance:review',
    'attendance:teacher',
  ]);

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
    update: {},
    create: {
      schoolCode: 'SCH-001',
      schoolName: 'Anshul Model Public School',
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
