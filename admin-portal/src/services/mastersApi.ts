import { apiRequest } from './api';
import {
  AcademicYear,
  AllocationOverviewResponse,
  ClassMaster,
  ImportMastersResult,
  SectionMaster,
  StudentLookup,
  TeacherLookup,
} from '@/types/masters';

async function downloadAuthenticatedFile(urlPath: string, fallbackName: string) {
  const token = sessionStorage.getItem('att_access_token');
  const res = await fetch(`/api/v1${urlPath}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition');
  const match = disposition?.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? fallbackName;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const mastersApi = {
  listAcademicYears: () => apiRequest<AcademicYear[]>('/masters/academic-years'),
  createAcademicYear: (payload: {
    name: string;
    startDate: string;
    endDate: string;
    isCurrent?: boolean;
  }) => apiRequest<AcademicYear>('/masters/academic-years', { method: 'POST', body: JSON.stringify(payload) }),
  setCurrentAcademicYear: (id: string) =>
    apiRequest<AcademicYear>(`/masters/academic-years/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCurrent: true }),
    }),
  deleteAcademicYear: (id: string) =>
    apiRequest<{ ok: boolean }>(`/masters/academic-years/${id}`, { method: 'DELETE' }),

  listClasses: (academicYearId?: string, search?: string) => {
    const q = new URLSearchParams();
    if (academicYearId) q.set('academicYearId', academicYearId);
    if (search) q.set('search', search);
    return apiRequest<ClassMaster[]>(`/masters/classes?${q.toString()}`);
  },
  createClass: (payload: { academicYearId: string; name: string; numericOrder: number }) =>
    apiRequest<ClassMaster>('/masters/classes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteClass: (id: string) => apiRequest<{ ok: boolean }>(`/masters/classes/${id}`, { method: 'DELETE' }),

  listSections: (academicYearId?: string, classId?: string, search?: string) => {
    const q = new URLSearchParams();
    if (academicYearId) q.set('academicYearId', academicYearId);
    if (classId) q.set('classId', classId);
    if (search) q.set('search', search);
    return apiRequest<SectionMaster[]>(`/masters/sections?${q.toString()}`);
  },
  createSection: (payload: {
    classId: string;
    name: string;
    roomNumber?: string;
    capacity?: number;
    classTeacherId?: string;
  }) => apiRequest<SectionMaster>('/masters/sections', { method: 'POST', body: JSON.stringify(payload) }),
  updateSection: (id: string, payload: { classTeacherId?: string | null; roomNumber?: string; capacity?: number }) =>
    apiRequest<SectionMaster>(`/masters/sections/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSection: (id: string) =>
    apiRequest<{ ok: boolean }>(`/masters/sections/${id}`, { method: 'DELETE' }),

  getAllocationOverview: (academicYearId?: string, classId?: string) => {
    const q = new URLSearchParams();
    if (academicYearId) q.set('academicYearId', academicYearId);
    if (classId) q.set('classId', classId);
    return apiRequest<AllocationOverviewResponse>(`/masters/allocations/overview?${q.toString()}`);
  },
  allocateTeacher: (payload: {
    teacherId: string;
    academicYearId: string;
    classId: string;
    sectionId: string;
    isClassTeacher?: boolean;
  }) => apiRequest('/masters/allocations/teachers', { method: 'POST', body: JSON.stringify(payload) }),
  allocateStudents: (payload: {
    studentIds: string[];
    academicYearId: string;
    classId: string;
    sectionId: string;
  }) => apiRequest<{ updatedCount: number }>('/masters/allocations/students', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  listTeachersLookup: () => apiRequest<TeacherLookup[]>('/masters/lookups/teachers'),
  listStudentsLookup: (academicYearId?: string, classId?: string) => {
    const q = new URLSearchParams();
    if (academicYearId) q.set('academicYearId', academicYearId);
    if (classId) q.set('classId', classId);
    return apiRequest<StudentLookup[]>(`/masters/lookups/students?${q.toString()}`);
  },

  downloadSample: (format: 'xlsx' | 'csv') =>
    downloadAuthenticatedFile(
      `/masters/import/sample?format=${format}`,
      `class_section_sample_import.${format}`,
    ),

  exportData: (format: 'xlsx' | 'csv' | 'pdf', academicYearId?: string, classId?: string) => {
    const q = new URLSearchParams({ format });
    if (academicYearId) q.set('academicYearId', academicYearId);
    if (classId) q.set('classId', classId);
    return downloadAuthenticatedFile(`/masters/export?${q.toString()}`, `class_section_report.${format}`);
  },

  importFile: async (file: File): Promise<ImportMastersResult> => {
    const token = sessionStorage.getItem('att_access_token');
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/v1/masters/import', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error(payload.message ?? 'Import failed');
    }
    return res.json();
  },
};
