import React, { useEffect, useMemo, useState } from 'react';
import { Camera, FilterX } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { FaceEnrollmentModal } from '@/modules/biometrics/FaceEnrollmentPage';
import { studentsApi, teachersApi } from '@/services/peopleApi';
import { StudentItem, TeacherItem } from '@/types/people';

export const FaceEnrollmentDirectoryPage: React.FC = () => {
  const [tab, setTab] = useState<'students' | 'teachers'>('students');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);

  // Student filters
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [studentSectionFilter, setStudentSectionFilter] = useState('');
  const [studentFaceFilter, setStudentFaceFilter] = useState('');

  // Teacher filters
  const [teacherStatusFilter, setTeacherStatusFilter] = useState('');
  const [teacherLoginFilter, setTeacherLoginFilter] = useState('');
  const [teacherFaceFilter, setTeacherFaceFilter] = useState('');

  const [target, setTarget] = useState<{
    type: 'STUDENT' | 'TEACHER';
    id: string;
    name: string;
  } | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        studentsApi.list({ pageSize: '2000' }),
        teachersApi.list({}),
      ]);
      setStudents(sRes.items);
      setTeachers(tRes.items);
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const classOptions = useMemo(
    () =>
      Array.from(
        new Set(students.map((s) => s.classMaster?.name).filter((v): v is string => Boolean(v))),
      ),
    [students],
  );

  const sectionOptions = useMemo(
    () =>
      Array.from(
        new Set(
          students
            .filter((s) => !studentClassFilter || s.classMaster?.name === studentClassFilter)
            .map((s) => s.section?.name)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [students, studentClassFilter],
  );

  const filteredStudents = useMemo(
    () =>
      students.filter((s) => {
        if (studentClassFilter && s.classMaster?.name !== studentClassFilter) return false;
        if (studentSectionFilter && s.section?.name !== studentSectionFilter) return false;
        if (studentFaceFilter && s.faceEnrollmentStatus !== studentFaceFilter) return false;
        return true;
      }),
    [students, studentClassFilter, studentSectionFilter, studentFaceFilter],
  );

  const filteredTeachers = useMemo(
    () =>
      teachers.filter((t) => {
        if (teacherStatusFilter && t.status !== teacherStatusFilter) return false;
        if (teacherLoginFilter === 'WITH_PIN' && !t.user) return false;
        if (teacherLoginFilter === 'NO_PIN' && t.user) return false;
        if (teacherFaceFilter && t.faceEnrollmentStatus !== teacherFaceFilter) return false;
        return true;
      }),
    [teachers, teacherStatusFilter, teacherLoginFilter, teacherFaceFilter],
  );

  const selectClass =
    'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Face Enrollment
          </h1>
          <p className="text-sm text-slate-500">
            Enroll and manage student and teacher face profiles
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={tab === 'students' ? 'primary' : 'outline'}
            onClick={() => setTab('students')}
          >
            Students ({students.length})
          </Button>
          <Button
            variant={tab === 'teachers' ? 'primary' : 'outline'}
            onClick={() => setTab('teachers')}
          >
            Teachers ({teachers.length})
          </Button>
        </div>
      </div>

      {tab === 'students' ? (
        <DataTable
          rows={filteredStudents}
          keyExtractor={(s) => s.id}
          totalLabel="Total Students"
          defaultPageSize={100}
          searchPlaceholder="Search admission #, student name, class..."
          toolbarLeft={
            <>
              <select
                value={studentClassFilter}
                onChange={(e) => {
                  setStudentClassFilter(e.target.value);
                  setStudentSectionFilter('');
                }}
                className={selectClass}
              >
                <option value="">All Classes</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={studentSectionFilter}
                onChange={(e) => setStudentSectionFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Sections</option>
                {sectionOptions.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
              <select
                value={studentFaceFilter}
                onChange={(e) => setStudentFaceFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Biometric Status</option>
                <option value="ENROLLED">ENROLLED</option>
                <option value="NOT_ENROLLED">NOT_ENROLLED</option>
                <option value="PENDING">PENDING</option>
                <option value="NEEDS_REENROLL">NEEDS_REENROLL</option>
              </select>
              {(studentClassFilter || studentSectionFilter || studentFaceFilter) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setStudentClassFilter('');
                    setStudentSectionFilter('');
                    setStudentFaceFilter('');
                  }}
                >
                  <FilterX className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </>
          }
          columns={[
            {
              key: 'adm',
              header: 'Admission #',
              render: (s) => <span className="font-semibold">{s.admissionNumber}</span>,
              sortValue: (s) => s.admissionNumber,
            },
            {
              key: 'name',
              header: 'Student Name',
              render: (s) => s.fullName,
              sortValue: (s) => s.fullName,
            },
            {
              key: 'classSec',
              header: 'Class & Section',
              render: (s) => `${s.classMaster?.name ?? ''} - ${s.section?.name ?? ''}`,
              sortValue: (s) => `${s.classMaster?.name ?? ''} - ${s.section?.name ?? ''}`,
            },
            {
              key: 'face',
              header: 'Biometric Status',
              render: (s) => (
                <Badge tone={s.faceEnrollmentStatus === 'ENROLLED' ? 'green' : 'amber'}>
                  {s.faceEnrollmentStatus}
                </Badge>
              ),
              sortValue: (s) => s.faceEnrollmentStatus,
              footerSummary: (rows) =>
                `Enrolled: ${rows.filter((r) => r.faceEnrollmentStatus === 'ENROLLED').length} / ${rows.length}`,
            },
            {
              key: 'action',
              header: 'Enroll',
              align: 'right',
              render: (s) => (
                <Button
                  size="sm"
                  onClick={() =>
                    setTarget({ type: 'STUDENT', id: s.id, name: s.fullName })
                  }
                >
                  <Camera className="h-3.5 w-3.5" />
                  {s.faceEnrollmentStatus === 'ENROLLED' ? 'Re-Enroll' : 'Enroll Face'}
                </Button>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          rows={filteredTeachers}
          keyExtractor={(t) => t.id}
          totalLabel="Total Teachers"
          defaultPageSize={100}
          searchPlaceholder="Search teacher code, name, mobile..."
          toolbarLeft={
            <>
              <select
                value={teacherStatusFilter}
                onChange={(e) => setTeacherStatusFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
                <option value="ON_LEAVE">ON_LEAVE</option>
              </select>
              <select
                value={teacherLoginFilter}
                onChange={(e) => setTeacherLoginFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Login Accounts</option>
                <option value="WITH_PIN">With PIN</option>
                <option value="NO_PIN">No PIN Set</option>
              </select>
              <select
                value={teacherFaceFilter}
                onChange={(e) => setTeacherFaceFilter(e.target.value)}
                className={selectClass}
              >
                <option value="">All Biometric Status</option>
                <option value="ENROLLED">ENROLLED</option>
                <option value="NOT_ENROLLED">NOT_ENROLLED</option>
                <option value="PENDING">PENDING</option>
                <option value="NEEDS_REENROLL">NEEDS_REENROLL</option>
              </select>
              {(teacherStatusFilter || teacherLoginFilter || teacherFaceFilter) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTeacherStatusFilter('');
                    setTeacherLoginFilter('');
                    setTeacherFaceFilter('');
                  }}
                >
                  <FilterX className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </>
          }
          columns={[
            {
              key: 'code',
              header: 'Teacher Code',
              render: (t) => <span className="font-semibold">{t.teacherCode}</span>,
              sortValue: (t) => t.teacherCode,
            },
            {
              key: 'name',
              header: 'Teacher Name',
              render: (t) => t.fullName,
              sortValue: (t) => t.fullName,
            },
            {
              key: 'status',
              header: 'Status',
              render: (t) => (
                <Badge tone={t.status === 'ACTIVE' ? 'green' : 'slate'}>{t.status}</Badge>
              ),
              sortValue: (t) => t.status,
            },
            {
              key: 'login',
              header: 'Login Account',
              render: (t) =>
                t.user ? (
                  <Badge tone="blue">@{t.user.username}</Badge>
                ) : (
                  <Badge tone="amber">No PIN Set</Badge>
                ),
              sortValue: (t) => (t.user ? t.user.username : 'zzz'),
            },
            {
              key: 'face',
              header: 'Biometric Status',
              render: (t) => (
                <Badge tone={t.faceEnrollmentStatus === 'ENROLLED' ? 'green' : 'amber'}>
                  {t.faceEnrollmentStatus}
                </Badge>
              ),
              sortValue: (t) => t.faceEnrollmentStatus,
              footerSummary: (rows) =>
                `Enrolled: ${rows.filter((r) => r.faceEnrollmentStatus === 'ENROLLED').length} / ${rows.length}`,
            },
            {
              key: 'action',
              header: 'Enroll',
              align: 'right',
              render: (t) => (
                <Button
                  size="sm"
                  onClick={() =>
                    setTarget({ type: 'TEACHER', id: t.id, name: t.fullName })
                  }
                >
                  <Camera className="h-3.5 w-3.5" />
                  {t.faceEnrollmentStatus === 'ENROLLED' ? 'Re-Enroll' : 'Enroll Face'}
                </Button>
              ),
            },
          ]}
        />
      )}

      {!students.length && !teachers.length && (
        <Card className="p-6 text-center text-sm text-slate-500">
          Add students or teachers first to enroll biometric vectors.
        </Card>
      )}

      {target && (
        <FaceEnrollmentModal
          subjectType={target.type}
          subjectId={target.id}
          subjectName={target.name}
          onClose={() => setTarget(null)}
          onSuccess={loadAll}
        />
      )}
    </div>
  );
};
