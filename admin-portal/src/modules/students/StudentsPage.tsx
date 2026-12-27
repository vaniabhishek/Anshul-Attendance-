import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Plus,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { FaceEnrollmentModal } from '@/modules/biometrics/FaceEnrollmentPage';
import { mastersApi } from '@/services/mastersApi';
import { studentsApi } from '@/services/peopleApi';
import { AcademicYear, ClassMaster, SectionMaster } from '@/types/masters';
import {
  FaceEnrollmentStatus,
  StudentAttendanceHistoryResponse,
  StudentItem,
  StudentListResponse,
  StudentStatus,
} from '@/types/people';

export const StudentsPage: React.FC = () => {
  const [data, setData] = useState<StudentListResponse | null>(null);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassMaster[]>([]);
  const [sections, setSections] = useState<SectionMaster[]>([]);

  // Filters
  const [academicYearId, setAcademicYearId] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [faceFilter, setFaceFilter] = useState('');
  const [enrollStudent, setEnrollStudent] = useState<StudentItem | null>(null);
  const [showImportBar, setShowImportBar] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudentItem | null>(null);
  const [form, setForm] = useState({
    admissionNumber: '',
    rollNumber: '',
    fullName: '',
    dateOfBirth: '2016-01-01',
    academicYearId: '',
    classId: '',
    sectionId: '',
    guardianName: '',
    guardianMobile: '',
    guardianEmail: '',
    secondaryGuardianMobile: '',
    address: '',
    status: 'ACTIVE' as StudentStatus,
  });

  // View Profile & Attendance History Modal
  const [viewingStudent, setViewingStudent] = useState<StudentItem | null>(null);
  const [history, setHistory] = useState<StudentAttendanceHistoryResponse | null>(null);

  const loadMasters = useCallback(async () => {
    const [y, c, s] = await Promise.all([
      mastersApi.listAcademicYears(),
      mastersApi.listClasses(academicYearId || undefined),
      mastersApi.listSections(academicYearId || undefined, classId || undefined),
    ]);
    setYears(y);
    setClasses(c);
    setSections(s);
  }, [academicYearId, classId]);

  const loadStudents = useCallback(async () => {
    try {
      const res = await studentsApi.list({
        academicYearId: academicYearId || undefined,
        classId: classId || undefined,
        sectionId: sectionId || undefined,
        status: statusFilter || undefined,
        faceEnrollmentStatus: faceFilter || undefined,
        pageSize: '2000',
      });
      setData(res);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load students',
      });
    }
  }, [academicYearId, classId, sectionId, statusFilter, faceFilter]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const incrementCode = (codes: string[], defaultPrefix = '', defaultPad = 1): string => {
    let bestNum = 0;
    let bestPrefix = defaultPrefix;
    let bestPad = defaultPad;
    for (const raw of codes) {
      const code = (raw ?? '').trim();
      const match = code.match(/^(.*?)(\d+)$/);
      if (!match) continue;
      const num = parseInt(match[2], 10);
      if (num >= bestNum) {
        bestNum = num;
        bestPrefix = match[1];
        bestPad = match[2].length;
      }
    }
    return `${bestPrefix}${String(bestNum + 1).padStart(bestPad, '0')}`;
  };

  const getNextRollForSection = (clsId: string, secId: string): string => {
    const all = data?.items ?? [];
    const scoped = all.filter(
      (s) => (!clsId || s.classId === clsId) && (!secId || s.sectionId === secId),
    );
    return incrementCode(scoped.map((s) => s.rollNumber), '', 1);
  };

  const openCreateModal = () => {
    setEditing(null);
    const curYear = years.find((y) => y.isCurrent)?.id ?? years[0]?.id ?? '';
    const nextClassId = classId || classes[0]?.id || '';
    const nextSectionId = sectionId || sections[0]?.id || '';
    const all = data?.items ?? [];
    const nextAdmission = incrementCode(all.map((s) => s.admissionNumber), 'ADM-', 3);
    const nextRoll = getNextRollForSection(nextClassId, nextSectionId);

    setForm({
      admissionNumber: nextAdmission,
      rollNumber: nextRoll,
      fullName: '',
      dateOfBirth: '2016-01-01',
      academicYearId: academicYearId || curYear,
      classId: nextClassId,
      sectionId: nextSectionId,
      guardianName: '',
      guardianMobile: '',
      guardianEmail: '',
      secondaryGuardianMobile: '',
      address: '',
      status: 'ACTIVE',
    });
    setFormOpen(true);
  };

  const openEditModal = (st: StudentItem) => {
    setEditing(st);
    setForm({
      admissionNumber: st.admissionNumber,
      rollNumber: st.rollNumber,
      fullName: st.fullName,
      dateOfBirth: st.dateOfBirth.slice(0, 10),
      academicYearId: st.academicYearId,
      classId: st.classId,
      sectionId: st.sectionId,
      guardianName: st.guardianName,
      guardianMobile: st.guardianMobile,
      guardianEmail: st.guardianEmail ?? '',
      secondaryGuardianMobile: st.secondaryGuardianMobile ?? '',
      address: st.address ?? '',
      status: st.status,
    });
    setFormOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        guardianEmail: form.guardianEmail.trim() || undefined,
        secondaryGuardianMobile: form.secondaryGuardianMobile.trim() || undefined,
        address: form.address.trim() || undefined,
      };
      if (editing) {
        await studentsApi.update(editing.id, payload);
        setFeedback({ type: 'ok', text: `Updated ${form.fullName}.` });
      } else {
        await studentsApi.create(payload);
        setFeedback({ type: 'ok', text: `Added student ${form.fullName}.` });
      }
      setFormOpen(false);
      await loadStudents();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleDeactivate = async (st: StudentItem) => {
    await studentsApi.deactivate(st.id);
    setFeedback({ type: 'ok', text: `${st.fullName} marked INACTIVE.` });
    await loadStudents();
  };

  const handleViewStudent = async (st: StudentItem) => {
    setViewingStudent(st);
    const hist = await studentsApi.attendanceHistory(st.id).catch(() => null);
    setHistory(hist);
  };

  const handleImport = async () => {
    if (!importFile) return;
    setImporting(true);
    try {
      const res = await studentsApi.importFile(importFile);
      setFeedback({
        type: res.errors.length > 0 ? 'err' : 'ok',
        text: `Processed ${res.rowsProcessed} rows (${res.createdCount} created, ${res.updatedCount} updated, ${res.errors.length} errors).`,
      });
      setImportFile(null);
      await loadStudents();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Import failed' });
    } finally {
      setImporting(false);
    }
  };

  const faceBadgeTone = (status: FaceEnrollmentStatus) => {
    if (status === 'ENROLLED') return 'green';
    if (status === 'NEEDS_REENROLL') return 'amber';
    if (status === 'PENDING') return 'blue';
    return 'slate';
  };

  const rows = data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Student Management</h2>
          <p className="text-sm text-slate-500">
            Student directory, guardian contacts, Excel import/export & face enrollment status
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => studentsApi.downloadSample('xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Sample XLSX
          </Button>
          <Button variant="outline" size="sm" onClick={() => studentsApi.downloadSample('csv')}>
            <Download className="h-3.5 w-3.5" />
            Sample CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              studentsApi.exportData('xlsx', {
                academicYearId,
                classId,
                sectionId,
                status: statusFilter,
                faceEnrollmentStatus: faceFilter,
              })
            }
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              studentsApi.exportData('csv', {
                academicYearId,
                classId,
                sectionId,
                status: statusFilter,
                faceEnrollmentStatus: faceFilter,
              })
            }
          >
            <FileText className="h-3.5 w-3.5 text-blue-600" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              studentsApi.exportData('pdf', {
                academicYearId,
                classId,
                sectionId,
                status: statusFilter,
                faceEnrollmentStatus: faceFilter,
              })
            }
          >
            <FileText className="h-3.5 w-3.5 text-red-600" />
            PDF
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Add Student
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border p-3 text-sm ${
            feedback.type === 'err'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Compact Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="px-4 py-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase text-slate-500">Total Students</span>
          <span className="text-lg font-bold text-slate-900">{data?.summary.total ?? 0}</span>
        </Card>
        <Card className="px-4 py-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase text-slate-500">Active</span>
          <span className="text-lg font-bold text-emerald-700">{data?.summary.activeCount ?? 0}</span>
        </Card>
        <Card className="px-4 py-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase text-slate-500">Face Enrolled</span>
          <span className="text-lg font-bold text-indigo-700">{data?.summary.enrolledCount ?? 0}</span>
        </Card>
        <Card className="px-4 py-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase text-slate-500">Pending Face</span>
          <span className="text-lg font-bold text-amber-700">
            {data?.summary.pendingFaceCount ?? 0}
          </span>
        </Card>
      </div>

      {showImportBar && (
        <Card className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              className="text-xs text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1 file:text-xs"
            />
            <Button size="sm" disabled={!importFile || importing} onClick={handleImport}>
              <Upload className="h-3.5 w-3.5" />
              {importing ? 'Importing...' : 'Upload & Import'}
            </Button>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowImportBar(false)}>
            Close
          </Button>
        </Card>
      )}

      {/* Data Table with Filters in Toolbar & Mandatory Bottom Totals */}
      <DataTable
        rows={rows}
        keyExtractor={(s) => s.id}
        totalLabel="Total Displayed"
        searchPlaceholder="Search admission #, name, roll..."
        toolbarLeft={
          <>
            <select
              value={academicYearId}
              onChange={(e) => {
                setAcademicYearId(e.target.value);
                setClassId('');
                setSectionId('');
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
            >
              <option value="">All Years</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId('');
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
            >
              <option value="">All Sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.classMaster?.name} - {s.name}
                </option>
              ))}
            </select>
            <select
              value={faceFilter}
              onChange={(e) => setFaceFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
            >
              <option value="">All Face Status</option>
              <option value="ENROLLED">Enrolled</option>
              <option value="NOT_ENROLLED">Not Enrolled</option>
              <option value="PENDING">Pending</option>
              <option value="NEEDS_REENROLL">Needs Re-Enroll</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
            >
              <option value="">All Status</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
            <Button size="sm" variant="outline" onClick={() => setShowImportBar((v) => !v)}>
              <Upload className="h-3.5 w-3.5" />
              Import
            </Button>
          </>
        }
        columns={[
          {
            key: 'adm',
            header: 'Adm / Roll',
            render: (s) => (
              <div>
                <div className="font-semibold text-slate-900">{s.admissionNumber}</div>
                <div className="text-xs text-slate-500">Roll #{s.rollNumber}</div>
              </div>
            ),
          },
          {
            key: 'name',
            header: 'Student Name',
            render: (s) => (
              <div>
                <div className="font-medium text-slate-900">{s.fullName}</div>
                <div className="text-xs text-slate-500">{s.studentCode}</div>
              </div>
            ),
          },
          {
            key: 'classSec',
            header: 'Class & Section',
            render: (s) => (
              <span>
                {s.classMaster?.name} - {s.section?.name}
                <div className="text-[11px] text-slate-400">{s.academicYear?.name}</div>
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (s) => (
              <Badge tone={s.status === 'ACTIVE' ? 'green' : 'red'}>{s.status}</Badge>
            ),
            footerSummary: (list) =>
              `Active: ${list.filter((r) => r.status === 'ACTIVE').length} | Inactive: ${
                list.filter((r) => r.status !== 'ACTIVE').length
              }`,
          },
          {
            key: 'face',
            header: 'Face Biometric',
            render: (s) => (
              <Badge tone={faceBadgeTone(s.faceEnrollmentStatus)}>{s.faceEnrollmentStatus}</Badge>
            ),
            footerSummary: (list) =>
              `Enrolled: ${list.filter((r) => r.faceEnrollmentStatus === 'ENROLLED').length}`,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (s) => (
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" onClick={() => handleViewStudent(s)}>
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => openEditModal(s)}>
                  <Edit2 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  title="Enroll Face"
                  onClick={() => setEnrollStudent(s)}
                >
                  <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                </Button>
                {s.status === 'ACTIVE' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => handleDeactivate(s)}
                  >
                    <UserX className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {/* Add / Edit Student Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editing ? 'Edit Student' : 'Add New Student'}
              </h3>
              <button onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Admission Number</label>
                <Input
                  value={form.admissionNumber}
                  onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })}
                  disabled={Boolean(editing)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Roll Number</label>
                <Input
                  value={form.rollNumber}
                  onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Student Name</label>
                <Input
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Date of Birth</label>
                <Input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Academic Year</label>
                <select
                  value={form.academicYearId}
                  onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Year</option>
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Class</label>
                <select
                  value={form.classId}
                  onChange={(e) => setForm({ ...form, classId: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Section</label>
                <select
                  value={form.sectionId}
                  onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Section</option>
                  {sections
                    .filter((s) => !form.classId || s.classId === form.classId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Guardian Name</label>
                <Input
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Guardian Mobile</label>
                <Input
                  value={form.guardianMobile}
                  onChange={(e) => setForm({ ...form, guardianMobile: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Guardian Email (Optional)
                </label>
                <Input
                  type="email"
                  value={form.guardianEmail}
                  onChange={(e) => setForm({ ...form, guardianEmail: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Secondary Mobile (Optional)
                </label>
                <Input
                  value={form.secondaryGuardianMobile}
                  onChange={(e) => setForm({ ...form, secondaryGuardianMobile: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">{editing ? 'Save Changes' : 'Create Student'}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* View Profile & Attendance History Modal */}
      {viewingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{viewingStudent.fullName}</h3>
                <p className="text-xs text-slate-500">
                  {viewingStudent.admissionNumber} • {viewingStudent.classMaster?.name} -{' '}
                  {viewingStudent.section?.name}
                </p>
              </div>
              <button
                onClick={() => setViewingStudent(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
              <div>
                <span className="text-slate-500">Guardian:</span> {viewingStudent.guardianName}
              </div>
              <div>
                <span className="text-slate-500">Mobile:</span> {viewingStudent.guardianMobile}
              </div>
              <div>
                <span className="text-slate-500">Email:</span> {viewingStudent.guardianEmail || '-'}
              </div>
              <div>
                <span className="text-slate-500">Face Status:</span>{' '}
                {viewingStudent.faceEnrollmentStatus}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-800">Attendance Summary</h4>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded bg-emerald-50 p-2 text-emerald-800">
                  Present: {history?.summary.present ?? 0}
                </div>
                <div className="rounded bg-amber-50 p-2 text-amber-800">
                  Late: {history?.summary.late ?? 0}
                </div>
                <div className="rounded bg-red-50 p-2 text-red-800">
                  Absent: {history?.summary.absent ?? 0}
                </div>
                <div className="rounded bg-blue-50 p-2 text-blue-800">
                  Rate: {history?.summary.percentage ?? 0}%
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {enrollStudent && (
        <FaceEnrollmentModal
          subjectType="STUDENT"
          subjectId={enrollStudent.id}
          subjectName={enrollStudent.fullName}
          onClose={() => setEnrollStudent(null)}
          onSuccess={() => loadStudents()}
        />
      )}
    </div>
  );
};
