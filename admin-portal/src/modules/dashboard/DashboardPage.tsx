import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/app/AuthContext';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';
import { formatDateDDMMYY } from '@/utils/dateTimeFormat';

interface OverviewResponse {
  kpis: {
    totalStudents: number;
    enrolledStudentFaces: number;
    totalTeachers: number;
    enrolledTeacherFaces: number;
    totalClasses: number;
    totalSections: number;
    todayPresent: number;
    todayAbsent: number;
    todayLate: number;
    todayMarkedTotal: number;
    todayAttendanceRate: number;
    teacherPresent: number;
    teacherLate: number;
    teacherAbsent: number;
    teacherMarkedTotal: number;
    pendingSessions: number;
    pendingLeaveRequests: number;
    notificationsSent: number;
  };
  trend: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    teacherPresent: number;
  }>;
  weeklyTrend: Array<{ week: string; studentRate: number; teacherRate: number }>;
  classBreakdown: Array<{ className: string; present: number; absent: number }>;
  consecutiveAbsentStudents: Array<{
    id: string;
    code: string;
    fullName: string;
    classSection: string;
    contact: string;
    consecutiveDays: number;
  }>;
  consecutiveAbsentTeachers: Array<{
    id: string;
    code: string;
    fullName: string;
    contact: string;
    consecutiveDays: number;
  }>;
  frequentLateTeachers: Array<{
    teacherCode: string;
    fullName: string;
    lateCount: number;
    totalLateMinutes: number;
  }>;
}

export const DashboardPage: React.FC = () => {
  const { user, idleTimeoutSeconds } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [dashTab, setDashTab] = useState<'student' | 'teacher'>('student');
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly'>('daily');
  const [minAbsentDays, setMinAbsentDays] = useState<2 | 3 | 5>(2);

  useEffect(() => {
    apiRequest<OverviewResponse>('/analytics/overview')
      .then(setData)
      .catch(() => {});
  }, []);

  const k = data?.kpis;

  const studentKpis = [
    {
      label: 'Total Students',
      value: String(k?.totalStudents ?? 0),
      icon: <GraduationCap className="h-5 w-5 text-blue-600" />,
      note: `${k?.enrolledStudentFaces ?? 0} Faces Enrolled`,
      onClick: () => navigate('/students'),
    },
    {
      label: 'Classes & Sections',
      value: `${k?.totalClasses ?? 0} / ${k?.totalSections ?? 0}`,
      icon: <BookOpen className="h-5 w-5 text-slate-600" />,
      note: 'Academics',
      onClick: () => navigate('/academics'),
    },
    {
      label: 'Student Present Today',
      value: String(k?.todayPresent ?? 0),
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" />,
      note: `${k?.todayAttendanceRate ?? 0}% Rate`,
      onClick: () => navigate('/attendance'),
    },
    {
      label: 'Student Absent Today',
      value: String(k?.todayAbsent ?? 0),
      icon: <XCircle className="h-5 w-5 text-red-600" />,
      note: 'View Absentees',
      onClick: () => navigate('/attendance'),
    },
    {
      label: 'Draft Sessions Pending',
      value: String(k?.pendingSessions ?? 0),
      icon: <Clock className="h-5 w-5 text-amber-600" />,
      note: 'Review Sessions',
      onClick: () => navigate('/attendance'),
    },
    {
      label: 'Email / SMS Sent',
      value: String(k?.notificationsSent ?? 0),
      icon: <Bell className="h-5 w-5 text-purple-600" />,
      note: 'Parent Alerts',
      onClick: () => navigate('/notifications'),
    },
  ];

  const teacherKpis = [
    {
      label: 'Total Teachers',
      value: String(k?.totalTeachers ?? 0),
      icon: <Users className="h-5 w-5 text-indigo-600" />,
      note: `${k?.enrolledTeacherFaces ?? 0} Faces Enrolled`,
      onClick: () => navigate('/teachers'),
    },
    {
      label: 'Teachers Present Today',
      value: `${k?.teacherPresent ?? 0} / ${k?.totalTeachers ?? 0}`,
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" />,
      note: 'Clocked In',
      onClick: () => navigate('/teachers'),
    },
    {
      label: 'Teachers Late Today',
      value: String(k?.teacherLate ?? 0),
      icon: <Clock className="h-5 w-5 text-amber-600" />,
      note: 'Late Rule Active',
      onClick: () => navigate('/teachers'),
    },
    {
      label: 'Teachers Absent Today',
      value: String(k?.teacherAbsent ?? 0),
      icon: <XCircle className="h-5 w-5 text-red-600" />,
      note: 'View Directory',
      onClick: () => navigate('/teachers'),
    },
    {
      label: 'Pending Leave Approvals',
      value: String(k?.pendingLeaveRequests ?? 0),
      icon: <CalendarClock className="h-5 w-5 text-blue-600" />,
      note: 'Approve / Reject',
      onClick: () => navigate('/leave-approvals'),
    },
  ];

  const filteredStudentStreaks = (data?.consecutiveAbsentStudents ?? []).filter(
    (s) => s.consecutiveDays >= minAbsentDays,
  );
  const filteredTeacherStreaks = (data?.consecutiveAbsentTeachers ?? []).filter(
    (t) => t.consecutiveDays >= minAbsentDays,
  );

  return (
    <div className="space-y-6">
      {/* Top Dashboard Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Welcome, {user?.fullName}</h2>
          <p className="text-sm text-slate-500">
            Anshul - CheckIn App — Live School Attendance &amp; Principal Insights
            {idleTimeoutSeconds > 0 ? ` • ${idleTimeoutSeconds}s Inactivity Lock` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={dashTab === 'student' ? 'primary' : 'outline'}
            onClick={() => setDashTab('student')}
          >
            <GraduationCap className="h-4 w-4" />
            Student Dashboard
          </Button>
          <Button
            variant={dashTab === 'teacher' ? 'primary' : 'outline'}
            onClick={() => setDashTab('teacher')}
          >
            <Users className="h-4 w-4" />
            Teacher Dashboard
          </Button>
        </div>
      </div>

      {dashTab === 'student' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {studentKpis.map((kpi) => (
              <Card
                key={kpi.label}
                className="p-5 cursor-pointer hover:border-blue-300 transition-colors"
                onClick={kpi.onClick}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {kpi.label}
                  </span>
                  {kpi.icon}
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-2xl font-bold text-slate-900">{kpi.value}</span>
                  <Badge tone="slate">{kpi.note}</Badge>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {trendMode === 'daily'
                      ? 'Student Daily Attendance Trend (Last 14 Days)'
                      : 'Student Weekly Attendance Rate % (Last 4 Weeks)'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Present, Late &amp; Absent trends from database
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={trendMode === 'daily' ? 'primary' : 'outline'}
                    onClick={() => setTrendMode('daily')}
                  >
                    Daily (14d)
                  </Button>
                  <Button
                    size="sm"
                    variant={trendMode === 'weekly' ? 'primary' : 'outline'}
                    onClick={() => setTrendMode('weekly')}
                  >
                    Weekly (4w)
                  </Button>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {trendMode === 'daily' ? (
                    <BarChart data={data?.trend ?? []}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => formatDateDDMMYY(String(v))}
                      />
                      <YAxis allowDecimals={false} />
                      <Tooltip labelFormatter={(v) => formatDateDDMMYY(String(v))} />
                      <Legend />
                      <Bar dataKey="present" name="Present" fill="#10b981" stackId="a" />
                      <Bar dataKey="late" name="Late" fill="#f59e0b" stackId="a" />
                      <Bar dataKey="absent" name="Absent" fill="#ef4444" stackId="a" />
                    </BarChart>
                  ) : (
                    <LineChart data={data?.weeklyTrend ?? []}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} unit="%" />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="studentRate"
                        name="Student Attendance %"
                        stroke="#10b981"
                        strokeWidth={2.5}
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Today&apos;s Class-Wise Attendance
                </h3>
                <p className="text-xs text-slate-500">Present vs Absent across marked classes</p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.classBreakdown ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="className" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="present" name="Present" fill="#10b981" />
                    <Bar dataKey="absent" name="Absent" fill="#ef4444" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Student Consecutive Absence Tracker (Principal Alert)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Students absent continuously for 2, 3, or 5+ days
                  </p>
                </div>
              </div>
              <div className="flex gap-1">
                {([2, 3, 5] as const).map((days) => (
                  <Button
                    key={days}
                    size="sm"
                    variant={minAbsentDays === days ? 'primary' : 'outline'}
                    onClick={() => setMinAbsentDays(days)}
                  >
                    {days}+ Days
                  </Button>
                ))}
              </div>
            </div>

            <DataTable
              rows={filteredStudentStreaks}
              keyExtractor={(r) => r.id}
              totalLabel="Students Flagged"
              defaultPageSize={100}
              searchPlaceholder="Search student, class, mobile..."
              columns={[
                { key: 'code', header: 'Admission #', render: (r) => r.code },
                { key: 'name', header: 'Student Name', render: (r) => r.fullName },
                { key: 'cls', header: 'Class - Section', render: (r) => r.classSection },
                { key: 'contact', header: 'Guardian Mobile', render: (r) => r.contact },
                {
                  key: 'days',
                  header: 'Absent Streak',
                  render: (r) => (
                    <Badge tone={r.consecutiveDays >= 5 ? 'red' : 'amber'}>
                      {r.consecutiveDays} Days
                    </Badge>
                  ),
                  sortValue: (r) => r.consecutiveDays,
                },
              ]}
            />
          </Card>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {teacherKpis.map((kpi) => (
              <Card
                key={kpi.label}
                className="p-5 cursor-pointer hover:border-blue-300 transition-colors"
                onClick={kpi.onClick}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {kpi.label}
                  </span>
                  {kpi.icon}
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-2xl font-bold text-slate-900">{kpi.value}</span>
                  <Badge tone="slate">{kpi.note}</Badge>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {trendMode === 'daily'
                      ? 'Teacher Daily Presence Trend (Last 14 Days)'
                      : 'Teacher Weekly Attendance Rate % (Last 4 Weeks)'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Staff attendance trends from database
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={trendMode === 'daily' ? 'primary' : 'outline'}
                    onClick={() => setTrendMode('daily')}
                  >
                    Daily (14d)
                  </Button>
                  <Button
                    size="sm"
                    variant={trendMode === 'weekly' ? 'primary' : 'outline'}
                    onClick={() => setTrendMode('weekly')}
                  >
                    Weekly (4w)
                  </Button>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {trendMode === 'daily' ? (
                    <BarChart data={data?.trend ?? []}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => formatDateDDMMYY(String(v))}
                      />
                      <YAxis allowDecimals={false} />
                      <Tooltip labelFormatter={(v) => formatDateDDMMYY(String(v))} />
                      <Legend />
                      <Bar dataKey="teacherPresent" name="Teachers Present" fill="#2563eb" />
                    </BarChart>
                  ) : (
                    <LineChart data={data?.weeklyTrend ?? []}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} unit="%" />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="teacherRate"
                        name="Teacher Attendance %"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Frequent Late Arrivals (This Month)
                </h3>
                <p className="text-xs text-slate-500">
                  4 lates = 0.5 day deduction
                </p>
              </div>
              {(data?.frequentLateTeachers ?? []).length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No teacher late arrivals recorded this month.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(data?.frequentLateTeachers ?? []).map((t) => (
                    <div
                      key={t.teacherCode}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{t.fullName}</div>
                        <div className="text-slate-500">
                          {t.teacherCode} • {t.totalLateMinutes} min total late
                        </div>
                      </div>
                      <Badge tone={t.lateCount >= 4 ? 'red' : 'amber'}>
                        {t.lateCount} Lates
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Teacher Consecutive Absence Tracker (Principal Alert)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Teachers absent continuously for 2, 3, or 5+ days
                  </p>
                </div>
              </div>
              <div className="flex gap-1">
                {([2, 3, 5] as const).map((days) => (
                  <Button
                    key={days}
                    size="sm"
                    variant={minAbsentDays === days ? 'primary' : 'outline'}
                    onClick={() => setMinAbsentDays(days)}
                  >
                    {days}+ Days
                  </Button>
                ))}
              </div>
            </div>

            <DataTable
              rows={filteredTeacherStreaks}
              keyExtractor={(r) => r.id}
              totalLabel="Teachers Flagged"
              defaultPageSize={100}
              searchPlaceholder="Search teacher ID, name, mobile..."
              columns={[
                { key: 'code', header: 'Teacher ID', render: (r) => r.code },
                { key: 'name', header: 'Teacher Name', render: (r) => r.fullName },
                { key: 'contact', header: 'Mobile', render: (r) => r.contact },
                {
                  key: 'days',
                  header: 'Absent Streak',
                  render: (r) => (
                    <Badge tone={r.consecutiveDays >= 5 ? 'red' : 'amber'}>
                      {r.consecutiveDays} Days
                    </Badge>
                  ),
                  sortValue: (r) => r.consecutiveDays,
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
};
