export interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  _count?: { classes: number; students: number };
}

export interface ClassMaster {
  id: string;
  academicYearId: string;
  name: string;
  numericOrder: number;
  academicYear?: { id: string; name: string; isCurrent: boolean };
  _count?: { sections: number; students: number };
}

export interface TeacherLookup {
  id: string;
  teacherCode: string;
  fullName: string;
  mobile: string;
}

export interface StudentLookup {
  id: string;
  admissionNumber: string;
  rollNumber: string;
  fullName: string;
  classId: string;
  sectionId: string;
}

export interface SectionMaster {
  id: string;
  classId: string;
  name: string;
  roomNumber?: string | null;
  capacity?: number | null;
  classTeacherId?: string | null;
  classMaster?: {
    id: string;
    name: string;
    numericOrder: number;
    academicYear: { id: string; name: string };
  };
  classTeacher?: TeacherLookup | null;
  _count?: { students: number; teacherAllocations: number };
}

export interface AllocationOverviewResponse {
  sections: (SectionMaster & {
    teacherAllocations: {
      id: string;
      isClassTeacher: boolean;
      teacher: TeacherLookup;
    }[];
  })[];
  summary: {
    totalSections: number;
    totalStudents: number;
    totalCapacity: number;
    assignedClassTeachers: number;
  };
}

export interface ImportMastersResult {
  rowsProcessed: number;
  createdYears: number;
  createdClasses: number;
  createdSections: number;
  skippedSections: number;
}
