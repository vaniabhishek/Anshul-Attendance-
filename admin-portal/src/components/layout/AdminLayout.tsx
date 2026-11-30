import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Camera,
  CheckSquare,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { Badge, Button } from '@/components/ui/primitives';
import { PinResetModal } from '@/modules/auth/PinResetModal';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  phaseBadge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/students', label: 'Students', icon: <GraduationCap className="h-4 w-4" />, phaseBadge: 'P3' },
  { to: '/academics', label: 'Classes & Sections', icon: <BookOpen className="h-4 w-4" />, phaseBadge: 'P2' },
  { to: '/teachers', label: 'Teachers', icon: <Users className="h-4 w-4" />, phaseBadge: 'P3' },
  { to: '/face-enrollment', label: 'Face Enrollment', icon: <Camera className="h-4 w-4" />, phaseBadge: 'P4' },
  { to: '/attendance', label: 'Attendance Review', icon: <CheckSquare className="h-4 w-4" />, phaseBadge: 'P6-7' },
  { to: '/reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" />, phaseBadge: 'P8' },
  { to: '/notifications', label: 'Email & SMS', icon: <MessageSquare className="h-4 w-4" />, phaseBadge: 'P9' },
  { to: '/analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" />, phaseBadge: 'P11' },
  { to: '/settings', label: 'Settings & RBAC', icon: <Settings className="h-4 w-4" /> },
];

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, secondsRemaining, idleTimeoutSeconds, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const isWarning = secondsRemaining <= 15;

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-bold">
              SA
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-tight">School Attendance</p>
              <p className="text-[11px] text-slate-500">AI Biometric Portal</p>
            </div>
          </div>
          <button className="lg:hidden text-slate-500" onClick={() => setSidebarOpen(false)}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.phaseBadge && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                  {item.phaseBadge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{user?.fullName}</p>
              <p className="truncate text-xs text-slate-500">{user?.role.name}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => setPinModalOpen(true)}
            >
              <KeyRound className="h-3.5 w-3.5" />
              PIN
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 text-red-600 hover:bg-red-50"
              onClick={() => logout()}
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-800">
              Administration Control Center
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <Badge tone={isWarning ? 'red' : 'blue'}>
              <Clock className="mr-1 h-3 w-3" />
              Idle Auto-Lock: {secondsRemaining}s / {idleTimeoutSeconds}s
            </Badge>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>

      {pinModalOpen && <PinResetModal onClose={() => setPinModalOpen(false)} />}
    </div>
  );
};
