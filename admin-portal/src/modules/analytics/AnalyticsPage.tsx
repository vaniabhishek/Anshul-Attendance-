import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DataTable } from '@/components/data-table/DataTable';
import { Card } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';
import { formatDateDDMMYY } from '@/utils/dateTimeFormat';

interface OverviewResponse {
  kpis: {
    totalStudents: number;
    enrolledStudentFaces: number;
    totalTeachers: number;
    enrolledTeacherFaces: number;
    todayPresent: number;
    todayAbsent: number;
    todayMarkedTotal: number;
    todayAttendanceRate: number;
    teacherPresent: number;
    teacherMarkedTotal: number;
    pendingSessions: number;
  };
  trend: Array<{ date: string; present: number; late: number; absent: number }>;
  todayAbsentees: Array<{
    studentId: string;
    fullName: string;
    rollNumber: string;
    classSection: string;
    guardianMobile: string;
  }>;
}

export const AnalyticsPage: React.FC = () => {
  const [data, setData] = useState<OverviewResponse | null>(null);

  useEffect(() => {
    apiRequest<OverviewResponse>('/analytics/overview')
      .then(setData)
      .catch(() => {});
  }, []);

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Attendance Analytics & Trends
        </h1>
        <p className="text-sm text-slate-500">
          14-day attendance trends, biometric enrollment coverage, and today&apos;s absentee drilldown.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Today Attendance Rate</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {kpis?.todayAttendanceRate ?? 0}%
          </p>
          <p className="text-xs text-slate-500">
            {kpis?.todayPresent ?? 0} present / {kpis?.todayMarkedTotal ?? 0} marked
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Student Face Coverage</p>
          <p className="mt-2 text-2xl font-bold text-indigo-700">
            {kpis?.enrolledStudentFaces ?? 0} / {kpis?.totalStudents ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Teacher Present Today</p>
          <p className="mt-2 text-2xl font-bold text-blue-700">
            {kpis?.teacherPresent ?? 0} / {kpis?.totalTeachers ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Draft Sessions Pending</p>
          <p className="mt-2 text-2xl font-bold text-amber-700">
            {kpis?.pendingSessions ?? 0}
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-4 text-sm font-semibold text-slate-800">
          14-Day Attendance Trend
        </h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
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
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">
          Today&apos;s Absentee Drilldown
        </h2>
        <DataTable
          rows={data?.todayAbsentees ?? []}
          keyExtractor={(a) => a.studentId}
          totalLabel="Total Absentees"
          columns={[
            { key: 'roll', header: 'Roll #', render: (a) => a.rollNumber },
            { key: 'name', header: 'Student Name', render: (a) => a.fullName },
            { key: 'cls', header: 'Class - Section', render: (a) => a.classSection },
            { key: 'mobile', header: 'Guardian Mobile', render: (a) => a.guardianMobile },
          ]}
        />
      </Card>
    </div>
  );
};
