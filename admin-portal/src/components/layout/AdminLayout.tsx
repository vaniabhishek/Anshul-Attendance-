import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowUp,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Camera,
  CheckSquare,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Shield,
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
  anyOfPerms?: string[];
}

interface NavGroup {
  title?: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      {
        to: '/',
        label: 'Dashboard',
        icon: <LayoutDashboard className="h-4 w-4" />,
        anyOfPerms: ['dashboard.overview:view', 'reports:read'],
      },
      {
        to: '/attendance',
        label: 'Attendance Review',
        icon: <CheckSquare className="h-4 w-4" />,
        anyOfPerms: ['attendance.review:view', 'attendance:review'],
      },
      {
        to: '/leave-approvals',
        label: 'Leave Planner & Approvals',
        icon: <CalendarCheck className="h-4 w-4" />,
        anyOfPerms: [
          'teachers.leave_planner:view',
          'teachers.leave_planner:edit',
          'attendance:teacher',
        ],
      },
    ],
  },
  {
    title: 'Masters',
    items: [
      {
        to: '/students',
        label: 'Students',
        icon: <GraduationCap className="h-4 w-4" />,
        anyOfPerms: ['masters.students:view', 'students:read'],
      },
      {
        to: '/academics',
        label: 'Classes & Sections',
        icon: <BookOpen className="h-4 w-4" />,
        anyOfPerms: ['masters.classes_sections:view', 'masters:read'],
      },
      {
        to: '/teachers',
        label: 'Teachers',
        icon: <Users className="h-4 w-4" />,
        anyOfPerms: ['masters.teachers:view', 'teachers:read'],
      },
      {
        to: '/face-enrollment',
        label: 'Face Enrollment',
        icon: <Camera className="h-4 w-4" />,
        anyOfPerms: ['attendance.face_enrollment:view', 'biometrics:enroll'],
      },
    ],
  },
  {
    items: [
      {
        to: '/reports',
        label: 'Reports',
        icon: <FileSpreadsheet className="h-4 w-4" />,
        anyOfPerms: [
          'reports.class_summary:view',
          'reports.teacher_payroll:view',
          'reports:read',
        ],
      },
    ],
  },
  {
    title: 'Configuration',
    items: [
      {
        to: '/rbac',
        label: 'RBAC',
        icon: <Shield className="h-4 w-4" />,
        anyOfPerms: ['config.rbac_users:view', 'rbac:roles:read'],
      },
      {
        to: '/users',
        label: 'User Management',
        icon: <Users className="h-4 w-4" />,
        anyOfPerms: ['config.rbac_users:view', 'rbac:roles:read'],
      },
      {
        to: '/settings',
        label: 'Settings',
        icon: <Settings className="h-4 w-4" />,
        anyOfPerms: ['config.settings_audit:view', 'settings:manage'],
      },
    ],
  },
];

const BREADCRUMB_MAP: Record<string, Array<{ label: string; to?: string }>> = {
  '/': [{ label: 'Dashboard', to: '/' }],
  '/face-enrollment': [
    { label: 'Masters', to: '/students' },
    { label: 'Face Enrollment', to: '/face-enrollment' },
  ],
  '/attendance': [{ label: 'Attendance Review', to: '/attendance' }],
  '/leave-approvals': [{ label: 'Leave Planner & Approvals', to: '/leave-approvals' }],
  '/students': [
    { label: 'Masters', to: '/students' },
    { label: 'Students', to: '/students' },
  ],
  '/academics': [
    { label: 'Masters', to: '/students' },
    { label: 'Classes & Sections', to: '/academics' },
  ],
  '/teachers': [
    { label: 'Masters', to: '/students' },
    { label: 'Teachers', to: '/teachers' },
  ],
  '/reports': [{ label: 'Reports', to: '/reports' }],
  '/notifications': [
    { label: 'Configuration', to: '/settings' },
    { label: 'Email & SMS', to: '/notifications' },
  ],
  '/rbac': [
    { label: 'Configuration', to: '/settings' },
    { label: 'RBAC', to: '/rbac' },
  ],
  '/users': [
    { label: 'Configuration', to: '/settings' },
    { label: 'User Management', to: '/users' },
  ],
  '/settings': [
    { label: 'Configuration', to: '/settings' },
    { label: 'Settings', to: '/settings' },
  ],
};

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, hasPermission, secondsRemaining, idleTimeoutSeconds, logout } = useAuth();
  const location = useLocation();
  const crumbs = BREADCRUMB_MAP[location.pathname] ?? [{ label: 'Dashboard', to: '/' }];
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const onScroll = () => setShowBackToTop(el.scrollTop > 250);
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const isWarning = secondsRemaining <= 15;

  const canSeeItem = (item: NavItem) => {
    if (!item.anyOfPerms || item.anyOfPerms.length === 0) return true;
    return item.anyOfPerms.some((p) => hasPermission(p));
  };

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(canSeeItem),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <img
              src="/school-logo.jpg"
              alt="Anshul Vidhya Mandir Bhabra"
              className="h-9 w-9 rounded-lg object-cover"
            />
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-tight">Anshul - CheckIn App</p>
              <p className="text-[11px] text-slate-500">Daily Attendance Made Easy</p>
            </div>
          </div>
          <button className="lg:hidden text-slate-500" onClick={() => setSidebarOpen(false)}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3">
          {visibleGroups.map((group, gi) => (
            <div key={gi} className="space-y-1">
              {group.title && (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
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
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex h-screen flex-1 flex-col min-w-0 overflow-hidden">
        <header className="z-20 flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-800 truncate">
                Anshul Vidhya Mandir - AVM Bhabra
              </h1>
              <nav
                aria-label="Breadcrumb"
                className="flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500"
              >
                <Link
                  to="/"
                  className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                >
                  <Home className="h-3 w-3" />
                  Home
                </Link>
                {crumbs.map((c, idx) => {
                  const isLast = idx === crumbs.length - 1;
                  return (
                    <React.Fragment key={`${c.label}-${idx}`}>
                      <ChevronRight className="h-3 w-3 text-slate-400" />
                      {isLast || !c.to ? (
                        <span className="rounded px-1.5 py-0.5 font-semibold text-blue-700 bg-blue-50">
                          {c.label}
                        </span>
                      ) : (
                        <Link
                          to={c.to}
                          className="rounded px-1 py-0.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                        >
                          {c.label}
                        </Link>
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {idleTimeoutSeconds > 0 && (
              <Badge tone={isWarning ? 'red' : 'blue'}>
                <Clock className="mr-1 h-3 w-3" />
                Idle Auto-Lock: {secondsRemaining}s / {idleTimeoutSeconds}s
              </Badge>
            )}
            <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 pl-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-slate-900">
                  {user?.fullName}{' '}
                  <span className="font-normal text-slate-500">(@{user?.username})</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  Role: {user?.role?.name}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPinModalOpen(true)}
              title="Reset PIN"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden md:inline">PIN</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 hover:bg-red-50"
              onClick={() => logout()}
              title="Logout"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Logout</span>
            </Button>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 lg:p-8">
          {children}
        </main>
      </div>

      {pinModalOpen && <PinResetModal onClose={() => setPinModalOpen(false)} />}

      {showBackToTop && (
        <button
          type="button"
          onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          title="Back to Top"
          aria-label="Back to Top"
          className="fixed bottom-6 right-6 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-blue-700 text-white shadow-lg transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-400"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      )}
    </div>
  );
};
