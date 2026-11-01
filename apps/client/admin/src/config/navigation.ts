import {
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  CreditCard,
  Globe,
  HelpCircle,
  LayoutDashboard,
  type LucideIcon,
  UserCircle,
  Users,
  Wallet,
  Webhook,
} from 'lucide-react';
import type { Role } from '@/services/api';

// One list drives the sidebar, the page titles in the header, and which routes a role can see.
// The route guards in App.tsx use the same roles, and the API enforces them again.
export type NavItem = {
  title: string;
  to: string;
  icon: LucideIcon;
  roles: Role[];
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'You',
    items: [{ title: 'Profile', to: '/profile', icon: UserCircle, roles: ['hospital_admin', 'manager', 'doctor', 'front_desk', 'owner'] }],
  },
  {
    label: 'Overview',
    items: [
      { title: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, roles: ['hospital_admin', 'manager', 'front_desk'] },
      { title: 'My schedule', to: '/schedule', icon: CalendarDays, roles: ['doctor'] },
      { title: 'Calendar', to: '/calendar', icon: CalendarRange, roles: ['hospital_admin', 'manager', 'doctor', 'front_desk'] },
    ],
  },
  {
    label: 'Platform',
    items: [
      { title: 'Hospitals', to: '/platform', icon: Building2, roles: ['owner'] },
      { title: 'Payments', to: '/platform/payments', icon: Wallet, roles: ['owner'] },
      { title: 'Webhook events', to: '/platform/webhooks', icon: Webhook, roles: ['owner'] },
      { title: 'Marketplace Q&A', to: '/platform/qa', icon: Globe, roles: ['owner'] },
    ],
  },
  {
    label: 'Clinic',
    items: [
      { title: 'Staff & doctors', to: '/staff', icon: Users, roles: ['hospital_admin', 'manager'] },
      { title: 'Bookings', to: '/bookings', icon: CalendarCheck, roles: ['hospital_admin', 'manager', 'doctor', 'front_desk'] },
      { title: 'Q&A', to: '/qa', icon: HelpCircle, roles: ['hospital_admin', 'manager', 'front_desk'] },
    ],
  },
  {
    label: 'Account',
    items: [
      { title: 'Hospital', to: '/hospital', icon: Building2, roles: ['hospital_admin'] },
      { title: 'Billing', to: '/billing', icon: CreditCard, roles: ['hospital_admin'] },
    ],
  },
];

export function navigationFor(role: Role): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);
}

// The nav item for a path. The longest match wins, and it must end at a path segment, so /platform/payments belongs
// to Payments, not Hospitals (/platform). Used for both the highlighted sidebar item and the page title.
export function navItemForPath(pathname: string): NavItem | undefined {
  return NAV_GROUPS.flatMap((g) => g.items)
    .filter((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0];
}

export function titleForPath(pathname: string): string {
  // Pages reached from a list rather than the sidebar, such as a single visit.
  if (pathname.startsWith('/visits/')) return 'Visit';
  return navItemForPath(pathname)?.title ?? 'Medigrant';
}
