import type { Role } from '@/services/api';

// The page each role starts on, after sign-in and from "/".
const HOME: Record<Role, string> = {
  hospital_admin: '/dashboard',
  manager: '/dashboard',
  front_desk: '/dashboard',
  doctor: '/calendar',
  owner: '/platform',
};

export function homeFor(role: Role): string {
  return HOME[role];
}
