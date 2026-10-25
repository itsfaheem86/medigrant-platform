import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { RoleGate } from '@/components/role-gate';
import { Toaster } from '@/components/ui/sonner';
import { BillingPage } from '@/features/billing/BillingPage';
import { BookingsPage } from '@/features/bookings/BookingsPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { PlatformPage } from '@/features/platform/PlatformPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { QaPage } from '@/features/qa/QaPage';
import { SchedulePage } from '@/features/staff/SchedulePage';
import { StaffPage } from '@/features/staff/StaffPage';
import { Me, Role, useMeQuery } from '@/services/api';

const HOME: Record<Role, string> = {
  hospital_admin: '/dashboard',
  manager: '/dashboard',
  front_desk: '/dashboard',
  doctor: '/schedule',
  owner: '/platform',
};

export default function App() {
  const me = useMeQuery();

  if (me.isLoading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading...</div>;
  }
  // Any error from /auth/me means no session. Show the login page.
  if (me.isError || !me.data) {
    return (
      <>
        <LoginPage />
        <Toaster />
      </>
    );
  }

  const user: Me = me.data;
  const home = HOME[user.role];

  return (
    <>
      <AppShell me={user}>
        <Routes>
          <Route path="/" element={<Navigate to={home} replace />} />
          <Route
            path="/dashboard"
            element={
              <RoleGate roles={['hospital_admin', 'manager', 'front_desk']} role={user.role}>
                <DashboardPage />
              </RoleGate>
            }
          />
          <Route
            path="/staff"
            element={
              <RoleGate roles={['hospital_admin', 'manager']} role={user.role}>
                <StaffPage role={user.role} />
              </RoleGate>
            }
          />
          <Route
            path="/schedule"
            element={
              <RoleGate roles={['doctor']} role={user.role}>
                <SchedulePage doctorId={user.doctorId} />
              </RoleGate>
            }
          />
          <Route
            path="/bookings"
            element={
              <RoleGate roles={['hospital_admin', 'manager', 'doctor', 'front_desk']} role={user.role}>
                <BookingsPage role={user.role} />
              </RoleGate>
            }
          />
          <Route
            path="/qa"
            element={
              <RoleGate roles={['hospital_admin', 'manager', 'doctor', 'front_desk']} role={user.role}>
                <QaPage canEdit={user.role === 'hospital_admin'} />
              </RoleGate>
            }
          />
          <Route
            path="/billing"
            element={
              <RoleGate roles={['hospital_admin']} role={user.role}>
                <BillingPage />
              </RoleGate>
            }
          />
          <Route
            path="/platform"
            element={
              <RoleGate roles={['owner']} role={user.role}>
                <PlatformPage />
              </RoleGate>
            }
          />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </AppShell>
      <Toaster />
    </>
  );
}
