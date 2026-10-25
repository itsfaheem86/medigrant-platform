import { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Role, useLogoutMutation } from '../services/api';
import { Button } from './ui';

type NavItem = { to: string; label: string };

// Navigation shown per role. The routes themselves are also gated in App.tsx.
export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  hospital_admin: [
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/staff', label: 'Staff' },
    { to: '/bookings', label: 'Bookings' },
    { to: '/qa', label: 'Q&A' },
    { to: '/billing', label: 'Billing' },
    { to: '/profile', label: 'Profile' },
  ],
  manager: [
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/staff', label: 'Staff' },
    { to: '/bookings', label: 'Bookings' },
    { to: '/qa', label: 'Q&A' },
    { to: '/profile', label: 'Profile' },
  ],
  doctor: [
    { to: '/schedule', label: 'My schedule' },
    { to: '/bookings', label: 'My bookings' },
    { to: '/qa', label: 'Q&A' },
    { to: '/profile', label: 'Profile' },
  ],
  owner: [
    { to: '/platform', label: 'Platform' },
    { to: '/profile', label: 'Profile' },
  ],
};

export function Layout({ role, children }: { role: Role; children: ReactNode }) {
  const [logout] = useLogoutMutation();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="font-semibold text-[var(--brand)]">Medigrant</span>
          <nav className="flex flex-wrap gap-4 text-sm">
            {NAV_BY_ROLE[role].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => (isActive ? 'font-semibold text-slate-900' : 'text-slate-600 hover:text-slate-900')}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <Button variant="ghost" onClick={onLogout}>
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">{children}</main>
    </div>
  );
}
