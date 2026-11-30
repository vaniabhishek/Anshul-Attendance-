import { apiRequest } from './api';
import {
  AttendanceStatus,
  StudentAttendanceHistoryResponse,
  StudentItem,
  StudentListResponse,
  TeacherAttendanceDayResponse,
  TeacherListResponse,
} from '@/types/people';

async function downloadFile(urlPath: string, fallbackName: string) {
  const token = sessionStorage.getItem('att_access_token');
  const res = await fetch(`/api/v1${urlPath}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition');
  const filename = disp?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const studentsApi = {
  list: (params: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    return apiRequest<StudentListResponse>(`/students?${q.toString()}`);
  },
  create: (payload: Record<string, unknown>) =>
    apiRequest<StudentItem>('/students', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiRequest<StudentItem>(`/students/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deactivate: (id: string) =>
    apiRequest<StudentItem>(`/students/${id}`, { method: 'DELETE' }),
  attendanceHistory: (id: string) =>
    apiRequest<StudentAttendanceHistoryResponse>(`/students/${id}/attendance`),
  downloadSample: (format: 'xlsx' | 'csv') =>
    downloadFile(`/students/import/sample?format=${format}`, `student_import_sample.${format}`),
  exportData: (format: 'xlsx' | 'csv' | 'pdf', params: Record<string, string | undefined>) => {
    const q = new URLSearchParams({ format });
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    return downloadFile(`/students/export?${q.toString()}`, `students_directory.${format}`);
  },
  importFile: async (file: File) => {
    const token = sessionStorage.getItem('att_access_token');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/v1/students/import', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message ?? 'Student import failed');
    }
    return res.json() as Promise<{
      rowsProcessed: number;
      createdCount: number;
      updatedCount: number;
      errors: { rowNumber: number; error: string }[];
    }>;
  },
};

export const teachersApi = {
  list: (params: { status?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    return apiRequest<TeacherListResponse>(`/teachers?${q.toString()}`);
  },
  create: (payload: Record<string, unknown>) =>
    apiRequest('/teachers', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiRequest(`/teachers/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  provisionPin: (id: string, payload: { username?: string; pin: string }) =>
    apiRequest<{ ok: boolean; message: string }>(`/teachers/${id}/pin`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAttendance: (date: string) =>
    apiRequest<TeacherAttendanceDayResponse>(`/teachers/attendance?date=${date}`),
  markAttendance: (payload: {
    attendanceDate: string;
    records: {
      teacherId: string;
      status: AttendanceStatus;
      checkInTime?: string;
      remarks?: string;
    }[];
  }) => apiRequest('/teachers/attendance', { method: 'POST', body: JSON.stringify(payload) }),
  exportAttendance: (date: string, format: 'xlsx' | 'csv' | 'pdf') =>
    downloadFile(
      `/teachers/attendance/export?date=${date}&format=${format}`,
      `teacher_attendance_${date}.${format}`,
    ),
};
