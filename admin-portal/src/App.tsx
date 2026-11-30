import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/app/AuthContext';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { Card } from '@/components/ui/primitives';
import { AcademicsPage } from '@/modules/academics/AcademicsPage';
import { PinLoginPage } from '@/modules/auth/PinLoginPage';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { SettingsAndRbacPage } from '@/modules/settings/SettingsAndRbacPage';
import { StudentsPage } from '@/modules/students/StudentsPage';
import { TeachersPage } from '@/modules/teachers/TeachersPage';

const UpcomingModulePage: React.FC<{ title: string; phase: string }> = ({ title, phase }) => (
  <Card className="p-8 text-center">
    <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
    <p className="mt-1 text-sm text-slate-500">
      Scheduled in <strong>{phase}</strong> of the approved phased roadmap.
    </p>
  </Card>
);

const AppRoutes: React.FC = () => {
  const { user } = useAuth();

  if (!user) {
    return <PinLoginPage />;
  }

  return (
    <AdminLayout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/settings" element={<SettingsAndRbacPage />} />
        <Route path="/academics" element={<AcademicsPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/teachers" element={<TeachersPage />} />
        <Route path="/face-enrollment" element={<UpcomingModulePage title="External Camera Face Enrollment" phase="Phase 4" />} />
        <Route path="/attendance" element={<UpcomingModulePage title="Attendance Review & Manual Entry" phase="Phase 6-7" />} />
        <Route path="/reports" element={<UpcomingModulePage title="Attendance Reports (PDF/Excel/CSV)" phase="Phase 8" />} />
        <Route path="/notifications" element={<UpcomingModulePage title="Email & MSG91 DLT Notifications" phase="Phase 9" />} />
        <Route path="/analytics" element={<UpcomingModulePage title="Attendance Analytics" phase="Phase 11" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AdminLayout>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  </BrowserRouter>
);

export default App;
