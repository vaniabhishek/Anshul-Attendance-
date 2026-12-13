import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, Search } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';
import { mastersApi } from '@/services/mastersApi';
import { AcademicYear, ClassMaster, SectionMaster } from '@/types/masters';
import { formatDateDDMMYY } from '@/utils/dateTimeFormat';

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
  const [rosterSearch, setRosterSearch] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());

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

  const handleBulkMarkStudents = async (
    studentIds: string[],
    status: 'PRESENT' | 'ABSENT' | 'LEAVE',
  ) => {
    if (!selectedDetail || studentIds.length === 0) return;
    const updated = await apiRequest<{ session: SessionRow; roster: RosterItem[] }>(
      `/attendance/sessions/${selectedDetail.session.id}/manual-bulk`,
      {
        method: 'POST',
        body: JSON.stringify({ studentIds, status, verificationMethod: 'ADMIN_WEB' }),
      },
    );
    setSelectedDetail(updated);
    setFeedback(`Marked ${studentIds.length} student(s) as ${status}.`);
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
            render: (s) => formatDateDDMMYY(s.sessionDate),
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

      {selectedDetail && (() => {
        const q = rosterSearch.trim().toLowerCase();
        const filteredRoster = selectedDetail.roster.filter((r) => {
          if (!q) return true;
          return (
            r.student.fullName.toLowerCase().includes(q) ||
            r.student.rollNumber.toLowerCase().includes(q) ||
            r.student.admissionNumber.toLowerCase().includes(q)
          );
        });
        const allFilteredSelected =
          filteredRoster.length > 0 &&
          filteredRoster.every((r) => selectedStudentIds.has(r.student.id));
        const presentTotal = selectedDetail.roster.filter((r) => r.record?.status === 'PRESENT').length;
        const absentTotal = selectedDetail.roster.filter((r) => r.record?.status === 'ABSENT').length;
        const targetIds =
          selectedStudentIds.size > 0
            ? Array.from(selectedStudentIds)
            : filteredRoster.map((r) => r.student.id);

        return (
          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Roster: {selectedDetail.session.classMaster.name} -{' '}
                  {selectedDetail.session.section.name} (
                  {formatDateDDMMYY(selectedDetail.session.sessionDate)})
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                    Total: {selectedDetail.roster.length}
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                    Present: {presentTotal}
                  </span>
                  <span className="rounded-full bg-orange-100 px-2.5 py-0.5 font-semibold text-orange-700">
                    Absent: {absentTotal}
                  </span>
                </div>
              </div>
              <Button onClick={handleSubmitSession}>
                <CheckCircle2 className="h-4 w-4" />
                Finalize & Submit Session
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={(e) => {
                      const next = new Set(selectedStudentIds);
                      if (e.target.checked) {
                        filteredRoster.forEach((r) => next.add(r.student.id));
                      } else {
                        filteredRoster.forEach((r) => next.delete(r.student.id));
                      }
                      setSelectedStudentIds(next);
                    }}
                  />
                  {selectedStudentIds.size > 0
                    ? `${selectedStudentIds.size} Selected`
                    : `Select All (${filteredRoster.length})`}
                </label>
                <div className="relative w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Search student, roll #, adm #..."
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    className="pl-8"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                  onClick={() => handleBulkMarkStudents(targetIds, 'PRESENT')}
                >
                  Mark Present All
                </Button>
                <Button
                  size="sm"
                  className="bg-orange-500 text-white hover:bg-orange-600"
                  onClick={() => handleBulkMarkStudents(targetIds, 'ABSENT')}
                >
                  Mark Absent All
                </Button>
              </div>
            </div>

            <DataTable
              rows={filteredRoster}
              keyExtractor={(r) => r.student.id}
              totalLabel="Total Roster"
              columns={[
                {
                  key: 'select',
                  header: 'Select',
                  render: (r) => (
                    <input
                      type="checkbox"
                      checked={selectedStudentIds.has(r.student.id)}
                      onChange={(e) => {
                        const next = new Set(selectedStudentIds);
                        if (e.target.checked) next.add(r.student.id);
                        else next.delete(r.student.id);
                        setSelectedStudentIds(next);
                      }}
                    />
                  ),
                },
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
                  render: (r) => {
                    const st = r.record?.status ?? 'PENDING';
                    const cls =
                      st === 'PRESENT'
                        ? 'bg-emerald-100 text-emerald-700'
                        : st === 'ABSENT'
                          ? 'bg-orange-100 text-orange-700'
                          : st === 'LEAVE'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-600';
                    return (
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
                        {st}
                      </span>
                    );
                  },
                  footerSummary: (rows) =>
                    `Present: ${rows.filter((x) => x.record?.status === 'PRESENT').length} | Absent: ${rows.filter((x) => x.record?.status === 'ABSENT').length}`,
                },
                {
                  key: 'mark',
                  header: 'Mark / Override',
                  align: 'right',
                  render: (r) => (
                    <div className="flex justify-end gap-1">
                      {(
                        [
                          ['PRESENT', 'P', 'bg-emerald-600 text-white border-emerald-600', 'text-emerald-700 border-emerald-300'],
                          ['ABSENT', 'A', 'bg-orange-500 text-white border-orange-500', 'text-orange-700 border-orange-300'],
                        ] as const
                      ).map(([st, label, activeCls, idleCls]) => {
                        const isActive = r.record?.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleMarkStudent(r.student.id, st)}
                            className={`rounded border px-2.5 py-1 text-xs font-semibold transition ${isActive ? activeCls : idleCls}`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        );
      })()}
    </div>
  );
};
