import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/app/AuthContext';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AcademicsPage } from '@/modules/academics/AcademicsPage';
import { AnalyticsPage } from '@/modules/analytics/AnalyticsPage';
import { AttendancePage } from '@/modules/attendance/AttendancePage';
import { PinLoginPage } from '@/modules/auth/PinLoginPage';
import { FaceEnrollmentDirectoryPage } from '@/modules/biometrics/FaceEnrollmentDirectoryPage';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { NotificationsPage } from '@/modules/notifications/NotificationsPage';
import { ReportsPage } from '@/modules/reports/ReportsPage';
import { SettingsAndRbacPage } from '@/modules/settings/SettingsAndRbacPage';
import { StudentsPage } from '@/modules/students/StudentsPage';
import { TeachersPage } from '@/modules/teachers/TeachersPage';

const AppRoutes: React.FC = () => {
  const { user } = useAuth();

  if (!user) {
    return <PinLoginPage />;
  }

  return (
    <AdminLayout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/settings" element={<SettingsAndRbacPage mode="settings" />} />
        <Route path="/rbac" element={<SettingsAndRbacPage mode="rbac" />} />
        <Route path="/users" element={<SettingsAndRbacPage mode="users" />} />
        <Route path="/academics" element={<AcademicsPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/teachers" element={<TeachersPage />} />
        <Route path="/face-enrollment" element={<FaceEnrollmentDirectoryPage />} />
        <Route path="/attendance" element={<AttendancePage mode="attendance" />} />
        <Route path="/leave-approvals" element={<AttendancePage mode="leaves" />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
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
