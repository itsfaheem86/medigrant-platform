import { ReactNode } from 'react';
import { Role } from '../services/api';

// Renders children only for the listed roles. The API enforces the same rules; this keeps the UI honest.
export function Only({ roles, role, children }: { roles: Role[]; role: Role; children: ReactNode }) {
  if (!roles.includes(role)) {
    return <p className="text-slate-600">This page is not available for your role.</p>;
  }
  return <>{children}</>;
}
