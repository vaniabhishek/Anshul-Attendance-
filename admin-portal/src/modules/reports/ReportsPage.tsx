import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Lock, Unlock } from 'lucide-react';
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

interface TeacherMonthlyRow {
  teacherId: string;
  teacherCode: string;
  fullName: string;
  department: string | null;
  totalWorkingDays: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  latePenaltyDeductions: number;
  payableDays: number;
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

  const [payrollMonth, setPayrollMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [teacherRows, setTeacherRows] = useState<TeacherMonthlyRow[]>([]);
  const [monthLocked, setMonthLocked] = useState(false);
  const [payrollNotice, setPayrollNotice] = useState<string | null>(null);

  const loadReports = async () => {
    const [summary, low] = await Promise.all([
      apiRequest<{ rows: ClassReportRow[] }>(`/reports/class-summary?from=${from}&to=${to}`),
      apiRequest<{ rows: LowAttendanceRow[] }>(`/reports/low-attendance?from=${from}&to=${to}&threshold=75`),
    ]);
    setRows(summary.rows);
    setLowRows(low.rows);
  };

  const loadPayrollReport = async () => {
    const data = await apiRequest<{
      month: string;
      isLocked: boolean;
      rows: TeacherMonthlyRow[];
    }>(`/teachers/monthly-report?month=${payrollMonth}`);
    setTeacherRows(data.rows);
    setMonthLocked(data.isLocked);
  };

  useEffect(() => {
    loadReports().catch(() => {});
  }, [from, to]);

  useEffect(() => {
    loadPayrollReport().catch(() => {});
  }, [payrollMonth]);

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

  const downloadPayrollExcel = async () => {
    const token = sessionStorage.getItem('att_access_token');
    const resp = await fetch(`/api/v1/teachers/monthly-report/export?month=${payrollMonth}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teacher-payroll-${payrollMonth}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleMonthLock = async () => {
    setPayrollNotice(null);
    if (!monthLocked) {
      await apiRequest(`/teachers/months/${payrollMonth}/lock`, { method: 'POST' });
      setPayrollNotice(`Month ${payrollMonth} locked.`);
    } else {
      const reason = window.prompt('Enter mandatory reason to reopen this locked month:');
      if (!reason || reason.trim().length < 3) return;
      await apiRequest(`/teachers/months/${payrollMonth}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setPayrollNotice(`Month ${payrollMonth} reopened.`);
    }
    await loadPayrollReport();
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

      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Teacher-Wise Monthly Attendance &amp; Payroll
              </h2>
              <p className="text-xs text-slate-500">
                Monthly payable days summary, month-end lock, and 1st–5th Payroll Excel export.
              </p>
            </div>
            <Badge tone={monthLocked ? 'amber' : 'green'}>
              {monthLocked ? 'LOCKED' : 'OPEN'}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="rounded-lg border px-2.5 py-1.5 text-sm"
            />
            <Button variant="outline" size="sm" onClick={handleToggleMonthLock}>
              {monthLocked ? (
                <>
                  <Unlock className="h-3.5 w-3.5 text-amber-600" />
                  Reopen Month
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5 text-slate-700" />
                  Lock Month
                </>
              )}
            </Button>
            <Button variant="primary" size="sm" onClick={downloadPayrollExcel}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Download Payroll Excel
            </Button>
          </div>
        </div>

        {payrollNotice ? (
          <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {payrollNotice}
          </div>
        ) : null}

        <DataTable
          rows={teacherRows}
          keyExtractor={(r) => r.teacherId}
          totalLabel="Grand Total"
          columns={[
            { key: 'code', header: 'ID', render: (r) => r.teacherCode },
            { key: 'name', header: 'Teacher', render: (r) => r.fullName },
            {
              key: 'work',
              header: 'Working',
              render: (r) => r.totalWorkingDays,
              footerSummary: (list) => list[0]?.totalWorkingDays ?? 0,
            },
            {
              key: 'pres',
              header: 'Present',
              render: (r) => r.presentDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.presentDays, 0),
            },
            {
              key: 'late',
              header: 'Late',
              render: (r) => r.lateDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.lateDays, 0),
            },
            {
              key: 'half',
              header: 'Half-Day',
              render: (r) => r.halfDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.halfDays, 0),
            },
            {
              key: 'paid',
              header: 'Paid Leave',
              render: (r) => r.paidLeaveDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.paidLeaveDays, 0),
            },
            {
              key: 'unpaid',
              header: 'Unpaid Leave',
              render: (r) => r.unpaidLeaveDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.unpaidLeaveDays, 0),
            },
            {
              key: 'abs',
              header: 'Absent',
              render: (r) => r.absentDays,
              footerSummary: (list) => list.reduce((a, r) => a + r.absentDays, 0),
            },
            {
              key: 'pen',
              header: 'Penalty',
              render: (r) => r.latePenaltyDeductions,
              footerSummary: (list) =>
                Number(list.reduce((a, r) => a + r.latePenaltyDeductions, 0).toFixed(2)),
            },
            {
              key: 'pay',
              header: 'Payable Days',
              render: (r) => (
                <span className="font-semibold text-blue-700">{r.payableDays}</span>
              ),
              footerSummary: (list) =>
                Number(list.reduce((a, r) => a + r.payableDays, 0).toFixed(2)),
            },
          ]}
        />
      </Card>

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
