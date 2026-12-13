import { PrismaClient } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import * as path from 'path';

const prisma = new PrismaClient();

const CLASS_MAP: Record<string, string> = {
  PLAYGROUP: 'Playgroup',
  NURSERY: 'Nursery',
  LKG: 'LKG',
  UKG: 'UKG',
  '1ST': 'Class 1',
  '2ND': 'Class 2',
  '3RD': 'Class 3',
  '4TH': 'Class 4',
  '5TH': 'Class 5',
  '6TH': 'Class 6',
  '7TH': 'Class 7',
  '8TH': 'Class 8',
  '9TH': 'Class 9',
  '10TH': 'Class 10',
  '11TH': 'Class 11',
  '12TH': 'Class 12',
};

async function main() {
  const academicYear = await prisma.academicYear.findFirst({
    where: { isCurrent: true },
  });
  if (!academicYear) {
    throw new Error('No current academic year found. Run npm run prisma:seed first.');
  }

  // Ensure Playgroup exists with Sections A & B if needed
  const playgroup = await prisma.classMaster.upsert({
    where: {
      academicYearId_name: {
        academicYearId: academicYear.id,
        name: 'Playgroup',
      },
    },
    update: {},
    create: {
      academicYearId: academicYear.id,
      name: 'Playgroup',
      numericOrder: 0,
    },
  });
  for (const secName of ['A', 'B']) {
    await prisma.sectionMaster.upsert({
      where: { classId_name: { classId: playgroup.id, name: secName } },
      update: {},
      create: { classId: playgroup.id, name: secName, capacity: 40 },
    });
  }

  const classes = await prisma.classMaster.findMany({
    where: { academicYearId: academicYear.id },
    include: { sections: true },
  });
  const classLookup = new Map<string, { classId: string; sectionAId: string }>();
  for (const c of classes) {
    const secA = c.sections.find((s) => s.name === 'A') ?? c.sections[0];
    if (secA) {
      classLookup.set(c.name, { classId: c.id, sectionAId: secA.id });
    }
  }

  const excelPath = path.resolve(__dirname, '../../Anshul Student Data.xltx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(excelPath);
  const ws = wb.worksheets[0];

  const seenAdm = new Set<string>();
  const adjustedRows: Array<{ row: number; originalAdm: string; assignedAdm: string; name: string }> = [];
  let imported = 0;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r).values as Array<unknown>;
    const sno = row[1];
    const rawAdm = row[2];
    const rawRoll = row[3];
    const rawName = row[4];
    const rawClass = row[5];

    const fullName = String(rawName ?? '').trim();
    const classRaw = String(rawClass ?? '').trim().toUpperCase();
    if (!fullName && !classRaw) continue;

    const targetClassName = CLASS_MAP[classRaw];
    if (!targetClassName) {
      throw new Error(`Unmapped class "${rawClass}" at Excel row ${r}`);
    }
    const target = classLookup.get(targetClassName);
    if (!target) {
      throw new Error(`Class "${targetClassName}" not found in DB`);
    }

    const originalAdm = String(rawAdm ?? '').trim();
    let admissionNumber = originalAdm || `ADM-ROW-${r}`;
    if (seenAdm.has(admissionNumber)) {
      admissionNumber = `${admissionNumber}-DUP${r}`;
    }
    if (admissionNumber !== originalAdm) {
      adjustedRows.push({
        row: r,
        originalAdm: originalAdm || '(blank)',
        assignedAdm: admissionNumber,
        name: fullName,
      });
    }
    seenAdm.add(admissionNumber);

    const rollNumber = String(rawRoll ?? sno ?? r).trim();
    const studentCode = `STU-${admissionNumber}`;

    await prisma.student.upsert({
      where: { admissionNumber },
      update: {
        rollNumber,
        fullName,
        academicYearId: academicYear.id,
        classId: target.classId,
        sectionId: target.sectionAId,
      },
      create: {
        studentCode,
        admissionNumber,
        rollNumber,
        fullName,
        dateOfBirth: new Date('2015-01-01'),
        academicYearId: academicYear.id,
        classId: target.classId,
        sectionId: target.sectionAId,
        guardianName: 'Parent / Guardian',
        guardianMobile: '9999999999',
        status: 'ACTIVE',
      },
    });
    imported++;
  }

  const totalInDb = await prisma.student.count();
  console.log(JSON.stringify({ imported, totalInDb, adjustedCount: adjustedRows.length, adjustedRows }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
