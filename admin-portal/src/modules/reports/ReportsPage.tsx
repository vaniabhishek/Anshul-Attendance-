import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';

interface ClassReportRow {
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  totalStudents: number;
  present: number;
  late: number;
  absent: number;
  leave: number;
  attendanceRate: number;
}

interface LowAttendanceRow {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  className: string;
  sectionName: string;
  totalDays: number;
  attendedDays: number;
  absentDays: number;
  percentage: number;
}

export const ReportsPage: React.FC = () => {
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<ClassReportRow[]>([]);
  const [lowRows, setLowRows] = useState<LowAttendanceRow[]>([]);

  const loadReports = async () => {
    const [summary, low] = await Promise.all([
      apiRequest<{ rows: ClassReportRow[] }>(`/reports/class-summary?from=${from}&to=${to}`),
      apiRequest<{ rows: LowAttendanceRow[] }>(`/reports/low-attendance?from=${from}&to=${to}&threshold=75`),
    ]);
    setRows(summary.rows);
    setLowRows(low.rows);
  };

  useEffect(() => {
    loadReports().catch(() => {});
  }, [from, to]);

  const downloadExport = async (format: 'xlsx' | 'csv' | 'pdf') => {
    const token = sessionStorage.getItem('att_access_token');
    const resp = await fetch(`/api/v1/reports/export?format=${format}&from=${from}&to=${to}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-report-${from}-to-${to}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Attendance Reports & Exports
          </h1>
          <p className="text-sm text-slate-500">
            Class-wise summary and low-attendance alerts with Excel, CSV & PDF grand totals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5 text-sm"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5 text-sm"
          />
          <Button variant="outline" size="sm" onClick={() => downloadExport('xlsx')}>
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadExport('csv')}>
            <FileText className="h-3.5 w-3.5 text-blue-600" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadExport('pdf')}>
            <FileText className="h-3.5 w-3.5 text-red-600" />
            PDF
          </Button>
        </div>
      </div>

      <DataTable
        rows={rows}
        keyExtractor={(r) => r.sectionId}
        totalLabel="Grand Total"
        columns={[
          {
            key: 'class',
            header: 'Class & Section',
            render: (r) => `${r.className} - ${r.sectionName}`,
          },
          {
            key: 'students',
            header: 'Students',
            render: (r) => r.totalStudents,
            footerSummary: (list) => list.reduce((a, r) => a + r.totalStudents, 0),
          },
          {
            key: 'present',
            header: 'Present',
            render: (r) => r.present,
            footerSummary: (list) => list.reduce((a, r) => a + r.present, 0),
          },
          {
            key: 'late',
            header: 'Late',
            render: (r) => r.late,
            footerSummary: (list) => list.reduce((a, r) => a + r.late, 0),
          },
          {
            key: 'absent',
            header: 'Absent',
            render: (r) => r.absent,
            footerSummary: (list) => list.reduce((a, r) => a + r.absent, 0),
          },
          {
            key: 'leave',
            header: 'Leave',
            render: (r) => r.leave,
            footerSummary: (list) => list.reduce((a, r) => a + r.leave, 0),
          },
          {
            key: 'rate',
            header: 'Rate %',
            render: (r) => <Badge tone={r.attendanceRate >= 75 ? 'green' : 'amber'}>{r.attendanceRate}%</Badge>,
            footerSummary: (list) => {
              const p = list.reduce((a, r) => a + r.present + r.late, 0);
              const tot = list.reduce((a, r) => a + r.present + r.late + r.absent + r.leave, 0);
              return tot > 0 ? `${((p / tot) * 100).toFixed(1)}%` : '0%';
            },
          },
        ]}
      />

      <Card className="p-4 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Low Attendance Alert (&lt; 75%)
        </h2>
        <DataTable
          rows={lowRows}
          keyExtractor={(r) => r.studentId}
          totalLabel="Flagged Students"
          columns={[
            { key: 'adm', header: 'Admission #', render: (r) => r.admissionNumber },
            { key: 'name', header: 'Student', render: (r) => r.fullName },
            { key: 'cls', header: 'Class', render: (r) => `${r.className}-${r.sectionName}` },
            {
              key: 'attended',
              header: 'Attended / Total',
              render: (r) => `${r.attendedDays} / ${r.totalDays}`,
              footerSummary: (list) =>
                `${list.reduce((a, r) => a + r.attendedDays, 0)} / ${list.reduce((a, r) => a + r.totalDays, 0)}`,
            },
            {
              key: 'absent',
              header: 'Absent Days',
              render: (r) => r.absentDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.absentDays, 0),
            },
            {
              key: 'pct',
              header: 'Attendance %',
              render: (r) => <Badge tone="red">{r.percentage}%</Badge>,
            },
          ]}
        />
      </Card>
    </div>
  );
};
