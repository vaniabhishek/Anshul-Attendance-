import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { FaceEnrollmentModal } from '@/modules/biometrics/FaceEnrollmentPage';
import { studentsApi, teachersApi } from '@/services/peopleApi';
import { StudentItem, TeacherItem } from '@/types/people';

export const FaceEnrollmentDirectoryPage: React.FC = () => {
  const [tab, setTab] = useState<'students' | 'teachers'>('students');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [target, setTarget] = useState<{
    type: 'STUDENT' | 'TEACHER';
    id: string;
    name: string;
  } | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        studentsApi.list({ limit: '100' }),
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            External Camera Face Enrollment
          </h1>
          <p className="text-sm text-slate-500">
            6-pose guided capture • 192-D AES-256-GCM encrypted vectors only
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
          rows={students}
          keyExtractor={(s) => s.id}
          totalLabel="Total Students"
          columns={[
            {
              key: 'adm',
              header: 'Admission #',
              render: (s) => <span className="font-semibold">{s.admissionNumber}</span>,
            },
            {
              key: 'name',
              header: 'Student Name',
              render: (s) => s.fullName,
            },
            {
              key: 'classSec',
              header: 'Class & Section',
              render: (s) => `${s.classMaster?.name ?? ''} - ${s.section?.name ?? ''}`,
            },
            {
              key: 'face',
              header: 'Biometric Status',
              render: (s) => (
                <Badge tone={s.faceEnrollmentStatus === 'ENROLLED' ? 'green' : 'amber'}>
                  {s.faceEnrollmentStatus}
                </Badge>
              ),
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
          rows={teachers}
          keyExtractor={(t) => t.id}
          totalLabel="Total Teachers"
          columns={[
            {
              key: 'code',
              header: 'Teacher Code',
              render: (t) => <span className="font-semibold">{t.teacherCode}</span>,
            },
            {
              key: 'name',
              header: 'Teacher Name',
              render: (t) => t.fullName,
            },
            {
              key: 'face',
              header: 'Biometric Status',
              render: (t) => (
                <Badge tone={t.faceEnrollmentStatus === 'ENROLLED' ? 'green' : 'amber'}>
                  {t.faceEnrollmentStatus}
                </Badge>
              ),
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
