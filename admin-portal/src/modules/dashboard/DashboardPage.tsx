import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookOpen, CheckCircle2, Clock, GraduationCap, ShieldCheck, Users, XCircle } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { Badge, Card } from '@/components/ui/primitives';

export const DashboardPage: React.FC = () => {
  const { user, idleTimeoutSeconds } = useAuth();

  const kpis = [
    { label: 'Total Students', value: '0', icon: <GraduationCap className="h-5 w-5 text-blue-600" />, note: 'Directory' },
    { label: 'Total Teachers', value: '0', icon: <Users className="h-5 w-5 text-indigo-600" />, note: 'Staff' },
    { label: 'Classes & Sections', value: '0 / 0', icon: <BookOpen className="h-5 w-5 text-slate-600" />, note: 'Academics' },
    { label: 'Today Present', value: '0', icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" />, note: 'Live' },
    { label: 'Today Absent (Clickable)', value: '0', icon: <XCircle className="h-5 w-5 text-red-600" />, note: 'Live' },
    { label: 'Today Late', value: '0', icon: <Clock className="h-5 w-5 text-amber-600" />, note: 'Rule Configurable' },
    { label: 'Email / SMS Sent', value: '0 / 0', icon: <Bell className="h-5 w-5 text-purple-600" />, note: 'Alerts' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Welcome, {user?.fullName}</h2>
          <p className="text-sm text-slate-500">
            Anshul - CheckIn App — PIN Auth{idleTimeoutSeconds > 0 ? `, ${idleTimeoutSeconds}s Inactivity Lock,` : ''} and Dynamic RBAC active.
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <ShieldCheck className="h-4 w-4" />
          Configure Roles & Settings
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="p-5">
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
    </div>
  );
};
