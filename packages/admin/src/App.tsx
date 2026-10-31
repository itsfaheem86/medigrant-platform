import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { VisitPage } from '@/features/visits/VisitPage';
import { AppShell } from '@/components/app-shell';
import { RoleGate } from '@/components/role-gate';
import { Toaster } from '@/components/ui/sonner';
import { BillingPage } from '@/features/billing/BillingPage';
import { HospitalProfilePage } from '@/features/hospital/HospitalProfilePage';
import { BookingsPage } from '@/features/bookings/BookingsPage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@/features/auth/PasswordResetPages';
import { hasPendingSetup, RegisterPage } from '@/features/auth/RegisterPage';
import { PlatformPage } from '@/features/platform/PlatformPage';
import { PlatformPaymentsPage } from '@/features/platform/PlatformPaymentsPage';
import { PlatformQaPage } from '@/features/platform/PlatformQaPage';
import { PlatformWebhooksPage } from '@/features/platform/PlatformWebhooksPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { QaPage } from '@/features/qa/QaPage';
import { SchedulePage } from '@/features/staff/SchedulePage';
import { StaffPage } from '@/features/staff/StaffPage';
import { Me, Role, useMeQuery } from '@/services/api';

const HOME: Record<Role, string> = {
  hospital_admin: '/dashboard',
  manager: '/dashboard',
  front_desk: '/dashboard',
  doctor: '/calendar',
  owner: '/platform',
};

// The route's booking id, passed to the visit page.
function VisitRoute() {
  const { bookingId = '' } = useParams();
  return <VisitPage bookingId={bookingId} />;
}

export default function App() {
  const me = useMeQuery();
  const location = useLocation();

  if (me.isLoading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading...</div>;
  }
  // Any error from /auth/me means no session. Show the login page, or the hospital sign-up page at /register.
  if (me.isError || !me.data) {
    // This tab is partway through hospital sign-up. Go back to the plan step instead of the sign-in page.
    if (location.pathname === '/' && hasPendingSetup()) return <Navigate to="/register" replace />;
    const page =
      location.pathname === '/register' ? <RegisterPage />
      : location.pathname === '/forgot-password' ? <ForgotPasswordPage />
      : location.pathname === '/reset-password' ? <ResetPasswordPage />
      : <LoginPage />;
    return (
      <>
        {page}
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
                <StaffPage role={user.role} currentUserId={user.id} />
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
              <RoleGate roles={['hospital_admin', 'manager', 'front_desk']} role={user.role}>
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
            path="/hospital"
            element={
              <RoleGate roles={['hospital_admin']} role={user.role}>
                <HospitalProfilePage />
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
          <Route
            path="/platform/payments"
            element={
              <RoleGate roles={['owner']} role={user.role}>
                <PlatformPaymentsPage />
              </RoleGate>
            }
          />
          <Route
            path="/platform/webhooks"
            element={
              <RoleGate roles={['owner']} role={user.role}>
                <PlatformWebhooksPage />
              </RoleGate>
            }
          />
          <Route
            path="/platform/qa"
            element={
              <RoleGate roles={['owner']} role={user.role}>
                <PlatformQaPage />
              </RoleGate>
            }
          />
          <Route
            path="/calendar"
            element={
              <RoleGate roles={['hospital_admin', 'manager', 'doctor', 'front_desk']} role={user.role}>
                <CalendarPage role={user.role} />
              </RoleGate>
            }
          />
          <Route path="/profile" element={<ProfilePage />} />
          <Route
            path="/visits/:bookingId"
            element={
              <RoleGate roles={['doctor']} role={user.role}>
                <VisitRoute />
              </RoleGate>
            }
          />
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </AppShell>
      <Toaster />
    </>
  );
}
