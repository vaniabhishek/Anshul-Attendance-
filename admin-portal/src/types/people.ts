export type StudentStatus = 'ACTIVE' | 'INACTIVE' | 'TRANSFERRED' | 'GRADUATED';
export type TeacherStatus = 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
export type FaceEnrollmentStatus = 'NOT_ENROLLED' | 'PENDING' | 'ENROLLED' | 'NEEDS_REENROLL';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'MANUAL' | 'PENDING_REVIEW';

export interface StudentItem {
  id: string;
  studentCode: string;
  admissionNumber: string;
  rollNumber: string;
  fullName: string;
  dateOfBirth: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  guardianName: string;
  guardianMobile: string;
  guardianEmail?: string | null;
  secondaryGuardianMobile?: string | null;
  address?: string | null;
  status: StudentStatus;
  faceEnrollmentStatus: FaceEnrollmentStatus;
  academicYear?: { id: string; name: string };
  classMaster?: { id: string; name: string };
  section?: { id: string; name: string };
}

export interface StudentListResponse {
  items: StudentItem[];
  pagination: { page: number; pageSize: number; total: number };
  summary: {
    total: number;
    activeCount: number;
    inactiveCount: number;
    enrolledCount: number;
    pendingFaceCount: number;
  };
}

export interface StudentAttendanceHistoryResponse {
  records: {
    id: string;
    attendanceDate: string;
    status: AttendanceStatus;
    verificationMethod: string;
    isLate: boolean;
    lateMinutes: number;
    remarks?: string | null;
  }[];
  summary: {
    total: number;
    present: number;
    late: number;
    absent: number;
    leave: number;
    percentage: number;
  };
}

export interface TeacherItem {
  id: string;
  teacherCode: string;
  fullName: string;
  mobile: string;
  email?: string | null;
  status: TeacherStatus;
  faceEnrollmentStatus: FaceEnrollmentStatus;
  user?: { id: string; username: string; isActive: boolean; pinUpdatedAt: string } | null;
  classTeacherSections?: { id: string; name: string; classMaster: { id: string; name: string } }[];
  allocations?: {
    id: string;
    academicYear: { id: string; name: string };
    classMaster: { id: string; name: string };
    section: { id: string; name: string };
    isClassTeacher: boolean;
  }[];
}

export interface TeacherListResponse {
  items: TeacherItem[];
  summary: {
    total: number;
    activeCount: number;
    withLoginCount: number;
    faceEnrolledCount: number;
  };
}

export interface TeacherAttendanceDayResponse {
  date: string;
  lateRule: { startTime: string; graceMinutes: number };
  rows: {
    teacher: TeacherItem;
    attendance: {
      id: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      isLate: boolean;
      lateMinutes: number;
      remarks?: string | null;
    } | null;
  }[];
  summary: {
    total: number;
    present: number;
    late: number;
    absent: number;
    leave: number;
    unmarked: number;
  };
}
