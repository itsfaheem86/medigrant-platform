import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Only } from './components/Only';
import { BillingPage } from './features/billing/BillingPage';
import { BookingsPage } from './features/bookings/BookingsPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { LoginPage } from './features/auth/LoginPage';
import { PlatformPage } from './features/platform/PlatformPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { QaPage } from './features/qa/QaPage';
import { SchedulePage } from './features/staff/SchedulePage';
import { StaffPage } from './features/staff/StaffPage';
import { Me, Role, useMeQuery } from './services/api';

const HOME: Record<Role, string> = {
  hospital_admin: '/dashboard',
  manager: '/dashboard',
  doctor: '/schedule',
  owner: '/platform',
};

export default function App() {
  const me = useMeQuery();

  if (me.isLoading) return <p className="p-8 text-slate-500">Loading...</p>;
  // Any error from /auth/me means no session. Show the login page.
  if (me.isError || !me.data) return <LoginPage />;

  const user: Me = me.data;
  const home = HOME[user.role];

  return (
    <Layout role={user.role}>
      <Routes>
        <Route path="/" element={<Navigate to={home} replace />} />
        <Route
          path="/dashboard"
          element={
            <Only roles={['hospital_admin', 'manager']} role={user.role}>
              <DashboardPage />
            </Only>
          }
        />
        <Route
          path="/staff"
          element={
            <Only roles={['hospital_admin', 'manager']} role={user.role}>
              <StaffPage role={user.role} />
            </Only>
          }
        />
        <Route
          path="/schedule"
          element={
            <Only roles={['doctor']} role={user.role}>
              <SchedulePage doctorId={user.doctorId} />
            </Only>
          }
        />
        <Route
          path="/bookings"
          element={
            <Only roles={['hospital_admin', 'manager', 'doctor']} role={user.role}>
              <BookingsPage role={user.role} />
            </Only>
          }
        />
        <Route
          path="/qa"
          element={
            <Only roles={['hospital_admin', 'manager', 'doctor']} role={user.role}>
              <QaPage canEdit={user.role === 'hospital_admin'} />
            </Only>
          }
        />
        <Route
          path="/billing"
          element={
            <Only roles={['hospital_admin']} role={user.role}>
              <BillingPage />
            </Only>
          }
        />
        <Route
          path="/platform"
          element={
            <Only roles={['owner']} role={user.role}>
              <PlatformPage />
            </Only>
          }
        />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </Layout>
  );
}
