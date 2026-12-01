import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';
import { mastersApi } from '@/services/mastersApi';
import { AcademicYear, ClassMaster, SectionMaster } from '@/types/masters';

interface SessionRow {
  id: string;
  sessionDate: string;
  mode: string;
  status: string;
  totalEnrolled: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  leaveCount: number;
  pendingCount: number;
  classMaster: { name: string };
  section: { name: string };
  takenBy: { fullName: string };
}

interface RosterItem {
  student: {
    id: string;
    rollNumber: string;
    admissionNumber: string;
    fullName: string;
  };
  record: {
    id: string;
    status: string;
    verificationMethod: string;
    confidenceScore: number | null;
    remarks: string | null;
  } | null;
}

export const AttendancePage: React.FC = () => {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<{
    session: SessionRow;
    roster: RosterItem[];
  } | null>(null);

  const [years, setYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassMaster[]>([]);
  const [sections, setSections] = useState<SectionMaster[]>([]);
  const [yearId, setYearId] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    const res = await apiRequest<{ items: SessionRow[] }>('/attendance/sessions');
    setSessions(res.items);
  }, []);

  useEffect(() => {
    loadSessions().catch(() => {});
    mastersApi.listAcademicYears().then((y) => {
      setYears(y);
      const curr = y.find((item) => item.isCurrent) ?? y[0];
      if (curr) setYearId(curr.id);
    }).catch(() => {});
  }, [loadSessions]);

  useEffect(() => {
    if (!yearId) return;
    mastersApi.listClasses(yearId).then((c) => {
      setClasses(c);
      if (c[0]) setClassId(c[0].id);
    }).catch(() => {});
  }, [yearId]);

  useEffect(() => {
    if (!classId) return;
    mastersApi.listSections(classId).then((s) => {
      setSections(s);
      if (s[0]) setSectionId(s[0].id);
    }).catch(() => {});
  }, [classId]);

  const handleOpenOrCreateSession = async () => {
    if (!yearId || !classId || !sectionId) return;
    const detail = await apiRequest<{ session: SessionRow; roster: RosterItem[] }>(
      '/attendance/sessions',
      {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: yearId,
          classId,
          sectionId,
          sessionDate: date,
          mode: 'HYBRID',
        }),
      },
    );
    setSelectedDetail(detail);
    await loadSessions();
  };

  const handleOpenDetail = async (id: string) => {
    const detail = await apiRequest<{ session: SessionRow; roster: RosterItem[] }>(
      `/attendance/sessions/${id}`,
    );
    setSelectedDetail(detail);
  };

  const handleMarkStudent = async (
    studentId: string,
    status: 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE',
  ) => {
    if (!selectedDetail) return;
    await apiRequest(`/attendance/sessions/${selectedDetail.session.id}/manual`, {
      method: 'POST',
      body: JSON.stringify({ studentId, status, verificationMethod: 'ADMIN_WEB' }),
    });
    await handleOpenDetail(selectedDetail.session.id);
    await loadSessions();
  };

  const handleSubmitSession = async () => {
    if (!selectedDetail) return;
    const updated = await apiRequest<{ session: SessionRow; roster: RosterItem[] }>(
      `/attendance/sessions/${selectedDetail.session.id}/submit`,
      { method: 'POST' },
    );
    setSelectedDetail(updated);
    setFeedback('Attendance session submitted and unmarked students finalized as Absent.');
    await loadSessions();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Attendance Review & Manual Entry
        </h1>
        <p className="text-sm text-slate-500">
          Review face-matched sessions, override statuses with audit logs, or mark manually.
        </p>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Year</label>
            <select
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
              className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Class</label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Section</label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="mt-1 rounded-lg border px-3 py-1.5 text-sm"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <Button onClick={handleOpenOrCreateSession} disabled={!sectionId}>
            <Plus className="h-4 w-4" />
            Open / Start Session
          </Button>
        </div>
      </Card>

      <DataTable
        rows={sessions}
        keyExtractor={(s) => s.id}
        totalLabel="Total Sessions"
        columns={[
          {
            key: 'date',
            header: 'Date',
            render: (s) => s.sessionDate.slice(0, 10),
          },
          {
            key: 'classSec',
            header: 'Class - Section',
            render: (s) => `${s.classMaster.name} - ${s.section.name}`,
          },
          {
            key: 'enrolled',
            header: 'Enrolled',
            render: (s) => s.totalEnrolled,
            footerSummary: (rows) => rows.reduce((a, r) => a + r.totalEnrolled, 0),
          },
          {
            key: 'present',
            header: 'Present',
            render: (s) => <span className="text-emerald-700 font-medium">{s.presentCount}</span>,
            footerSummary: (rows) => rows.reduce((a, r) => a + r.presentCount, 0),
          },
          {
            key: 'late',
            header: 'Late',
            render: (s) => <span className="text-amber-700 font-medium">{s.lateCount}</span>,
            footerSummary: (rows) => rows.reduce((a, r) => a + r.lateCount, 0),
          },
          {
            key: 'absent',
            header: 'Absent',
            render: (s) => <span className="text-red-700 font-medium">{s.absentCount}</span>,
            footerSummary: (rows) => rows.reduce((a, r) => a + r.absentCount, 0),
          },
          {
            key: 'status',
            header: 'Status',
            render: (s) => (
              <Badge tone={s.status === 'SUBMITTED' ? 'green' : 'amber'}>
                {s.status}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Review',
            align: 'right',
            render: (s) => (
              <Button size="sm" variant="outline" onClick={() => handleOpenDetail(s.id)}>
                <ClipboardCheck className="h-3.5 w-3.5" />
                Review
              </Button>
            ),
          },
        ]}
      />

      {selectedDetail && (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Roster: {selectedDetail.session.classMaster.name} -{' '}
                {selectedDetail.session.section.name} (
                {selectedDetail.session.sessionDate.slice(0, 10)})
              </h2>
              <p className="text-xs text-slate-500">
                Status: {selectedDetail.session.status}
              </p>
            </div>
            <Button onClick={handleSubmitSession}>
              <CheckCircle2 className="h-4 w-4" />
              Finalize & Submit Session
            </Button>
          </div>

          <DataTable
            rows={selectedDetail.roster}
            keyExtractor={(r) => r.student.id}
            totalLabel="Total Roster"
            columns={[
              {
                key: 'roll',
                header: 'Roll #',
                render: (r) => r.student.rollNumber,
              },
              {
                key: 'name',
                header: 'Student',
                render: (r) => r.student.fullName,
              },
              {
                key: 'method',
                header: 'Method / Confidence',
                render: (r) =>
                  r.record ? (
                    <span className="text-xs text-slate-600">
                      {r.record.verificationMethod}
                      {r.record.confidenceScore != null
                        ? ` (${(r.record.confidenceScore * 100).toFixed(1)}%)`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Unmarked</span>
                  ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <Badge
                    tone={
                      r.record?.status === 'PRESENT'
                        ? 'green'
                        : r.record?.status === 'ABSENT'
                          ? 'red'
                          : r.record?.status === 'LATE'
                            ? 'amber'
                            : 'slate'
                    }
                  >
                    {r.record?.status ?? 'PENDING'}
                  </Badge>
                ),
                footerSummary: (rows) =>
                  `Present: ${rows.filter((x) => x.record?.status === 'PRESENT').length} | Absent: ${rows.filter((x) => x.record?.status === 'ABSENT').length}`,
              },
              {
                key: 'mark',
                header: 'Mark / Override',
                align: 'right',
                render: (r) => (
                  <div className="flex justify-end gap-1">
                    {(['PRESENT', 'LATE', 'ABSENT', 'LEAVE'] as const).map((st) => (
                      <Button
                        key={st}
                        size="sm"
                        variant={r.record?.status === st ? 'primary' : 'outline'}
                        onClick={() => handleMarkStudent(r.student.id, st)}
                      >
                        {st[0]}
                      </Button>
                    ))}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
};
