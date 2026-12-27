import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { FaceEnrollmentModal } from '@/modules/biometrics/FaceEnrollmentPage';
import { teachersApi } from '@/services/peopleApi';
import { AttendanceStatus, TeacherAttendanceDayResponse, TeacherItem } from '@/types/people';

export const TeachersPage: React.FC = () => {
  const [tab, setTab] = useState<'directory' | 'attendance'>('directory');
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    activeCount: 0,
    withLoginCount: 0,
    faceEnrolledCount: 0,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loginFilter, setLoginFilter] = useState('');
  const [faceFilter, setFaceFilter] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Teacher Modal
  const [addOpen, setAddOpen] = useState(false);

  const getNextTeacherCode = useCallback((list: TeacherItem[]): string => {
    let bestNum = 0;
    let bestPrefix = 'TCH-';
    let bestPad = 3;

    for (const t of list) {
      const code = (t.teacherCode ?? '').trim();
      const match = code.match(/^(.*?)(\d+)$/);
      if (!match) continue;
      const num = parseInt(match[2], 10);
      if (num >= bestNum) {
        bestNum = num;
        bestPrefix = match[1];
        bestPad = match[2].length;
      }
    }

    const nextNum = bestNum + 1;
    return `${bestPrefix}${String(nextNum).padStart(bestPad, '0')}`;
  }, []);

  const [form, setForm] = useState({
    teacherCode: '',
    fullName: '',
    mobile: '',
    email: '',
    createLoginAccount: true,
    loginUsername: '',
    loginPin: '',
  });

  // PIN Provision / Reset Modal
  const [pinTeacher, setPinTeacher] = useState<TeacherItem | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [enrollTeacher, setEnrollTeacher] = useState<TeacherItem | null>(null);

  // Teacher Attendance Tab State
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attData, setAttData] = useState<TeacherAttendanceDayResponse | null>(null);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [draftCheckIns, setDraftCheckIns] = useState<Record<string, string>>({});

  const loadDirectory = useCallback(async () => {
    try {
      const res = await teachersApi.list({ search: search || undefined });
      setTeachers(res.items);
      setSummary(res.summary);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load teachers',
      });
    }
  }, [search]);

  const loadAttendance = useCallback(async () => {
    try {
      const res = await teachersApi.getAttendance(attDate);
      setAttData(res);
      const stMap: Record<string, AttendanceStatus> = {};
      const ciMap: Record<string, string> = {};
      res.rows.forEach((row) => {
        stMap[row.teacher.id] = row.attendance?.status ?? 'PRESENT';
        ciMap[row.teacher.id] = row.attendance?.checkInTime
          ? new Date(row.attendance.checkInTime).toISOString().slice(11, 16)
          : '08:15';
      });
      setDraftStatuses(stMap);
      setDraftCheckIns(ciMap);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load teacher attendance',
      });
    }
  }, [attDate]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (tab === 'attendance') {
      loadAttendance();
    }
  }, [tab, loadAttendance]);

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await teachersApi.create({
        teacherCode: form.teacherCode.trim(),
        fullName: form.fullName.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim() || undefined,
        createLoginAccount: form.createLoginAccount,
        loginUsername: form.loginUsername.trim() || undefined,
        loginPin: form.createLoginAccount ? form.loginPin : undefined,
      });
      setAddOpen(false);
      setForm({
        teacherCode: '',
        fullName: '',
        mobile: '',
        email: '',
        createLoginAccount: true,
        loginUsername: '',
        loginPin: '',
      });
      setFeedback({ type: 'ok', text: 'Teacher created successfully.' });
      await loadDirectory();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Create failed' });
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTeacher) return;
    try {
      const res = await teachersApi.provisionPin(pinTeacher.id, { pin: pinValue });
      setFeedback({ type: 'ok', text: res.message });
      setPinTeacher(null);
      setPinValue('');
      await loadDirectory();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'PIN update failed' });
    }
  };

  const handleSaveTeacherAttendance = async () => {
    if (!attData) return;
    try {
      await teachersApi.markAttendance({
        attendanceDate: attDate,
        records: attData.rows.map((r) => ({
          teacherId: r.teacher.id,
          status: draftStatuses[r.teacher.id] ?? 'PRESENT',
          checkInTime: draftCheckIns[r.teacher.id]
            ? `${attDate}T${draftCheckIns[r.teacher.id]}:00`
            : undefined,
        })),
      });
      setFeedback({ type: 'ok', text: `Teacher attendance saved for ${attDate}.` });
      await loadAttendance();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Teacher Management & Attendance</h2>
          <p className="text-sm text-slate-500">
            Manage teachers, class mappings, mobile PIN accounts (4–6 digits), and daily teacher attendance
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            variant={tab === 'directory' ? 'primary' : 'outline'}
            onClick={() => setTab('directory')}
          >
            <Users className="h-4 w-4" />
            Teacher Directory
          </Button>
          <Button
            size="sm"
            variant={tab === 'attendance' ? 'primary' : 'outline'}
            onClick={() => setTab('attendance')}
          >
            <CalendarCheck className="h-4 w-4" />
            Teacher Attendance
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

      {tab === 'directory' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">Total Teachers</span>
              <span className="text-lg font-bold text-slate-900">{summary.total}</span>
            </Card>
            <Card className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">Active</span>
              <span className="text-lg font-bold text-emerald-700">{summary.activeCount}</span>
            </Card>
            <Card className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">Mobile PIN Set</span>
              <span className="text-lg font-bold text-blue-700">{summary.withLoginCount}</span>
            </Card>
            <Card className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">Face Enrolled</span>
              <span className="text-lg font-bold text-indigo-700">{summary.faceEnrolledCount}</span>
            </Card>
          </div>

          <DataTable
            rows={teachers.filter((t) => {
              if (statusFilter && t.status !== statusFilter) return false;
              if (loginFilter === 'WITH_PIN' && !t.user) return false;
              if (loginFilter === 'NO_PIN' && t.user) return false;
              if (faceFilter && t.faceEnrollmentStatus !== faceFilter) return false;
              return true;
            })}
            keyExtractor={(t) => t.id}
            totalLabel="Total Teachers"
            searchPlaceholder="Search Teacher ID, name, mobile..."
            toolbarLeft={
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    const nextCode = getNextTeacherCode(teachers);
                    setForm((prev) => ({
                      ...prev,
                      teacherCode: nextCode,
                      loginUsername: '',
                    }));
                    setAddOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Teacher
                </Button>
                <select
                  value={loginFilter}
                  onChange={(e) => setLoginFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="">All Login Accounts</option>
                  <option value="WITH_PIN">With PIN</option>
                  <option value="NO_PIN">No PIN Set</option>
                </select>
                <select
                  value={faceFilter}
                  onChange={(e) => setFaceFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="">All Face Status</option>
                  <option value="ENROLLED">ENROLLED</option>
                  <option value="NOT_ENROLLED">NOT_ENROLLED</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="">All Statuses</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="ON_LEAVE">ON_LEAVE</option>
                </select>
              </>
            }
            columns={[
              {
                key: 'code',
                header: 'Teacher ID',
                render: (t) => <span className="font-semibold">{t.teacherCode}</span>,
              },
              {
                key: 'name',
                header: 'Name & Contact',
                render: (t) => (
                  <div>
                    <div className="font-medium text-slate-900">{t.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {t.mobile} {t.email ? `• ${t.email}` : ''}
                    </div>
                  </div>
                ),
              },
              {
                key: 'mapping',
                header: 'Assigned Classes / Sections',
                render: (t) =>
                  t.allocations && t.allocations.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {t.allocations.map((a) => (
                        <Badge key={a.id} tone={a.isClassTeacher ? 'green' : 'slate'}>
                          {a.classMaster.name}-{a.section.name}
                          {a.isClassTeacher ? ' (CT)' : ''}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Unassigned</span>
                  ),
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
                footerSummary: (rows) =>
                  `With PIN: ${rows.filter((r) => Boolean(r.user)).length}`,
              },
              {
                key: 'status',
                header: 'Status',
                render: (t) => (
                  <Badge tone={t.status === 'ACTIVE' ? 'green' : 'slate'}>{t.status}</Badge>
                ),
                footerSummary: (rows) =>
                  `Active: ${rows.filter((r) => r.status === 'ACTIVE').length}`,
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (t) => (
                  <div className="flex justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEnrollTeacher(t)}
                    >
                      Face
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPinTeacher(t);
                        setPinValue('');
                      }}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {t.user ? 'Reset PIN' : 'Set PIN'}
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </>
      )}

      {tab === 'attendance' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Attendance Date
                </label>
                <Input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                />
              </div>
              {attData && (
                <Badge tone="blue">
                  Late Rule: After {attData.lateRule.startTime} (+{attData.lateRule.graceMinutes}m
                  grace)
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => teachersApi.exportAttendance(attDate, 'xlsx')}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => teachersApi.exportAttendance(attDate, 'csv')}
              >
                <FileText className="h-3.5 w-3.5 text-blue-600" />
                CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => teachersApi.exportAttendance(attDate, 'pdf')}
              >
                <FileText className="h-3.5 w-3.5 text-red-600" />
                PDF
              </Button>
              <Button size="sm" onClick={handleSaveTeacherAttendance}>
                Save Teacher Attendance
              </Button>
            </div>
          </Card>

          <DataTable
            rows={attData?.rows ?? []}
            keyExtractor={(r) => r.teacher.id}
            totalLabel="Total Active Teachers"
            columns={[
              {
                key: 'code',
                header: 'Code',
                render: (r) => <span className="font-semibold">{r.teacher.teacherCode}</span>,
              },
              {
                key: 'name',
                header: 'Teacher Name',
                render: (r) => r.teacher.fullName,
              },
              {
                key: 'status',
                header: 'Attendance Status',
                render: (r) => (
                  <select
                    value={draftStatuses[r.teacher.id] ?? 'PRESENT'}
                    onChange={(e) =>
                      setDraftStatuses({
                        ...draftStatuses,
                        [r.teacher.id]: e.target.value as AttendanceStatus,
                      })
                    }
                    className="h-9 rounded border border-slate-300 bg-white px-2 text-xs font-medium"
                  >
                    <option value="PRESENT">Present</option>
                    <option value="LATE">Late</option>
                    <option value="ABSENT">Absent</option>
                    <option value="LEAVE">Leave</option>
                    <option value="MANUAL">Manual</option>
                  </select>
                ),
                footerSummary: () =>
                  `P: ${attData?.summary.present ?? 0} | L: ${attData?.summary.late ?? 0} | A: ${
                    attData?.summary.absent ?? 0
                  }`,
              },
              {
                key: 'checkIn',
                header: 'Check-In Time',
                render: (r) => (
                  <Input
                    type="time"
                    value={draftCheckIns[r.teacher.id] ?? '08:15'}
                    onChange={(e) =>
                      setDraftCheckIns({ ...draftCheckIns, [r.teacher.id]: e.target.value })
                    }
                    className="h-9 w-32 text-xs"
                  />
                ),
              },
              {
                key: 'lateInfo',
                header: 'Late Evaluation',
                render: (r) =>
                  r.attendance?.isLate ? (
                    <Badge tone="amber">Late ({r.attendance.lateMinutes}m)</Badge>
                  ) : r.attendance ? (
                    <Badge tone="green">On Time</Badge>
                  ) : (
                    <Badge>Unmarked</Badge>
                  ),
              },
            ]}
          />
        </div>
      )}

      {/* Add Teacher Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-lg p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Add Teacher</h3>
              <button onClick={() => setAddOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateTeacher} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Teacher ID</label>
                  <Input
                    value={form.teacherCode}
                    onChange={(e) => setForm({ ...form, teacherCode: e.target.value })}
                    placeholder="TCH-001"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Full Name</label>
                  <Input
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Mobile</label>
                  <Input
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.createLoginAccount}
                  onChange={(e) => setForm({ ...form, createLoginAccount: e.target.checked })}
                />
                Create Mobile & Portal Login Account with PIN (4–6 digits)
              </label>

              {form.createLoginAccount && (
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Username (default: Teacher ID)
                    </label>
                    <Input
                      value={form.loginUsername}
                      onChange={(e) => setForm({ ...form, loginUsername: e.target.value })}
                      placeholder={form.teacherCode.toLowerCase() || 'tch-001'}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Login PIN (4–6 Digits)
                    </label>
                    <Input
                      type="password"
                      maxLength={6}
                      value={form.loginPin}
                      onChange={(e) =>
                        setForm({ ...form, loginPin: e.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      required
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save Teacher</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Set / Reset Teacher PIN Modal */}
      {pinTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-sm p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Set PIN (4–6 Digits) — {pinTeacher.fullName}
              </h3>
              <button onClick={() => setPinTeacher(null)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSavePin} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">New PIN (4–6 Digits)</label>
                <Input
                  type="password"
                  maxLength={6}
                  value={pinValue}
                  onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="text-center font-mono tracking-[0.4em]"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPinTeacher(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pinValue.length < 4 || pinValue.length > 6}>
                  Save PIN
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {enrollTeacher && (
        <FaceEnrollmentModal
          subjectType="TEACHER"
          subjectId={enrollTeacher.id}
          subjectName={enrollTeacher.fullName}
          onClose={() => setEnrollTeacher(null)}
          onSuccess={() => loadDirectory()}
        />
      )}
    </div>
  );
};
